import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { withNode } from './node.ts';
import { jointRuntime, loadJoint } from '../../scripts/joint.ts';
import { fullProgramme } from '../../scripts/run-programme.ts';
import { small } from '../../scripts/programmes.ts';
import { shopsCommand, shopsHistory, localShopPayment } from '../../scripts/shops.ts';

export async function withPurchase(work) {
  const dir = await mkdtemp(join(tmpdir(), 'aegis-shop-check-'));
  try {
    await withNode(async () => {
      const ctx = await jointRuntime('local', false);
      try {
        const { aegis } = await fullProgramme(ctx, small, { closeIn: 3600, sweepDelay: 120, cancelDelay: 120 });
        const file = join(dir, 'shops.json');
        await shopsCommand(['start', '--record', file, '--token', await aegis.token()], { log: () => {} });
        const state = loadJoint(file);
        await localShopPayment(ctx, join(dir, 'payment.json'), state, '1', 250_000_000n, 3);
        const history = await shopsHistory(ctx.provider, state);
        await work({ ctx, file, state, history, wallet: ctx.derived(8) });
      } finally { await ctx.close?.(); ctx.provider.destroy(); }
    });
  } finally { await rm(dir, { recursive: true, force: true }); }
}
