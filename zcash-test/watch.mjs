import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

// Snapshot output. Consumers upsert by outputId, never add repeated snapshots.
export function readGifts(db, tip) {
  db.exec('PRAGMA query_only=ON; BEGIN');
  try {
    const accounts = db.prepare('SELECT account_kind, has_spend_key FROM accounts').all();
    if (accounts.length !== 1 || accounts[0].account_kind !== 1 || accounts[0].has_spend_key !== 0) {
      throw Error('A single imported view-only account is required');
    }
    const scanned = db.prepare('SELECT MAX(height) AS height FROM blocks').get().height;
    if (!Number.isSafeInteger(tip) || tip < 1 || scanned === null || scanned < tip) throw Error('Watcher scan is incomplete');
    const query = db.prepare(`
      SELECT o.txid, o.output_pool, o.output_index, o.value, o.memo, t.mined_height
      FROM v_tx_outputs o JOIN v_transactions t
        ON t.txid = o.txid AND t.account_uuid = o.to_account_uuid
      WHERE o.to_account_uuid IS NOT NULL AND o.from_account_uuid IS NULL
        AND o.is_change = 0 AND o.recipient_key_scope = 0
        AND o.output_pool IN (2, 3, 4) AND o.value > 0
        AND t.mined_height IS NOT NULL AND t.mined_height <= ?
      ORDER BY t.mined_height, o.txid, o.output_pool, o.output_index`);
    query.setReadBigInts(true);
    const seen = new Map();
    for (const row of query.all(tip)) {
      if (row.txid.length !== 32) throw Error('Invalid transaction ID');
      const txid = Buffer.from(row.txid).reverse().toString('hex');
      const outputId = `${txid}:${row.output_pool}:${row.output_index}`;
      if (row.memo === null) throw Error('Memo not fetched. Run sync --enhance again');
      const bytes = Buffer.from(row.memo);
      let memo;
      if (bytes[0] === 0xf6) memo = null;
      else if (bytes[0] <= 0xf4) {
        let end = bytes.length;
        while (end > 0 && bytes[end - 1] === 0) end--;
        memo = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, end));
      } else throw Error('Non-text memo requires explicit interpretation');
      const amount = row.value;
      if (typeof amount !== 'bigint') throw Error('Non-integer amount in wallet database');
      const gift = { outputId, txid, height: Number(row.mined_height),
        confirmations: tip - Number(row.mined_height) + 1, amountZatoshis: String(amount),
        amountTAZ: `${amount / 100_000_000n}.${String(amount % 100_000_000n).padStart(8, '0')}`, memo };
      const prior = seen.get(outputId);
      if (prior && JSON.stringify(prior) !== JSON.stringify(gift)) throw Error('Conflicting duplicate output');
      seen.set(outputId, gift);
    }
    return [...seen.values()];
  } finally { db.exec('ROLLBACK'); }
}

export function run() {
  const base = realpathSync(join(homedir(), 'aegis-zcash-test'));
  const watcher = realpathSync(join(base, 'watcher'));
  const database = realpathSync(join(watcher, 'data.sqlite'));
  const tool = realpathSync(join(base, 'zcash-devtool/target/release/zcash-devtool'));
  for (const file of [watcher, database, tool]) {
    const rel = relative(base, file);
    if (rel.startsWith('..') || isAbsolute(rel)) throw Error('Wallet and tool must stay in the external test directory');
  }
  const config = readFileSync(join(watcher, 'keys.toml'), 'utf8');
  if (!/^network\s*=\s*"test"\s*$/m.test(config) || /^mnemonic\s*=/m.test(config)) throw Error('A testnet viewing wallet without a mnemonic is required');
  const call = args => execFileSync(tool, ['wallet', '-w', watcher, ...args],
    { cwd: base, encoding: 'utf8', timeout: 180_000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const info = JSON.parse(call(['get-info']));
  if (info.chain_name !== 'test') throw Error('Wrong network. Stopping');
  const addresses = call(['list-addresses']).split('\n').filter(line => line.includes('Default Address:')).map(line => line.split('Default Address:')[1].trim());
  if (!addresses.length || addresses.some(address => !address.startsWith('utest1'))) throw Error('Unexpected payment address. Stopping');
  call(['sync', '--enhance']);
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const gifts = readGifts(db, info.chain_tip_height);
    for (const gift of gifts) process.stdout.write(JSON.stringify(gift) + '\n');
    const total = gifts.reduce((sum, gift) => sum + BigInt(gift.amountZatoshis), 0n);
    process.stderr.write(JSON.stringify({ mode: 'snapshot-upsert-by-outputId', gifts: gifts.length,
      totalZatoshis: String(total), network: 'test', tip: info.chain_tip_height }) + '\n');
  } finally { db.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { run(); } catch { console.error('Watcher failed. Check testnet, view-only status, sync and memo enhancement locally. No totals were published.'); process.exitCode = 1; }
}
