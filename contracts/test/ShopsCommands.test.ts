import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Contract } from 'ethers';
import { withNode, withLaggingServer } from './helpers/node.ts';
import { jointRead, jointRuntime, loadJoint, saveJoint } from '../scripts/joint.ts';
import { fullProgramme } from '../scripts/run-programme.ts';
import { small, expectedProgramme } from '../scripts/programmes.ts';
import { shopsCommand, localShopPayment, shopsAt, shopsHistory, sponsorCheck, tokenInterface } from '../scripts/shops.ts';
import { familyLedger } from '../scripts/shops-ledger.ts';
import { verifyShops, assessShops, labels } from '../scripts/verify-shops.ts';
import { hiddenPayment } from '../scripts/shopcode.ts';
import { artifact } from '../scripts/runtime.ts';
import { reflected } from '../scripts/transactions.ts';

describe('Spending commands and independent verification', function () {
  this.timeout(300_000);
  it('can fail each independent verdict when one expected value is altered', () => {
    const actual = { success: true, from: 'family', to: 'token', gasPrice: 0n, oneCall: true,
      positive: true, chosen: 3, receipt: 9987n, sent: 9987n, change: 3n, refund: 0n, net: 9984n,
      parts: [0n, 0n, 9984n, 0n, 0n, 0n, 0n, 0n], denied: true, publicHandles: false, closing: 1016n, ledgerChecked: true };
    const expected = { family: 'family', token: 'token', gasPrice: 0n, shop: 3, receipt: 9987n, denied: true, publicHandles: false, balance: 1016n };
    assert.deepEqual(assessShops(actual, expected), labels.map(() => true));
    assert.deepEqual(assessShops({ ...actual, from: 'FaMiLy', to: 'ToKeN' }, expected), labels.map(() => true), 'Address casing is not an identity change');
    const changes = [{ family: 'wrong' }, { shop: 4 }, { receipt: 9988n }, { shop: 2 }, { denied: false }, { publicHandles: true }, { balance: 1017n }];
    for (const [i, change] of changes.entries()) assert.equal(assessShops(actual, { ...expected, ...change })[i], false);
    // The change must be exactly the shop number, also when every other amount fits together.
    const wrongChange = { ...actual, change: 4n, net: 9983n, parts: actual.parts.map(part => part && 9983n) };
    assert.deepEqual(assessShops(wrongChange, expected), labels.map((_, i) => i !== 2));
  });

  it('rejects public writes before loading keys or connecting', async () => {
    for (const cmd of ['start', 'pay-out']) await assert.rejects(shopsCommand([cmd, '--network', 'testnet']), /--confirm-testnet/);
  });

  it('asks the sponsor for the exact method and gas, and distinguishes outages from refusals', async () => {
    const provider = { send: async () => '0x64', getBalance: async () => 100n };
    const result = await sponsorCheck(provider, 'family', 'token', async request => {
      assert.equal(request.from, 'family'); assert.equal(request.to, 'token');
      assert.equal(request.gas, '0x3d0900'); assert.equal(request.data.slice(0, 10), '0xde642119');
      assert.equal(tokenInterface.parseTransaction({ data: request.data }).args[3], '0x');
      return { sponsorable: false };
    });
    assert.deepEqual(result, { approved: false, shortfall: 399_999_900n });
    await assert.rejects(sponsorCheck(provider, 'family', 'token', async () => { throw new Error('network'); }), /network/);
    await assert.rejects(sponsorCheck(provider, 'family', 'token', async () => ({})), /unrecognised/);
  });

  for (const lag of [false, true]) it(`rehearses real aid, two shop payments, opening, payout and verification${lag ? ' behind a lagging server' : ''}`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-shops-'));
    try {
      await withNode(async url => {
        let begun = false, lateAnswers = 0;
        const work = async () => {
          const ctx = await jointRuntime('local', false), lines: string[] = [], windows: any[] = [];
          const log = line => lines.push(line), file = join(dir, 'shops.json');
          const run = (cmd, ...args) => shopsCommand([cmd, '--network', 'local', '--record', file, ...args],
            { log, window: (first, last, handles) => windows.push([first, last, handles.length]) });
          try {
            const { aegis } = await fullProgramme(ctx, small, { closeIn: 3600, sweepDelay: 120, cancelDelay: 120 },
              { onReceipt: () => { begun = true; } });
            const token = await aegis.token();
            await run('start', '--token', token);
            const state = loadJoint(file), c = await shopsAt(state.address, ctx.provider);
            const block = await ctx.provider.send('eth_blockNumber', []);
            await run('start', '--token', token);
            assert.equal(await ctx.provider.send('eth_blockNumber', []), block);
            const receipts = [];
            for (const [i, shop] of [3, 6].entries()) receipts.push(await localShopPayment(ctx, join(dir, `payment-${i}.json`), state, '1', 250_000_000n, shop));
            assert.equal(await c.payments(), 2n);
            await run('check');
            const ordinaryOutput = lines.splice(0);
            await run('open', '--shop', '3', '--payment', '1');
            await run('open', '--shop', '6', '--payment', '1');
            assert.deepEqual(lines.splice(0), ['Payment 1: UAH 250.0 for shop 3.', 'This payment was not for shop 6.']);
            await run('open', '--shop', '6', '--payment', '2');
            assert.deepEqual(lines.splice(0), ['Payment 2: UAH 250.0 for shop 6.']);
            assert.deepEqual(windows, Array(3).fill([1n, 20n, 20]), 'Every question asks for the same fixed group, whichever payment it is about');
            await run('pay-out');
            const after = await ctx.provider.send('eth_blockNumber', []);
            await run('pay-out');
            assert.equal(await ctx.provider.send('eth_blockNumber', []), after);
            await run('check');
            assert.ok(lines.some(line => /^Last pay-out: \d{4}-\d\d-\d\dT/.test(line)), 'Check gives the public payout time');
            for (const [i, shop] of [3, 6].entries()) assert.equal(await verifyShops(['--network', 'local', '--record', file,
              '--payment', String(i + 1), '--family', '1', '--shop', String(shop)], { log }), true, 'Independent check must pass');
            assert.equal(await verifyShops(['--network', 'local', '--record', file, '--payment', '1', '--family', '1', '--shop', '2'], { log }), false);
            assert.equal(await verifyShops(['--network', 'local', '--record', file, '--payment', '1', '--family', '2', '--shop', '3'], { log }), false);
            saveJoint(file, { ...loadJoint(file), token: ctx.derived(58).address });
            assert.equal(await verifyShops(['--network', 'local', '--record', file, '--payment', '1', '--family', '1', '--shop', '3'], { log }), false);
            const restored = loadJoint(file); restored.token = token; saveJoint(file, restored);
            const asset = new Contract(token, tokenInterface, ctx.provider);
            let received = 0n;
            for (let i = 0; i < 8; i++) {
              const wallet = ctx.derived(80 + i);
              const values = await jointRead(ctx, wallet, [{ handle: await asset.confidentialBalanceOf(wallet.address), contract: token },
                { handle: await c.totalOf(i + 1), contract: state.address }]);
              const want = [3, 6].includes(i + 1) ? 250_000_000n - 16n : 0n;
              assert.equal(values[0] === want && values[1] === 0n, true, 'Exact balances and cleared shop totals');
              received += values[0];
            }
            const wallet = ctx.derived(8);
            const [left] = await jointRead(ctx, wallet, [{ handle: await asset.confidentialBalanceOf(wallet.address), contract: token }]);
            assert.equal(left + received === expectedProgramme(small).families[0], true, 'Aid is conserved');
            // These transfers are deliberately absent from the Shops journal. The verifier must discover them.
            const mock = new Contract(token, (await artifact('MockCUSD')).abi, ctx.deployer);
            const minted = await (await mock.mint(wallet.address, 7_000_000n, { gasLimit: 16_777_216 })).wait();
            await reflected(ctx.provider, minted.blockNumber);
            const owned = mock.connect(wallet);
            const self = await (await owned['confidentialTransfer(address,bytes32)'](wallet.address,
              await owned.confidentialBalanceOf(wallet.address), { gasLimit: 16_777_216 })).wait();
            await reflected(ctx.provider, self.blockNumber);
            assert.equal(await verifyShops(['--network', 'local', '--record', file, '--payment', '1', '--family', '1', '--shop', '3'], { log }), true,
              'Balance reconciliation includes later income and a self-transfer');
            const cash = await (await owned['confidentialTransfer(address,bytes32)'](ctx.derived(59).address,
              await owned.confidentialBalanceOf(wallet.address), { gasLimit: 16_777_216 })).wait();
            await reflected(ctx.provider, cash.blockNumber);
            assert.equal(await verifyShops(['--network', 'local', '--record', file, '--payment', '1', '--family', '1', '--shop', '3'], { log }), true,
              'Balance reconciliation includes a later cash collection');
            const rejected: string[] = [];
            assert.equal(await verifyShops(['--network', 'local', '--record', file, '--payment', '1', '--family', '1', '--shop', '3'],
              { log: l => rejected.push(l), expected: e => ({ ...e, balance: e.balance + 1n }) }), false);
            assert.deepEqual(rejected.filter(l => l.endsWith(': FAIL')), [`${labels[6]}: FAIL`]);
            // The contract's own receipts must also fit the public history: the right time, and a link to the payment before.
            const history = await shopsHistory(ctx.provider, loadJoint(file));
            const altered = change => ({ ...history, c: { lastPaymentOf: (...a) => history.c.lastPaymentOf(...a),
              paymentOf: async (...a) => ({ ...(await history.c.paymentOf(...a)).toObject(), ...change }) } });
            for (const [change, fits] of [[{}, true], [{ time: 1n }, false], [{ previous: 9n }, false]] as const)
              assert.equal((await familyLedger(ctx, state, altered(change), wallet, [ctx.provider])).checked, fits);
            const allOutput = [...ordinaryOutput, ...lines].join('\n');
            for (const i of [0, 2, 8, 80, 81, 82, 83, 84, 85, 86, 87]) assert.equal(allOutput.includes(ctx.derived(i).privateKey), false);
            // Public transaction hashes may contain the synthetic price's digits. They are not decrypted prices.
            let privateOutput = allOutput;
            for (const { hash } of loadJoint(file).transactions) privateOutput = privateOutput.replaceAll(hash, '[public hash]');
            assert.doesNotMatch(privateOutput, /UAH|shop [1-8]|250|privateKey|inputProof|test test/);
            for (const path of await readdir(dir)) {
              const text = await readFile(join(dir, path), 'utf8');
              assert.equal(text.includes(wallet.privateKey) || text.includes(ctx.derived(80).privateKey), false);
              assert.doesNotMatch(text, /"amount"|"chosen"|"shop"\s*:|"nominal"|mnemonic|privateKey/);
              assert.equal((await stat(join(dir, path))).mode & 0o077, 0);
            }
            const record = loadJoint(file);
            const payOut = await ctx.provider.getTransactionReceipt(record.transactions.find(t => t.stage === 'pay-out').hash);
            const costs = await Promise.all([...receipts, payOut].map(r => ctx.computeHcu(r.hash)));
            console.log(`      shops local${lag ? ' lagging' : ''}: deploy gas ${record.transactions[0].gas}; payments gas ${receipts.map(r => r.gasUsed).join('/')}, HCU ${costs.slice(0, 2).map(c => c.globalHCU).join('/')}; payout gas ${payOut.gasUsed}, HCU ${costs[2].globalHCU}`);
            for (const receipt of receipts) assert.equal(receipt.status === 1 && receipt.gasPrice === 0n, true);
            for (let n = Number(await ctx.provider.send('eth_blockNumber', [])); n > 0; n--)
              for (const hash of (await ctx.provider.send('eth_getBlockByNumber', [`0x${n.toString(16)}`, false])).transactions)
                assert.equal((await ctx.provider.getTransactionReceipt(hash)).status, 1, 'No reverted transaction in the rehearsal');
          } finally { await ctx.close?.(); ctx.provider.destroy(); }
        };
        if (lag) {
          await withLaggingServer(url, () => begun && ++lateAnswers > 0, work);
          assert.ok(lateAnswers > 20, 'The test must exercise stale answers');
        } else await work();
      });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('resumes after every new spending write without a second deployment, payment or payout', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-shops-resume-'));
    try {
      await withNode(async () => {
        const ctx = await jointRuntime('local', false), file = join(dir, 'shops.json'), log = (_line) => {};
        try {
          const { aegis } = await fullProgramme(ctx, small, { closeIn: 3600, sweepDelay: 120, cancelDelay: 120 });
          const token = await aegis.token();
          const stop = { log, beforeRecord: () => { throw new Error('test interruption after mining'); } };
          const start = ['start', '--record', file, '--token', token];
          await assert.rejects(shopsCommand(start, stop), /test interruption/);
          const reserved = loadJoint(file).address;
          await shopsCommand(start, { log });
          const state = loadJoint(file);
          assert.equal(state.address, reserved); assert.equal(state.transactions.length, 1);
          for (const [i, shop] of [3, 6].entries()) {
            const journal = join(dir, `pay-${i}.json`);
            await assert.rejects(localShopPayment(ctx, journal, state, '1', 100_000_000n, shop, stop), /test interruption/);
            const hash = loadJoint(journal).hash;
            const receipt = await localShopPayment(ctx, journal, state, '1', 100_000_000n, shop);
            assert.equal(receipt.hash, hash);
          }
          const out = ['pay-out', '--record', file];
          await assert.rejects(shopsCommand(out, stop), /test interruption/);
          await shopsCommand(out, { log });
          const block = await ctx.provider.send('eth_blockNumber', []);
          await shopsCommand(out, { log });
          assert.equal(await ctx.provider.send('eth_blockNumber', []), block);
          assert.equal(loadJoint(file).transactions.length, 2);
          const c = await shopsAt(state.address, ctx.provider);
          assert.equal(await c.payments(), 2n);
          for (const shop of [3, 6]) {
            const wallet = ctx.derived(79 + shop), asset = new Contract(token, tokenInterface, ctx.provider);
            const [balance] = await jointRead(ctx, wallet, [{ handle: await asset.confidentialBalanceOf(wallet.address), contract: token }]);
            assert.equal(balance === 100_000_000n - 16n, true, 'Interrupted payout did not pay twice');
          }
        } finally { await ctx.close?.(); ctx.provider.destroy(); }
      });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
