import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Contract, ZeroAddress } from 'ethers';
import { clearPending, findSaved, publicRecord, savePending } from '../scripts/deployment-record.ts';
import { AGENCY_TEST_BALANCE, budget, expectedProgramme, small } from '../scripts/programmes.ts';
import { fullProgramme } from '../scripts/run-programme.ts';
import { artifact, getAegis, runtime } from '../scripts/runtime.ts';
import { quiet, reflected } from '../scripts/transactions.ts';
import { withNode } from './helpers/node.ts';

const cwd = fileURLToPath(new URL('..', import.meta.url));

async function checkFinal(ctx, address: string) {
  const expected = expectedProgramme(small);
  const aegis = await getAegis(address, ctx.keeper);
  const tk = await aegis.token();
  const token = new Contract(tk, (await artifact('MockCUSD')).abi, ctx.provider);
  const read = async who => ctx.helpers.decryptUint64({ euint64: await token.confidentialBalanceOf(who.address), contractAddress: tk, userAddress: who.address });
  assert.equal(await aegis.swept(), true);
  for (const [i, family] of ctx.families.entries()) assert.equal(await read(family), expected.families[i]);
  for (const [i, agency] of ctx.agencies.entries()) {
    assert.equal(await read(agency), AGENCY_TEST_BALANCE - budget(small, i) + expected.agencies[i].refund);
    assert.equal((await token.queryFilter(token.filters.ConfidentialTransfer(ZeroAddress, agency.address))).length, 1);
  }
  assert.equal(await read(ctx.treasury), expected.treasury);
  assert.equal((await aegis.queryFilter(aegis.filters.Processed())).length, small.sizes.length * small.rates.length);
  assert.equal((await aegis.queryFilter(aegis.filters.Enrolled())).length, small.sizes.length);
}

describe('Resume', function () {
  this.timeout(300_000);

  it('reaches the correct result after an interruption at every single write', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-resume-'));
    try {
      await withNode(async () => {
        const ctx = await runtime('local', false, small);
        const options = { closeIn: 3600, sweepDelay: 120 };
        const stages = new Set<string>();
        try {
          for (let stop = 1; ; stop++) {
            const path = join(dir, `${stop}.json`);
            const run = async (resume: boolean, stopAt = Infinity) => {
              const saved = resume ? await findSaved(path, 31337, 'small', 1, ctx.provider) : undefined;
              const journal = publicRecord(path, 31337, 'small', 1, saved?.address);
              let count = 0;
              await fullProgramme(ctx, small, { ...options, ...saved }, {
                onSent: hash => savePending(path, hash),
                onReceipt: (stage, receipt) => {
                  // The transaction is mined, but the process dies before saving it.
                  if (++count === stopAt) { stages.add(stage); throw Object.assign(new Error('interrupted'), { stage }); }
                  journal(stage, receipt);
                  if (stage === 'deploy') clearPending(path);
                },
              });
            };
            let stoppedAt: string | undefined;
            try { await run(false, stop); }
            catch (error) {
              const reason = error.cause ?? error;
              if (reason.message !== 'interrupted') throw error;
              stoppedAt = reason.stage;
            }
            if (!stoppedAt) break;
            if (stoppedAt === 'localMockDeployment') {
              await assert.rejects(run(true), /No saved programme to resume/);
              await run(false);
            } else await run(true);
            await run(true); // A finished programme resumes to a no-op.
            await checkFinal(ctx, JSON.parse(readFileSync(path, 'utf8')).address);
          }
        } finally { await ctx.close(); ctx.provider.destroy(); }
        assert.deepEqual([...stages], ['localMockDeployment', 'deploy', 'enrol', 'lock', 'localMint', 'setOperator',
          'fund', 'confirmFunding', 'process', 'settle', 'sweep']);
      });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('continues from the command line after the process is killed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-kill-'));
    try {
      await withNode(async () => {
        const path = join(dir, 'small.json');
        const start = (...extra: string[]) => {
          const child = spawn(process.execPath, ['scripts/aegis.ts', 'full', '--programme', 'small', '--record', path, ...extra],
            { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
          let output = '';
          for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
          return { child, exited: once(child, 'exit'), text: () => output };
        };
        const first = start();
        for (let i = 0; i < 1200 && first.child.exitCode === null; i++) {
          if (existsSync(path) && JSON.parse(readFileSync(path, 'utf8')).transactions.length >= 5) break;
          await wait(10);
        }
        first.child.kill('SIGKILL');
        await first.exited;
        assert.ok(existsSync(path), first.text());
        const blocked = start();
        assert.equal((await blocked.exited)[0], 1);
        assert.match(blocked.text(), /--resume/);
        const second = start('--resume');
        assert.equal((await second.exited)[0], 0, second.text());
        assert.match(second.text(), /"status":"complete"/);
        const ctx = await runtime('local', false, small);
        try { await checkFinal(ctx, JSON.parse(readFileSync(path, 'utf8')).address); }
        finally { await ctx.close(); ctx.provider.destroy(); }
      });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('waits for a slow node and for transactions still in flight', async () => {
    let block = 7, landed = 0, pending = 3;
    const provider = { async send(method: string, [, tag]: string[] = []) {
      if (method === 'eth_blockNumber') return `0x${(block++).toString(16)}`;
      return tag === 'latest' ? '0x1' : `0x${Math.max(1, pending--).toString(16)}`;
    } };
    await reflected(provider, 9, async () => ++landed === 2);
    assert.equal(block, 10);
    assert.equal(landed, 2);
    await quiet(provider, ['0x']);
    assert.equal(pending, 0);
  });
});
