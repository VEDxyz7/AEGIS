import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Contract } from 'ethers';
import { network } from 'hardhat';
import { runKeeper } from '../scripts/keeper.ts';
import { AGENCY_TEST_BALANCE, DENOMINATION, budget, expectedProgramme, main, small } from '../scripts/programmes.ts';
import { fullProgramme } from '../scripts/run-programme.ts';
import { allowWrites, artifact, runtime } from '../scripts/runtime.ts';

const cwd = fileURLToPath(new URL('..', import.meta.url));

describe('Local testnet rehearsal', function () {
  this.timeout(120_000);

  it('requires the public-write guard and retries capacity and temporary errors', async () => {
    assert.throws(() => allowWrites('testnet', false), /--confirm-testnet/);
    let cursor = 0n;
    let failOnce = true;
    const sizes = [];
    const fake = {
      async processingRound() { return [cursor !== 6n, 0n]; },
      async roundOf() { return { next: cursor, status: cursor === 6n ? 3n : 2n }; },
      async process(_agency, expected, size) {
        assert.equal(expected, cursor);
        sizes.push(size);
        if (size > 3) throw new Error('HCU exceeded');
        if (failOnce) {
          failOnce = false;
          throw new Error('temporary timeout');
        }
        cursor += BigInt(size);
        return { async wait() { return {}; } };
      },
    };
    await runKeeper(fake, 0, 6);
    assert.deepEqual(sizes, [6, 3, 3, 3]);
  });

  it('settles both programmes, verifies every recipient balance and resumes a killed keeper', async () => {
    const oldUrl = process.env.AEGIS_LOCAL_RPC_URL;
    const node = await network.createServer('hardhatMainnet', '127.0.0.1', 0);
    const { port } = await node.listen();
    process.env.AEGIS_LOCAL_RPC_URL = `http://127.0.0.1:${port}`;
    const mainExpected = expectedProgramme(main);
    const smallExpected = expectedProgramme(small);
    assert.deepEqual(mainExpected.agencies.map(a => a.refund > 0n), [false, true, true]);
    assert.deepEqual(main.coverage[0].map((_, a) => main.coverage.filter(row => row[a]).length), [24, 23, 25]);
    assert.equal(smallExpected.treasury > 0n, true);
    assert.ok(smallExpected.agencies.every(a => a.refund === 0n));

    try {
      for (const demo of [main, small]) {
        const ctx = await runtime('local', false, demo);
        try {
          const expected = expectedProgramme(demo);
          const { aegis, gasByStage } = await fullProgramme(ctx, demo, { closeIn: 3600, sweepDelay: 120 }, {
            beforeKeeper: async (contract, agency, record) => {
              if (demo.name !== 'main' || agency !== 0) return;
              const address = await contract.getAddress();
              const worker = spawn(process.execPath, ['scripts/aegis.ts', 'keeper', '--address', address,
                '--batch-pause-ms', '4000'], { cwd, stdio: 'ignore' });
              const exited = once(worker, 'exit');
              try {
                for (let i = 0; i < 200; i++) {
                  const state = await contract.roundOf(0);
                  if (state.next !== 0n || worker.exitCode !== null) break;
                  await wait(50);
                }
                assert.equal((await contract.roundOf(0)).next, 6n);
              } finally {
                worker.kill('SIGKILL');
                await exited;
              }
              assert.equal((await contract.roundOf(0)).next, 6n);
              assert.deepEqual([...(await contract.processingRound())], [true, 0n]);
              assert.equal((await contract.roundOf(1)).status, 2n);
              await assert.rejects(runKeeper(contract, 1), /earlier confirmed/);
              const seen = (await contract.queryFilter(contract.filters.Processed())).filter(log => log.args.agency === 0n);
              assert.equal(seen.length, 6);
              record('process', await ctx.provider.getTransactionReceipt(seen[0].transactionHash));
            },
          });
          const tk = await aegis.token();
          const token = new Contract(tk, (await artifact('MockCUSD')).abi, ctx.provider);
          const read = async who => ctx.helpers.decryptUint64({ euint64: await token.confidentialBalanceOf(who.address),
            contractAddress: tk, userAddress: who.address });
          for (const [i, family] of ctx.families.entries()) assert.equal(await read(family), expected.families[i]);
          for (const [i, agency] of ctx.agencies.entries()) {
            assert.equal(await read(agency), AGENCY_TEST_BALANCE - budget(demo, i) + expected.agencies[i].refund);
          }
          assert.equal(await read(ctx.treasury), expected.treasury);
          assert.equal(await aegis.swept(), true);
          const processed = await aegis.queryFilter(aegis.filters.Processed());
          assert.deepEqual(processed.map(log => Number(log.args.agency)),
            demo.rates.flatMap((_, id) => demo.sizes.map(() => id)));
          for (const agency of demo.rates.keys()) {
            const logs = processed.filter(log => log.args.agency === BigInt(agency));
            assert.deepEqual(logs.map(log => Number(log.args.household)), demo.sizes.map((_, i) => i));
          }
          console.log(`      ${demo.name} gas: ${JSON.stringify(gasByStage, (_, v) => typeof v === 'bigint' ? String(v) : v)}. ${DENOMINATION}.`);
        } finally {
          await ctx.close();
          ctx.provider.destroy();
        }
      }
    } finally {
      if (oldUrl === undefined) delete process.env.AEGIS_LOCAL_RPC_URL;
      else process.env.AEGIS_LOCAL_RPC_URL = oldUrl;
      await node.close();
    }
  });
});
