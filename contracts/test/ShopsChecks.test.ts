import assert from 'node:assert/strict';
import { withPurchase } from './helpers/shops.ts';
import { jointRead } from '../scripts/joint.ts';
import { cashAgentIndex } from '../scripts/wallets.ts';
import { labels, verifyShops } from '../scripts/verify-shops.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const args = file => ['--network', 'local', '--record', file, '--payment', '1', '--family', '1', '--shop', '3'];

describe('Shop checker diagnostics and required roles', function () {
  this.timeout(180_000);
  it('loads in the pinned plain Node runtime used by the standalone command', async () => {
    const result = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', "await import('./scripts/shops-check.ts')"],
      { cwd: fileURLToPath(new URL('..', import.meta.url)) });
    assert.equal(result.stdout, ''); assert.equal(result.stderr, '');
  });
  it('names every failed step without exposing the underlying private error', async () => {
    await withPurchase(async ({ file }) => {
      for (const step of ['history', 'old balance', 'receipt', 'transfers', 'shop parts', 'refusals']) {
        const lines: string[] = [];
        assert.equal(await verifyShops(args(file), { log: l => lines.push(l), beforeStep: name => {
          if (name === step) throw Error('DO_NOT_PRINT_PRIVATE_REQUEST');
        } }), false);
        assert.equal(lines.length, 1);
        assert.ok(lines[0].startsWith(`Verification ${step}: FAIL`));
        assert.ok(!lines[0].includes('DO_NOT_PRINT'));
        assert.ok(!lines[0].includes('Zama may'));
      }
    });
  });
  it('suggests pending Zama computation only after older values still open', async () => {
    await withPurchase(async ({ file }) => {
      for (const [failure, pending] of [['ciphertext not ready DO_NOT_PRINT', true],
        ['User is not authorized to decrypt DO_NOT_PRINT', false], ['ETIMEDOUT DO_NOT_PRINT', false]] as const) {
        const lines: string[] = [];
        assert.equal(await verifyShops(args(file), { log: l => lines.push(l), beforeStep: (step, newest) => {
          if (step === 'receipt' && newest) throw Error(failure);
        } }), false);
        assert.equal(lines.length, 1);
        assert.ok(lines[0].startsWith('Verification receipt: FAIL'));
        assert.equal(lines[0].includes('Zama may not have finished the newest values yet'), pending);
        assert.ok(!lines[0].includes('DO_NOT_PRINT'));
      }
    });
  });
  it('fails on a cash-agent disclosure, so omitting that role cannot pass unnoticed', async () => {
    await withPurchase(async ({ ctx, file }) => {
      const cash = ctx.derived(cashAgentIndex).address, lines: string[] = [];
      let checkedCash = false;
      const ok = await verifyShops(args(file), { log: l => lines.push(l), forbiddenRead: async (who, items) => {
        // Simulate a broken decryption service granting the cash agent access. No on-chain permission is changed.
        if (who.address === cash) { checkedCash = true; return [0n]; }
        return jointRead(ctx, who, items);
      } });
      assert.equal(checkedCash, true, 'The checker must actually probe the cash agent');
      assert.equal(ok, false);
      assert.deepEqual(lines.filter(l => l.endsWith(': FAIL')), [`${labels[4]}: FAIL`]);
      const unknown: string[] = [];
      assert.equal(await verifyShops(args(file), { log: l => unknown.push(l), forbiddenRead: async () => {
        throw Error('ETIMEDOUT DO_NOT_PRINT_PRIVATE_REQUEST');
      } }), false);
      assert.ok(unknown[0].startsWith('Verification refusals: FAIL'));
      assert.ok(!unknown[0].includes('DO_NOT_PRINT'));
    });
  });
});
