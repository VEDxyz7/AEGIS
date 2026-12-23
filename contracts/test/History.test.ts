import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { network } from 'hardhat';
import { exportEvents } from '../scripts/export-events.ts';
import { programmeReceipts } from '../scripts/history.ts';
import { LOCAL_CHAIN, connect, historyRpcs } from '../scripts/networks.ts';
import { getAegis } from '../scripts/runtime.ts';

const cwd = fileURLToPath(new URL('..', import.meta.url));
async function command(...args: string[]) {
  const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { text += chunk; });
  const [code] = await once(child, 'close');
  return { code, text };
}

type Reply = { error: { code: number; message: string } } | { result: unknown };
const pruned: Reply = { error: { code: 4444, message: 'pruned history unavailable' } };

describe('Programme history', function () {
  this.timeout(120_000);
  let node, url: string, dir: string, record: string, saved, whole;
  const servers: { close(): void }[] = [];

  /** A public server that passes requests to the local node, except the ones it answers itself. */
  async function serverThat(answers: Record<string, Reply>) {
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', chunk => { body += chunk; });
      request.on('end', async () => {
        const input = JSON.parse(body);
        const reply = async ({ id, method, params }) => answers[method] ? { jsonrpc: '2.0', id, ...answers[method] }
          : (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) })).json();
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(Array.isArray(input) ? await Promise.all(input.map(reply)) : await reply(input)));
      });
    });
    servers.push(server);
    await new Promise<void>(done => { server.listen(0, '127.0.0.1', done); });
    return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  }
  const using = async (address: string, work: () => Promise<void>) => {
    process.env.AEGIS_LOCAL_RPC_URL = address;
    try { await work(); } finally { process.env.AEGIS_LOCAL_RPC_URL = url; }
  };
  const without = async (name: string, ...stages: string[]) => {
    const path = join(dir, name);
    const missing = new Set(stages.map(stage => saved.transactions.findLast(tx => tx.stage === stage).hash));
    await writeFile(path, JSON.stringify({ ...saved, transactions: saved.transactions.filter(tx => !missing.has(tx.hash)) }));
    return path;
  };
  const exported = async (path: string) => {
    const out = join(dir, 'out.json');
    await rm(out, { force: true });
    await exportEvents(path, out);
    return JSON.parse(await readFile(out, 'utf8')).events;
  };

  before(async () => {
    node = await network.createServer('hardhatMainnet', '127.0.0.1', 0);
    url = `http://127.0.0.1:${(await node.listen()).port}`;
    process.env.AEGIS_LOCAL_RPC_URL = url;
    dir = await mkdtemp(join(tmpdir(), 'aegis-history-'));
    record = join(dir, 'small.json');
    const run = await command('scripts/aegis.ts', 'full', '--programme', 'small', '--record', record);
    assert.equal(run.code, 0, run.text);
    saved = JSON.parse(await readFile(record, 'utf8'));
    whole = await exported(record);
  });
  after(async () => {
    delete process.env.AEGIS_LOCAL_RPC_URL;
    for (const server of servers) server.close();
    await node?.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('exports and verifies a finished programme when the server refuses every log request', async () => {
    assert.deepEqual(Object.entries(Object.groupBy(whole, event => event.name)).map(([name, list]) => [name, list!.length]),
      [['Enrolled', 4], ['Locked', 1], ['FundingSubmitted', 3], ['PublicDecryptionVerified', 3], ['RoundStarted', 3], ['Processed', 12],
        ['Settled', 3], ['Swept', 1]]);
    await using(await serverThat({ eth_getLogs: pruned }), async () => {
      assert.deepEqual(await exported(record), whole);
      const { code, text } = await command('scripts/verify-live.ts', '--network', 'local', '--file', record);
      assert.equal(code, 0, text);
      assert.equal(text.match(/^Family \d+: PASS$/gm)?.length, 4);
    });
  });

  it('finds the transactions that an interrupted run did not save', async () => {
    assert.deepEqual(await exported(await without('gaps.json', 'process', 'enrol', 'settle')), whole);
  });

  it('asks the next server when one has deleted a block or pretends it never existed', async () => {
    const gone = await serverThat({ eth_getTransactionReceipt: pruned, eth_getLogs: pruned });
    const silent = await serverThat({ eth_getTransactionReceipt: { result: null }, eth_getLogs: { result: [] } });
    const [first, second, good] = [gone, silent, url].map(address => connect(address, LOCAL_CHAIN));
    try {
      const aegis = await getAegis(saved.address, good);
      const incomplete = JSON.parse(await readFile(await without('one.json', 'process'), 'utf8'));
      const [expected, found] = [await programmeReceipts(saved, aegis, [good]), await programmeReceipts(incomplete, aegis, [first, second, good])];
      assert.deepEqual(found.map(receipt => receipt.hash).filter(hash => !expected.some(receipt => receipt.hash === hash)), []);
      assert.equal(found.length, expected.length);
      await assert.rejects(programmeReceipts(saved, aegis, [first, second]), { message: /^No BNB server could supply transaction 0x[0-9a-f]{64}\./ });
    } finally { for (const provider of [first, second, good]) provider.destroy(); }
  });

  it('writes nothing when an event is missing and no server has it', async () => {
    const path = await without('lost.json', 'process');
    await using(await serverThat({ eth_getLogs: { result: [] } }), async () => {
      await assert.rejects(exported(path), { message: /did not return every event/ });
      await assert.rejects(access(join(dir, 'out.json')));
    });
  });

  it('tries the server you choose first, then the public ones, each once', () => {
    const old = process.env.AEGIS_BSC_LOG_RPC_URL;
    try {
      delete process.env.AEGIS_BSC_LOG_RPC_URL;
      const usual = historyRpcs();
      assert.ok(usual.length >= 3);
      process.env.AEGIS_BSC_LOG_RPC_URL = 'https://chosen.example';
      assert.deepEqual(historyRpcs(), ['https://chosen.example', ...usual]);
      process.env.AEGIS_BSC_LOG_RPC_URL = usual[1];
      assert.deepEqual(historyRpcs().toSorted(), usual.toSorted());
    } finally { if (old === undefined) delete process.env.AEGIS_BSC_LOG_RPC_URL; else process.env.AEGIS_BSC_LOG_RPC_URL = old; }
  });
});
