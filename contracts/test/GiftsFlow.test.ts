import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Contract } from 'ethers';
import { connect, LOCAL_CHAIN } from '../scripts/networks.ts';
import { receiptWallet, memoFor } from '../scripts/receipt.ts';
import { withNode } from './helpers/node.ts';
import { runtime } from '../scripts/runtime.ts';
import { openReceipt } from '../scripts/gifts.ts';
import { small } from '../scripts/programmes.ts';
const cwd = fileURLToPath(new URL('..', import.meta.url));

async function cli(args: string[], input = '', fault = '') {
  const child = spawn(process.execPath, ['scripts/gifts.ts', ...args], {
    cwd,
    env: { ...process.env, AEGIS_GIFTS_STOP: fault },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => (text += chunk));
  child.stdin.end(input);
  const [code] = await once(child, 'close');
  return { code, text };
}
async function fixture(work) {
  const dir = await mkdtemp(join(tmpdir(), 'aegis-gifts-flow-'));
  try {
    await withNode(async (url) => {
      const record = join(dir, 'gifts.json'),
        from = join(dir, 'watch.jsonl');
      const provider = connect(url, LOCAL_CHAIN);
      const codes = [
        'K7QF-2M9D-XW4R-8TB1',
        'K7QF-2M9D-XW4R-8TB2',
        'K7QF-2M9D-XW4R-8TB3',
        'K7QF-2M9D-XW4R-8TB4',
        'K7QF-2M9D-XW4R-8TB5',
        'K7QF-2M9D-XW4R-8TB6',
      ];
      const wallets = await Promise.all(codes.map(receiptWallet));
      const rows = wallets.map((wallet, i) => ({
        txid: (i + 1).toString(16).padStart(64, '0'),
        outputId: `${(i + 1).toString(16).padStart(64, '0')}:4:0`,
        height: 101 + i,
        confirmations: 20,
        amountZatoshis: String(321123 + i * 1000),
        memo: memoFor(wallet.address),
      }));
      let printed = '';
      const run = async (command: string, extra: string[] = [], input = '', fault = '') => {
        const result = await cli([command, '--network', 'local', '--record', record, ...extra], input, fault);
        printed += result.text;
        return result;
      };
      const start = () => run('start', ['--zcash-height', '100']);
      const save = async (data) => writeFile(from, data.map((row) => JSON.stringify(row)).join('\n') + '\n');
      try {
        await work({ provider, record, from, rows, codes, wallets, run, start, save, dir, logs: () => printed });
      } finally {
        provider.destroy();
      }
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const good = (result) => assert.equal(result.code, 0, result.text);
const abi = [
  'function count() view returns(uint256)',
  'function answer() view returns(uint8)',
  'function totalConfirmed() view returns(bool)',
  'event Counted(address indexed receipt)',
];

describe('Private gifts command flow', function () {
  this.timeout(240_000);
  it('rehearses six gifts, restart-safe start/count/finish and private receipt checks', async () =>
    fixture(async (f) => {
      good(await f.start());
      const first = JSON.parse(await readFile(f.record, 'utf8'));
      good(await f.start());
      assert.equal(JSON.parse(await readFile(f.record, 'utf8')).gifts, first.gifts);
      await f.save(f.rows);
      good(await f.run('count', ['--from', f.from]));
      good(await f.run('count', ['--from', f.from]));
      good(await f.run('finish'));
      const finishedBlock = await f.provider.getBlockNumber();
      good(await f.run('finish'));
      assert.equal(await f.provider.getBlockNumber(), finishedBlock);
      good(await f.run('check'));
      const g = new Contract(first.gifts, abi, f.provider);
      assert.equal(await g.count(), 6n);
      assert.equal(await g.answer(), 2n);
      assert.equal(await g.totalConfirmed(), false);
      for (const [i, code] of f.codes.entries()) {
        const result = await f.run('check', ['--receipt'], code + '\n');
        good(result);
        assert.match(result.text, new RegExp(`Receipt amount: ${f.rows[i].amountZatoshis} zatoshis`));
        assert.ok(!result.text.includes(code));
      }
      const verified = await cli(['verify', '--network', 'local', '--record', f.record, '--from', f.from]);
      good(verified);
      assert.match(verified.text, /Public answer: PASS/);
      const saved =
        (await readFile(f.record, 'utf8')) +
        (await readFile(join(f.dir, `gifts-journal-${first.gifts.toLowerCase()}.json`), 'utf8'));
      for (const row of f.rows) {
        assert.ok(!saved.includes(row.amountZatoshis));
        assert.ok(!saved.includes(row.memo));
      }
      const publicOnly = f
        .logs()
        .split('\n')
        .filter((line) => !line.startsWith('Receipt amount:'))
        .join('\n');
      for (const row of f.rows) {
        assert.ok(!publicOnly.includes(row.amountZatoshis));
        assert.ok(!publicOnly.includes(row.memo));
      }
    }));
  for (const stage of ['localMockDeployment', 'deploy', 'giftsDeploy']) {
    it(`recovers start after ${stage} mined before recording its receipt`, async () =>
      fixture(async (f) => {
        const interrupted = await f.run('start', ['--zcash-height', '100'], '', `start-${stage}`);
        assert.equal(interrupted.code, 1);
        assert.match(interrupted.text, /Test interruption/);
        good(await f.start());
        const state = JSON.parse(await readFile(f.record, 'utf8'));
        const block = await f.provider.getBlockNumber();
        good(await f.start());
        assert.equal(await f.provider.getBlockNumber(), block);
        const gift = new Contract(state.gifts, ['function programme() view returns(address)'], f.provider);
        assert.equal(await gift.programme(), state.programme);
      }));
  }
  for (const fault of ['journal', 'sent'])
    it(`resumes count interrupted at ${fault} without another record`, async () =>
      fixture(async (f) => {
        good(await f.start());
        const rows = [
          ...f.rows,
          ...f.rows.map((row, i) => {
            const txid = (i + 10).toString(16).padStart(64, '0');
            return { ...row, txid, outputId: `${txid}:4:0` };
          }),
        ];
        await f.save(rows);
        const stop = await f.run('count', ['--from', f.from], '', fault);
        assert.equal(stop.code, 1);
        assert.match(stop.text, /Test interruption/);
        good(await f.run('count', ['--from', f.from]));
        good(await f.run('count', ['--from', f.from]));
        const record = JSON.parse(await readFile(f.record, 'utf8'));
        const g = new Contract(record.gifts, abi, f.provider);
        assert.equal(await g.count(), 12n);
        const events = await g.queryFilter(g.filters.Counted());
        const batches = new Map();
        for (const event of events) batches.set(event.transactionHash, (batches.get(event.transactionHash) ?? 0) + 1);
        assert.deepEqual(
          [...batches.values()].sort((a, b) => a - b),
          [2, 10]
        );
      }));
  it('excludes old, small and unconfirmed gifts, and counts absent/reused receipt memos once', async () =>
    fixture(async (f) => {
      good(await f.start());
      const rows = f.rows.map((row) => ({ ...row }));
      rows[1].memo = rows[0].memo;
      rows[2].memo = 'No receipt';
      await f.save([
        ...rows,
        { ...rows[0], txid: 'a'.repeat(64), outputId: `${'a'.repeat(64)}:4:0`, height: 100 },
        { ...rows[0], txid: 'b'.repeat(64), outputId: `${'b'.repeat(64)}:4:0`, confirmations: 9 },
        { ...rows[0], txid: 'c'.repeat(64), outputId: `${'c'.repeat(64)}:4:0`, amountZatoshis: '99999' },
      ]);
      good(await f.run('count', ['--from', f.from]));
      good(await f.run('count', ['--from', f.from]));
      const record = JSON.parse(await readFile(f.record, 'utf8'));
      assert.equal(await new Contract(record.gifts, abi, f.provider).count(), 6n);
      const entries = JSON.parse(
        await readFile(join(f.dir, `gifts-journal-${record.gifts.toLowerCase()}.json`), 'utf8')
      ).entries;
      assert.equal(new Set(entries.map((row) => row.receipt)).size, 6);
    }));
  it('opens receipts when local chain and wall clocks differ in either direction', async () =>
    fixture(async (f) => {
      good(await f.start());
      await f.save(f.rows);
      good(await f.run('count', ['--from', f.from]));
      const state = JSON.parse(await readFile(f.record, 'utf8'));
      const contract = new Contract(state.gifts, ['function giftOf(address) view returns(bytes32)'], f.provider);
      const handle = await contract.giftOf(f.wallets[0].address);
      const ctx = await runtime('local', false, small);
      const realNow = Date.now;
      try {
        for (const offset of [3600_000, -3600_000]) {
          Date.now = () => realNow() + offset;
          assert.equal(await openReceipt(ctx, f.wallets[0], handle, state.gifts), BigInt(f.rows[0].amountZatoshis));
        }
      } finally {
        Date.now = realNow;
        await ctx.close();
        ctx.provider.destroy();
      }
    }));
  it('stops four-gift finish before any aid writes', async () =>
    fixture(async (f) => {
      good(await f.start());
      await f.save(f.rows.slice(0, 4));
      good(await f.run('count', ['--from', f.from]));
      const before = await f.provider.getBlockNumber();
      const stop = await f.run('finish');
      assert.equal(stop.code, 1);
      assert.match(stop.text, /five gifts/);
      assert.equal(await f.provider.getBlockNumber(), before);
    }));
  it('answers no for more gift value than payments, and opens a total only when requested', async () =>
    fixture(async (f) => {
      good(await f.start());
      await f.save(f.rows.map((row) => ({ ...row, amountZatoshis: '10000000000' })));
      good(await f.run('count', ['--from', f.from]));
      good(await f.run('finish', ['--open-total']));
      good(await f.run('finish', ['--open-total']));
      const record = JSON.parse(await readFile(f.record, 'utf8'));
      const g = new Contract(record.gifts, abi, f.provider);
      assert.equal(await g.answer(), 3n);
      assert.equal(await g.totalConfirmed(), true);
      good(await cli(['verify', '--network', 'local', '--record', f.record, '--from', f.from]));
    }));
});
