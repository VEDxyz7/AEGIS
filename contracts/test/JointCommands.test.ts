import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withLaggingServer, withNode } from './helpers/node.ts';
import { seeded } from '../../simulation/src/model.ts';
import { jointCommand } from '../scripts/joint.ts';

describe('Joint programme commands', function () {
  this.timeout(1_800_000);
  it('rejects unsafe batch settings before it deploys or enrols anything', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-invalid-'));
    try {
      await withNode(async () => {
        const { connect, localRpc } = await import('../scripts/networks.ts');
        const provider = connect(localRpc(), 31337n);
        try {
          const before = await provider.send('eth_blockNumber', []);
          await assert.rejects(
            jointCommand(['full', '--record', join(dir, 'bad.json'), '--compare', '51'], { log: () => {} }),
            /Invalid compare batch/
          );
          assert.equal(await provider.send('eth_blockNumber', []), before);
        } finally {
          provider.destroy();
        }
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('finishes without one failed transaction when some answers come from a server that is a block behind', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-lag-'));
    try {
      await withNode(async (url) => {
        const random = seeded(77);
        // The local copy of Zama's contracts is set up first, so answers can be late only from the first transaction on.
        let begun = false,
          lateAnswers = 0;
        const late = () => begun && random() < 0.6 && ++lateAnswers > 0;
        const lines: string[] = [];
        await withLaggingServer(url, late, async () => {
          await jointCommand(['full', '--record', join(dir, 'joint.json'), '--compare', '20'], {
            log: (line) => lines.push(line),
            afterWrite: () => {
              begun = true;
            },
          });
        });
        assert.ok(lateAnswers > 50, `only ${lateAnswers} late answers`);
        assert.equal(lines.at(-1), 'Programme complete. 1 test token = 1 UAH.');
        const { connect } = await import('../scripts/networks.ts');
        const provider = connect(url, 31337n);
        try {
          for (let n = Number(await provider.send('eth_blockNumber', [])); n > 0; n--)
            for (const hash of (await provider.send('eth_getBlockByNumber', [`0x${n.toString(16)}`, false])).transactions)
              assert.equal((await provider.getTransactionReceipt(hash)).status, 1);
        } finally {
          provider.destroy();
        }
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('recovers after every mined write before its receipt is saved', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-resume-'));
    try {
      await withNode(async () => {
        const record = join(dir, 'joint.json');
        const { connect, localRpc } = await import('../scripts/networks.ts');
        const provider = connect(localRpc(), 31337n);
        const { jointRuntime: feeRuntime } = await import('../scripts/joint.ts');
        const setup = await feeRuntime('local', false);
        try {
          for (const desk of setup.desks) await setup.provider.send('hardhat_setBalance', [desk.address, '0x0']);
        } finally {
          await setup.close();
          setup.provider.destroy();
        }
        let high = 0,
          interrupted = 0;
        const stages = new Set<string>();
        try {
          for (;;) {
            try {
              await jointCommand(['full', '--record', record], {
                log: () => {},
                beforeRecord(stage, receipt) {
                  if (receipt.blockNumber > high) {
                    high = receipt.blockNumber;
                    interrupted++;
                    stages.add(stage);
                    throw Error('test interruption');
                  }
                },
              });
              break;
            } catch (error) {
              let reason = error;
              while (reason.cause) reason = reason.cause;
              assert.match(String(reason), /test interruption/);
            }
            assert.ok(interrupted < 200, 'resume made no progress');
          }
          const { loadJoint, jointRuntime, jointRead } = await import('../scripts/joint.ts');
          const { getAegis, artifact } = await import('../scripts/runtime.ts');
          const { jointSmall, expectedJoint, AGENCY_TEST_BALANCE } = await import('../scripts/programmes.ts');
          const { Contract } = await import('ethers');
          const state = loadJoint(record),
            ctx = await jointRuntime('local', false);
          try {
            const aegis = await getAegis(state.address, ctx.provider, 'AegisFair');
            const expected = expectedJoint(jointSmall),
              token = new Contract(state.asset, (await artifact('MockCUSD')).abi, ctx.provider);
            const balance = async (signer) =>
              (
                await jointRead(ctx, signer, [
                  { handle: await token.confidentialBalanceOf(signer.address), contract: state.asset },
                ])
              )[0];
            for (let i = 0; i < jointSmall.rows.length; i++)
              assert.equal(await balance(ctx.card(i)), expected.families[i]);
            for (let a = 0; a < 3; a++)
              assert.equal(
                await balance(ctx.agencies[a]),
                AGENCY_TEST_BALANCE - expected.agencies[a].deposit + expected.agencies[a].refund
              );
            assert.equal(await balance(ctx.treasury), expected.treasury);
            assert.equal(await aegis.swept(), true);
          } finally {
            await ctx.close();
            ctx.provider.destroy();
          }
          assert.ok(interrupted > 40);
          assert.deepEqual(
            [...stages],
            [
              'localMockDeployment',
              'enrolmentDeploy',
              'deploy',
              'setProgramme',
              'deskFees',
              'register',
              'finishDesk',
              'compare',
              'send',
              'localMint',
              'setOperator',
              'fund',
              'confirmFunding',
              'process',
              'settle',
              'sweep',
            ]
          );
        } finally {
          provider.destroy();
        }
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('lets every agency pay in before it asks Zama, and finishes when the answers come after closing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-late-answers-'));
    try {
      await withNode(async () => {
        const record = join(dir, 'joint.json'),
          stages: string[] = [],
          lines: string[] = [];
        let stop = true;
        const run = (command) =>
          jointCommand([command, '--record', record], {
            log: (line) => lines.push(line),
            afterWrite: (stage) => {
              stages.push(stage);
              if (stop && stages.filter((s) => s === 'fund').length === 3) throw new Error('Zama is busy');
            },
          });
        for (const command of ['start', 'enrol']) await run(command);
        await assert.rejects(run('pay'), /Zama is busy/);
        assert.equal(stages.includes('confirmFunding'), false, 'Nobody waited for an answer before all three had paid in');
        // Zama answers only after the programme has closed.
        const { connect, localRpc } = await import('../scripts/networks.ts');
        const provider = connect(localRpc(), 31337n);
        try {
          await provider.send('evm_increaseTime', [7300]);
          await provider.send('evm_mine', []);
        } finally {
          provider.destroy();
        }
        stop = false;
        stages.length = 0;
        await run('pay');
        assert.deepEqual([stages.filter((s) => s === 'confirmFunding').length, stages.includes('fund')], [3, false]);
        await run('close');
        assert.equal(lines.at(-1), 'Programme complete. 1 test token = 1 UAH.');
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('asks Zama again when an answer is late, and names a reason without anything private', async () => {
    const { reason, steady } = await import('../scripts/verify-joint.ts');
    const key = '0x' + 'ab'.repeat(32),
      lines: string[] = [];
    const late = Object.assign(new Error(`Value ${key} is not ready, amount 12,300.5`), { name: 'DecryptionFailedError', cause: new Error('busy\nsecond line') });
    let asked = 0;
    const work = (failures: number) => async () => {
      if (++asked <= failures) throw late;
      return 'opened';
    };
    assert.equal(await steady(work(5), 1, (line) => lines.push(line)), 'opened');
    assert.deepEqual([asked, lines.length], [6, 5]);
    assert.equal(lines[0], 'No answer yet, try 1 of 6. DecryptionFailedError: Value 0x… is not ready, amount … (Error: busy)');
    asked = 0;
    await assert.rejects(steady(work(9), 1), { name: 'DecryptionFailedError' });
    assert.equal(asked, 6);
    assert.equal(reason(undefined), '');
  });

  it('runs a small programme, resumes without a write and prints only public progress', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-joint-'));
    try {
      await withNode(async () => {
        const record = join(dir, 'joint.json');
        const lines: string[] = [];
        const run = (command) => jointCommand([command, '--record', record], { log: (line) => lines.push(line) });
        await run('full');
        const { jointRuntime, loadJoint } = await import('../scripts/joint.ts');
        const { collectJointEvidence, assessJoint, verifyJoint } = await import('../scripts/verify-joint.ts');
        const { jointSmall } = await import('../scripts/programmes.ts');
        const ctx = await jointRuntime('local', false);
        try {
          const evidence = await collectJointEvidence(ctx, loadJoint(record), jointSmall);
          assert.equal(
            assessJoint(evidence.actual, evidence.expected, (line) => lines.push(line)),
            true
          );
          const different = (value) =>
            typeof value === 'bigint'
              ? value + 1n
              : typeof value === 'number'
              ? value + 1
              : typeof value === 'boolean'
              ? !value
              : typeof value === 'string'
              ? value + ' wrong'
              : Array.isArray(value)
              ? [different(value[0]), ...value.slice(1)]
              : { ...value, [Object.keys(value)[0]]: different(value[Object.keys(value)[0]]) };
          for (const label of Object.keys(evidence.expected)) {
            const wrong = { ...evidence.expected, [label]: different(evidence.expected[label]) };
            const output: string[] = [];
            assert.equal(
              assessJoint(evidence.actual, wrong, (line) => output.push(line)),
              false,
              label
            );
            assert.deepEqual(
              output.filter((line) => line.endsWith(': FAIL')),
              [label + ': FAIL']
            );
          }
          await run('report');
          const after = await verifyJoint(ctx, loadJoint(record), jointSmall, { log: (line) => lines.push(line) });
          assert.equal(after.ok, true);
          assert.ok(lines.filter((line) => line.endsWith(': PASS')).length >= 16);
        } finally {
          await ctx.close();
          ctx.provider.destroy();
        }
        const { connect, localRpc } = await import('../scripts/networks.ts');
        const provider = connect(localRpc(), 31337n);
        try {
          const state = loadJoint(record),
            proofs = new Map<string, Set<string>>();
          const { artifact } = await import('../scripts/runtime.ts');
          const { Interface } = await import('ethers');
          const parser = new Interface((await artifact('Enrolment')).abi);
          for (const saved of state.transactions.filter((t) => t.stage === 'register')) {
            const transaction = await provider.getTransaction(saved.hash);
            const proof = parser.parseTransaction({ data: transaction.data }).args.proof;
            const all = proofs.get(transaction.from) ?? new Set();
            all.add(proof);
            proofs.set(transaction.from, all);
          }
          assert.equal(
            [...proofs.values()].reduce((n, all) => n + all.size, 0),
            3,
            'one batch for each small-programme desk'
          );
          const before = await provider.send('eth_blockNumber', []);
          await run('full');
          await run('check');
          assert.equal(await provider.send('eth_blockNumber', []), before);
        } finally {
          provider.destroy();
        }
        assert.ok(lines.some((line) => line.includes('Programme complete')));
        assert.ok(lines.every((line) => !/DEMO-|list key|tag:|size:|match:/i.test(line)));
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
