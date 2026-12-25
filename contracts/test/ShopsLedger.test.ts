import assert from 'node:assert/strict';
import { withPurchase } from './helpers/shops.ts';
import { Contract } from 'ethers';
import { familyLedger } from '../scripts/shops-ledger.ts';
import { tokenInterface } from '../scripts/shops.ts';

describe('Historical shop receipt reads', function () {
  this.timeout(120_000);
  it('falls back when the first server has forgotten paymentOf and lastPaymentOf at the checked block', async () => {
    await withPurchase(async ({ ctx, state, history, wallet }) => {
      let paymentCalls = 0, lastCalls = 0;
      const paymentSelector = history.c.interface.getFunction('paymentOf').selector;
      const lastSelector = history.c.interface.getFunction('lastPaymentOf').selector;
      const forgotten = {
        call: async tx => {
          if (tx.data.startsWith(paymentSelector)) paymentCalls++;
          if (tx.data.startsWith(lastSelector)) lastCalls++;
          throw Error('header not found');
        },
        getLogs: filter => ctx.provider.getLogs(filter),
        getBlock: async () => null,
      };
      const olderHistory = { ...history, c: history.c.connect(forgotten) };
      const result = await familyLedger(ctx, state, olderHistory, wallet, [forgotten, ctx.provider]);
      assert.equal(result.checked && result.closing === result.expected, true);
      assert.ok(paymentCalls > 0 && lastCalls > 0, 'Both receipt reads must try, then leave, the pruned server');
    });
  });
  it('uses the saved reference when every server has forgotten the old balance, and a wrong one does not pass', async () => {
    await withPurchase(async ({ ctx, state, history, wallet }) => {
      const token = new Contract(state.token, tokenInterface, ctx.provider);
      const at = (block: number) => token.confidentialBalanceOf(wallet.address, { blockTag: block });
      const saved = await at(state.startBlock - 1);
      const forgetful = {
        call: tx => {
          if (Number(tx.blockTag) < state.startBlock) throw Error('missing trie node');
          return ctx.provider.call(tx);
        },
        getLogs: filter => ctx.provider.getLogs(filter),
        getBlock: number => ctx.provider.getBlock(number),
      };
      const ledger = (openings?) => familyLedger(ctx, { ...state, openings }, history, wallet, [forgetful]);
      await assert.rejects(ledger(), /Historical contract data unavailable/);
      const good = await ledger({ [wallet.address]: saved });
      assert.equal(good.checked && good.closing === good.expected, true);
      const wrong = await ledger({ [wallet.address]: await at(history.head.number) });
      assert.notEqual(wrong.closing, wrong.expected);
    });
  });
});
