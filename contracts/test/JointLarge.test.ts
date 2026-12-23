import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { jointCommand, jointRuntime, loadJoint } from '../scripts/joint.ts';
import { verifyJoint } from '../scripts/verify-joint.ts';
import { joint } from '../scripts/programmes.ts';
import { withNode } from './helpers/node.ts';

describe('Large joint programme through operator commands', function () {
  this.timeout(1_800_000);
  it('finishes 200 people and 230 cards with independently checked amounts and ACLs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-large-'));
    try {
      await withNode(async () => {
        const file = join(dir, 'large.json'),
          lines: string[] = [];
        await jointCommand(['full', '--programme', 'joint', '--record', file], { log: (line) => lines.push(line) });
        const ctx = await jointRuntime('local', false);
        try {
          const result = await verifyJoint(ctx, loadJoint(file), joint, { log: (line) => lines.push(line) });
          assert.equal(result.ok, true, lines.filter((line) => line.endsWith(': FAIL')).join('\n'));
          assert.ok(result.metrics.transactions > 600);
          assert.ok(BigInt(result.metrics.maxGas) <= 16_777_216n);
          assert.ok(result.metrics.maxHcu <= 20_000_000);
          assert.ok(result.metrics.maxDepthHcu <= 5_000_000);
          assert.equal(result.gasStatus, 'not tested on local mock');
          assert.ok(lines.every((line) => !/DEMO-|list key|tag:|size:|match:/i.test(line)));
          const saved = await readFile(file, 'utf8');
          assert.ok(
            !/DEMO-|privateKey|mnemonic|encryptedValues|inputProof|"size"|"person"|"cover"|"tag"|"repeated"/.test(saved)
          );
          console.log('      Local large programme metrics: ' + JSON.stringify(result.metrics));
        } finally {
          await ctx.close();
          ctx.provider.destroy();
        }
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
