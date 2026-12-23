import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportEvents } from '../scripts/export-events.ts';
import { jointCommand, jointRuntime, loadJoint, publicJoint, getEnrolment } from '../scripts/joint.ts';
import { getAegis } from '../scripts/runtime.ts';
import { withNode } from './helpers/node.ts';

describe('Joint programme public website data', function () {
  this.timeout(300_000);
  it('writes only public data and keeps totals null until the authorised opening', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-export-'));
    try {
      await withNode(async () => {
        const file = join(dir, 'programme.json'),
          out = join(dir, 'events.json'),
          lines: string[] = [];
        const run = (cmd, ...args) =>
          jointCommand([cmd, '--record', file, ...args], { log: (line) => lines.push(line) });
        await run('full');
        const ctx = await jointRuntime('local', false);
        try {
          const before = await ctx.provider.send('eth_blockNumber', []);
          await exportEvents(file, out);
          assert.equal(await ctx.provider.send('eth_blockNumber', []), before);
          let data = JSON.parse(await readFile(out, 'utf8'));
          assert.deepEqual(data.enrolment, {
            address: loadJoint(file).enrolment,
            desks: 3,
            cards: 20,
            comparisons: 132,
            repeats: null,
          });
          assert.deepEqual(data.reports, [null, null, null]);
          assert.equal(data.payments.length, 60);
          await run('repeats');
          const repeatedAt = await ctx.provider.send('eth_blockNumber', []);
          await run('repeats');
          assert.equal(await ctx.provider.send('eth_blockNumber', []), repeatedAt);
          assert.ok(lines.some((line) => line.includes('Public repeated-card count: 6')));
          await run('report', '--agency', '1');
          const state = loadJoint(file),
            en = await getEnrolment(state.enrolment, ctx.provider),
            aegis = await getAegis(state.address, ctx.provider, 'AegisFair');
          const report = await aegis.reportOf(0),
            [spent, people] = await publicJoint(ctx, [report.spent, report.people], ['uint64', 'uint64']);
          const repeat = (await publicJoint(ctx, [await en.shownHandle()], ['uint32']))[0];
          const last = await ctx.provider.send('eth_blockNumber', []);
          await exportEvents(file, out);
          assert.equal(await ctx.provider.send('eth_blockNumber', []), last);
          const text = await readFile(out, 'utf8');
          data = JSON.parse(text);
          assert.equal(data.enrolment.repeats, Number(repeat));
          assert.deepEqual(data.reports, [
            {
              agency: 0,
              spent: String(spent),
              people: String(people),
              transaction: state.transactions.findLast((tx) => tx.stage === 'openReport').hash,
            },
            null,
            null,
          ]);
          assert.ok(!/DEMO-|"tag"|"size"|"cover"|"match"|"repeated"|privateKey|mnemonic|inputProof/.test(text));
          for (let i = 0; i < 20; i++) assert.equal(text.includes(ctx.card(i).privateKey), false);
          assert.equal(text.includes(ctx.listSecret()), false);
          assert.ok(data.payments.every((payment) => /^0x[0-9a-f]{64}$/i.test(payment.amount)));
        } finally {
          await ctx.close();
          ctx.provider.destroy();
        }
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it('requires confirmation before the auditor opens anything on testnet', async () => {
    await assert.rejects(jointCommand(['repeats', '--network', 'testnet']), /--confirm-testnet/);
  });
});
