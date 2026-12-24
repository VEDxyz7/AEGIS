import assert from 'node:assert/strict';
import { mkdtemp, rm, access } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { holdingFor, jointCommand, jointGasBudget, jointRuntime, loadJoint } from '../scripts/joint.ts';
import { joint, jointSmall } from '../scripts/programmes.ts';
import { withNode } from './helpers/node.ts';
import { fundingFor } from '../scripts/wallets.ts';

describe('Joint funding preflight', function () {
  this.timeout(300_000);
  it('plans the observed testnet costs for every desk and keeper', () => {
    const plan = jointGasBudget(joint, false);
    for (let d = 0; d < 3; d++)
      assert.equal(
        plan.gasByRole[`DESK_${d + 1}`],
        BigInt(joint.rows.filter((r) => r.desk === d).length) * 650_000n + 100_000n
      );
    assert.equal(
      plan.gasByRole.KEEPER,
      BigInt(plan.comparisons) * 125_000n + BigInt(joint.rows.length) * 3_500_000n + 8_000_000n
    );
  });
  it('asks an agency for the gas of the small testnet run and one full transaction limit, not for more', () => {
    // Agency 1 paid 1,606,137 gas in ten transactions, and none may reserve more than the limit of one transaction.
    const price = 100_000_000n, held = holdingFor('AGENCY_1', jointGasBudget(joint, false).gasByRole.AGENCY_1, price);
    assert.ok(held >= (1_606_137n + 16_777_216n) * price);
    assert.ok(held < 2_300_000_000_000_000n, 'What each agency wallet still held after that run must be enough');
    assert.equal(holdingFor('KEEPER', 5n, price), fundingFor(5n, price));
  });
  it('checks the whole run before deployments or the closing clock start, including the keeper', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-before-start-'));
    try {
      await withNode(async () => {
        const file = join(dir, 'joint.json'), ctx = await jointRuntime('local', false);
        try {
          const plan = jointGasBudget(jointSmall, true), price = BigInt(await ctx.provider.send('eth_gasPrice', []));
          for (const role of [ctx.keeper, ...ctx.desks]) await ctx.provider.send('hardhat_setBalance', [role.address, '0x0']);
          // Enough for deployments and all desks, but not the keeper's full programme.
          const available = fundingFor(plan.gasByRole.DEPLOYER, price) +
            [1, 2, 3].reduce((n, d) => n + fundingFor(plan.gasByRole[`DESK_${d}`], price), 0n) + 84_000n * price;
          await ctx.provider.send('hardhat_setBalance', [ctx.deployer.address, `0x${available.toString(16)}`]);
          const before = await ctx.provider.send('eth_blockNumber', []), nonce = await ctx.provider.getTransactionCount(ctx.deployer.address);
          await assert.rejects(jointCommand(['start', '--record', file], { log: () => {} }), /Deployer is short by [\d.]+ test BNB/);
          assert.equal(await ctx.provider.send('eth_blockNumber', []), before);
          assert.equal(await ctx.provider.getTransactionCount(ctx.deployer.address), nonce);
          await assert.rejects(access(file));
        } finally { await ctx.close?.(); ctx.provider.destroy(); }
      });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('also rejects an agency fee shortage before starting a fresh run', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-agency-start-'));
    try {
      await withNode(async () => {
        const ctx = await jointRuntime('local', false), file = join(dir, 'joint.json');
        try {
          await ctx.provider.send('hardhat_setBalance', [ctx.agencies[1].address, '0x0']);
          const before = await ctx.provider.send('eth_blockNumber', []);
          await assert.rejects(jointCommand(['start', '--record', file], { log: () => {} }), /AGENCY_2 is short by [\d.]+ test BNB/);
          assert.equal(await ctx.provider.send('eth_blockNumber', []), before);
          await assert.rejects(access(file));
        } finally { await ctx.close?.(); ctx.provider.destroy(); }
      });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('stops an underfunded deployer before any enrolment or top-up transaction', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-short-'));
    try {
      await withNode(async () => {
        const file = join(dir, 'joint.json');
        await jointCommand(['start', '--record', file], { log: () => {} });
        const ctx = await jointRuntime('local', false);
        try {
          for (const role of [ctx.deployer, ctx.keeper, ...ctx.desks])
            await ctx.provider.send('hardhat_setBalance', [role.address, '0x0']);
          const before = await ctx.provider.send('eth_blockNumber', []);
          await assert.rejects(
            jointCommand(['enrol', '--record', file], { log: () => {} }),
            /Deployer is short by [\d.]+ test BNB/
          );
          assert.equal(await ctx.provider.send('eth_blockNumber', []), before);
          assert.equal(
            loadJoint(file).transactions.some((t) => t.stage === 'register'),
            false
          );
        } finally {
          await ctx.close();
          ctx.provider.destroy();
        }
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it('resumes a mined keeper top-up once and finishes enrolment without topping up again', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-keeper-'));
    try {
      await withNode(async () => {
        const file = join(dir, 'joint.json');
        await jointCommand(['start', '--record', file], { log: () => {} });
        const ctx = await jointRuntime('local', false);
        try {
          await ctx.provider.send('hardhat_setBalance', [ctx.keeper.address, '0x0']);
          let tx: string | undefined;
          await assert.rejects(
            jointCommand(['enrol', '--record', file], {
              log: () => {},
              beforeRecord(stage, receipt) {
                if (stage === 'keeperFees') {
                  tx = receipt.hash;
                  throw Error('stop after keeper top-up');
                }
              },
            }),
            /stop after keeper top-up/
          );
          assert.ok(tx);
          const funded = await ctx.provider.getBalance(ctx.keeper.address);
          const sent = [];
          await jointCommand(['enrol', '--record', file], {
            log: () => {},
            afterWrite(stage) {
              sent.push(stage);
            },
          });
          assert.ok(!sent.includes('keeperFees'));
          assert.ok(sent.includes('compare'));
          const before = await ctx.provider.send('eth_blockNumber', []);
          await jointCommand(['enrol', '--record', file], { log: () => {} });
          assert.equal(await ctx.provider.send('eth_blockNumber', []), before);
          assert.ok(funded > (await ctx.provider.getBalance(ctx.keeper.address)));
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
