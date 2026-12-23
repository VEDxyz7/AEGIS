import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attemptForbidden, gasComparison, gasVerdict } from '../scripts/verification.ts';
import { withNode } from './helpers/node.ts';

const cwd = fileURLToPath(new URL('..', import.meta.url));
async function command(...args: string[]) {
  const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { text += chunk; });
  const [code] = await once(child, 'close');
  return { code, text };
}

describe('Live verification metrics', () => {
  it('flags a gas separation and distinguishes overlap from a missing group', () => {
    assert.equal(gasComparison([110n, 112n], [95n, 100n]).separationGas, 10);
    assert.equal(gasComparison([110n, 112n], [95n, 100n]).status, 'separates');
    assert.equal(gasComparison([110n, 112n], [111n, 113n]).status, 'separates');
    assert.equal(gasComparison([110n, 112n], [112n, 113n]).status, 'overlaps');
    assert.equal(gasComparison([], [100n]).status, 'insufficient');
  });

  it('fails the small programme only above 1,000 gas', () => {
    assert.equal(gasVerdict('small', [51_000n], [50_000n]).ok, true);
    assert.equal(gasVerdict('small', [51_001n], [50_000n]).ok, false);
    assert.equal(gasVerdict('small', [51_000n], []).ok, false);
  });

  it('fails a main round on a mean gap above 200 gas or on ranges that do not overlap', () => {
    assert.equal(gasVerdict('main', [1000n, 1400n], [1000n, 1000n]).ok, true);
    assert.equal(gasVerdict('main', [1000n, 1402n], [1000n, 1000n]).ok, false);
    assert.equal(gasVerdict('main', [1010n, 1020n], [1000n, 1005n]).ok, false);
  });

  it('accepts only an access refusal as proof of a refusal', async () => {
    const fails = (error: unknown) => attemptForbidden(async () => { throw error; });
    assert.equal(await fails(Object.assign(new Error('x'), { code: 'NOT_ENTITLED' })), 'refused');
    assert.equal(await fails(new Error('fetch failed')), 'unverified');
    assert.equal(await attemptForbidden(async () => [1n]), 'opened');
  });

  for (const programme of ['small', 'main']) {
    it(`checks every record of the ${programme} programme and prints no amounts`, async function () {
      this.timeout(120_000);
      const dir = await mkdtemp(join(tmpdir(), 'aegis-verify-'));
      try {
        await withNode(async () => {
          const record = join(dir, `${programme}.json`);
          const run = await command('scripts/aegis.ts', 'full', '--programme', programme, '--record', record);
          assert.equal(run.code, 0, run.text);
          const { code, text } = await command('scripts/verify-live.ts', '--network', 'local', '--file', record);
          assert.equal(code, 0, text);
          for (const line of ['Agency 1 refund: PASS', 'Agency 3 refund: PASS', 'Auditor counts for agency 2: PASS', 'Treasury amount: PASS',
            'Agency 1 opening a family payment: PASS (refused)', "Family 2 opening family 1's payment: PASS (refused)"]) assert.ok(text.includes(line), text);
          assert.equal(text.match(/^Family \d+: PASS$/gm)?.length, programme === 'main' ? 50 : 4);
          assert.doesNotMatch(text, /FAIL|12300000000|10800000000/);
          if (programme === 'small') {
            const out = join(dir, 'events.json');
            assert.equal((await command('scripts/aegis.ts', 'export-events', '--record', record, '--out', out)).code, 0);
            const exported = JSON.parse(await readFile(out, 'utf8'));
            assert.deepEqual(Object.keys(exported), ['chainId', 'address', 'token', 'startBlock', 'throughBlock', 'events', 'payments']);
            assert.equal(exported.events.at(-1).name, 'Swept');
            const visits = exported.events.filter(event => event.name === 'Processed').map(({ hash, args }) => `${hash} ${args.household}`);
            assert.deepEqual(exported.payments.map(({ hash, household }) => `${hash} ${household}`), visits);
            for (const { amount } of exported.payments) assert.match(amount, /^0x[0-9a-f]{64}$/);
            for (const event of exported.events) {
              assert.deepEqual(Object.keys(event), ['name', 'args', 'block', 'hash', 'time']);
              assert.ok(Number.isSafeInteger(event.time) && event.time > 1_700_000_000);
            }
          }
          if (programme === 'main') {
            assert.match(text, /Round 1 gas: not measured/);
            for (const round of [2, 3]) {
              const figures = [...text.matchAll(new RegExp(`Round ${round} gas, (?:un)?covered families: (.*)`, 'g'))].flatMap(match => match[1].split(' '));
              assert.equal(figures.length, 48);
            }
          }
        });
      } finally { await rm(dir, { recursive: true, force: true }); }
    });
  }
});
