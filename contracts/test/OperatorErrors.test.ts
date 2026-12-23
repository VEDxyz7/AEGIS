import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Wallet, makeError } from 'ethers';
import { connect, LOCAL_CHAIN } from '../scripts/networks.ts';
import { preflight, readSettings } from '../scripts/preflight.ts';
import { small } from '../scripts/programmes.ts';
import { deploy, enrol, fund, prepare } from '../scripts/run-programme.ts';
import { runtime } from '../scripts/runtime.ts';
import { describe as explain, relayer, write } from '../scripts/transactions.ts';
import { roles, shareGas } from '../scripts/wallets.ts';
import { withNode } from './helpers/node.ts';

const secret = '0xfeedface'.padEnd(66, '7');
const signer = { provider: { getBalance: async () => 5n * 10n ** 15n, send: async (method: string) =>
  method === 'eth_gasPrice' ? '0x5f5e100' : { timestamp: '0x64' } }, getAddress: async () => '0x' };
const attempt = (error, extra = {}) => write({ role: 'AGENCY_2', stage: 'fund', signer, record: () => {},
  send: async () => { throw error; }, ...extra }).then(() => assert.fail('expected a failure'), failure => {
    assert.ok(!failure.message.includes(secret), 'raw request data must stay hidden');
    return failure.message;
  });

describe('Operator messages', function () {
  this.timeout(60_000);

  it('names the role, balance and amount when tBNB runs out', async () => {
    const message = await attempt(makeError('insufficient funds', 'INSUFFICIENT_FUNDS', { transaction: secret } as never));
    assert.match(message, /Not enough tBNB: AGENCY_2 has 0\.005 tBNB and needs at least 0\.0016777216 tBNB/);
  });

  it('explains a nonce conflict', async () => {
    assert.match(await attempt(makeError('replacement fee too low', 'REPLACEMENT_UNDERPRICED', { transaction: secret } as never)), /^Nonce conflict: .*AGENCY_2/);
  });

  it('explains a network timeout and keeps the sent hash', async () => {
    assert.match(await attempt(makeError('request timeout', 'TIMEOUT', { operation: secret, reason: 'timeout' } as never)), /^Network timeout/);
    const sent = { hash: '0xabc', wait: async () => { throw makeError('wait for transaction timeout', 'TIMEOUT'); } };
    assert.match(await attempt(undefined, { send: async () => sent }), /Network timeout.*0xabc may still confirm/);
  });

  it('gives a dead connection an error instead of waiting forever', async () => {
    const provider = connect('http://127.0.0.1:9', LOCAL_CHAIN);
    try { await assert.rejects(provider.send('eth_chainId', []), error => /^Network timeout/.test(explain(error))); }
    finally { provider.destroy(); }
  });

  it('explains a relayer failure', async () => {
    const failure = await relayer(async () => { throw new Error(`HTTP 503 ${secret}`); }).catch(error => error);
    assert.match(explain(failure), /^Zama relayer failure/);
    assert.ok(!explain(failure).includes(secret));
  });

  it('says when a server refuses a request, without repeating the request', () => {
    const text = explain(makeError('could not coalesce error', 'UNKNOWN_ERROR', { error: { code: 4444, message: 'pruned history unavailable' }, payload: secret } as never));
    assert.match(text, /^The BNB server refused a request/);
    assert.ok(!text.includes(secret));
  });

  it('names a missing file and the way to fix it, without its folder', async () => {
    const missing = async (path: string) => explain(await readFile(join('/private-folder', path)).catch(error => error));
    assert.equal(await missing('testnet-main.json'), 'Missing file: testnet-main.json. Check the path you gave.');
    assert.equal(await missing('artifacts/Aegis.json'), 'Missing file: Aegis.json. Run npm run build, then try again.');
  });

  it('hides an unrecognised error', () => {
    const text = explain(new Error(secret));
    assert.match(text, /^Unexpected failure/);
    assert.ok(!text.includes(secret));
  });

  it('gives a reverted transaction its hash, and says when the programme has closed', async () => {
    const reverted = { hash: '0xdef', wait: async () => { throw makeError('transaction execution reverted', 'CALL_EXCEPTION', { receipt: { hash: '0xdef' } } as never); } };
    assert.match(await attempt(undefined, { send: async () => reverted }), /^Transaction reverted: 0xdef/);
    assert.match(await attempt(undefined, { send: async () => reverted, closesAt: 100n }), /^Programme closed/);
    assert.match(await attempt(undefined, { send: async () => reverted, closesAt: 101n }), /^Transaction reverted/);
  });

  it('reports real local failures: an empty agency wallet, then a closed programme', async () => {
    await withNode(async () => {
      const ctx = await runtime('local', false, small);
      try {
        const aegis = await deploy(ctx, small, { closeIn: 3600, sweepDelay: 60 }, () => {});
        await enrol(ctx, aegis, small, () => {});
        await prepare(ctx, aegis, 0, () => {});
        await ctx.provider.send('hardhat_setBalance', [ctx.agencies[0].address, '0x0']);
        await assert.rejects(fund(ctx, aegis, small, 0, () => {}), /Not enough tBNB: AGENCY_1 has 0\.0 tBNB and needs at least 0\.\d+ tBNB/);
        await ctx.provider.send('evm_increaseTime', [4000]);
        await ctx.provider.send('evm_mine', []);
        await assert.rejects(prepare(ctx, aegis, 1, () => {}), /^OperatorError: Programme closed|^Error: Programme closed/);
      } finally { await ctx.close(); ctx.provider.destroy(); }
    });
  });
});

describe('Preflight', function () {
  this.timeout(60_000);

  it('stops on an empty role, passes after sharing, and sends nothing itself', async () => {
    await withNode(async url => {
      const provider = connect(url, LOCAL_CHAIN);
      try {
        const accounts = await provider.send('eth_accounts', []);
        await provider.send('hardhat_setBalance', [accounts[roles.indexOf('AGENCY_3')], '0x0']);
        const before = await provider.getBlockNumber();
        const failed = (await preflight('local', small)).filter(check => !check.ok);
        assert.deepEqual(failed.map(check => check.name), ['AGENCY_3 balance']);
        assert.equal(await provider.getBlockNumber(), before);
        await shareGas('local', false);
        assert.ok((await preflight('local', small)).every(check => check.ok));
      } finally { provider.destroy(); }
    });
  });

  it('names incomplete settings without showing any value', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-settings-'));
    try {
      const wallets = Array.from({ length: 58 }, () => Wallet.createRandom());
      const roster = join(dir, 'roster.json');
      await writeFile(roster, JSON.stringify(wallets.slice(8).map(wallet => wallet.address)));
      const env = Object.fromEntries(roles.map((role, i) => ['AUDITOR', 'TREASURY'].includes(role)
        ? [`AEGIS_${role}_ADDRESS`, wallets[i].address] : [`AEGIS_${role}_KEY`, wallets[i].privateKey]));
      Object.assign(env, { AEGIS_FAMILY_ROSTER: roster, AEGIS_TEST_MNEMONIC: 'x' });
      assert.deepEqual((await readSettings(env)).problems, []);
      const { problems } = await readSettings({ ...env, AEGIS_KEEPER_KEY: 'broken-value', AEGIS_DEPLOYER_KEY: undefined,
        AEGIS_AGENCY_2_KEY: env.AEGIS_AGENCY_1_KEY });
      assert.deepEqual(problems, ['AEGIS_DEPLOYER_KEY is missing', 'AEGIS_KEEPER_KEY is not valid', 'Two roles or families share one wallet']);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('reports a wrong chain and stops there', async () => {
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', chunk => { body += chunk; }).on('end', () => {
        const calls = [JSON.parse(body)].flat();
        const answers = calls.map(({ id }) => ({ jsonrpc: '2.0', id, result: '0x1' }));
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(Array.isArray(JSON.parse(body)) ? answers : answers[0]));
      });
    });
    await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready));
    const old = process.env.AEGIS_LOCAL_RPC_URL;
    process.env.AEGIS_LOCAL_RPC_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const checks = await preflight('local', small);
      assert.deepEqual(checks.map(check => [check.name, check.ok]), [['Chain', false], ['Settings', true]]);
    } finally {
      if (old === undefined) delete process.env.AEGIS_LOCAL_RPC_URL; else process.env.AEGIS_LOCAL_RPC_URL = old;
      server.close();
    }
  });
});
