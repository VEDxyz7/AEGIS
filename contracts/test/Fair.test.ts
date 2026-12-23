import assert from 'node:assert/strict';
import { UNIT, advance, balance, decrypt64, ethers, fhevm, fund, gas, helpers, round, seeded, setup, submitFunding } from './helpers/aegis.js';

import { fairCosts } from '../../simulation/src/model.ts';

const cap = 12_300n * UNIT;
const first = 10_800n * UNIT;
const wrongStage = /WrongStage/, notAllowed = /NotAllowed/;
/** The same programme in plain arithmetic, from the simulation. */
function plan({ sizes, coverage, rates, limit, group, took = rates.map(() => true) }) {
  const { families, agencies, treasury } = fairCosts({ sizes, coverage, rates, limit }, group, took);
  return { families, treasury, spent: agencies.map(a => a.cost), deposit: agencies.map(a => a.deposit), refunds: agencies.map(a => a.refund),
    full: agencies.map(a => a.full), shared: agencies.map(a => a.shared) };
}
const fair = (coverage, options = {}) => setup(coverage, { contractName: 'AegisFair', ...options });
const wait = async tx => (await tx).wait();
const refused = (work, name) => assert.rejects(work, name);
const publicNumber = euint64 => helpers.decryptPublicUint64({ euint64 });

async function finish(c, order = c.agencies.map((_, i) => i)) {
  for (const a of order) await round(c, a, 4);
  await advance(3700);
  for (const a of order) await wait(c.aegis.settle(a, gas));
  await advance(120);
  await wait(c.aegis.sweep(gas));
}

/** Every pair, every triple and every agency alone, at least twice, so refunds can be released. */
function mixed(random, extra = 4) {
  const groups = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const rows = [...groups, ...groups, ...Array.from({ length: extra }, () => [0, 0, 0].map(() => random() < .6 ? 1 : 0))];
  return rows.map(row => row.map(Boolean));
}

describe('AEGIS fair split', function () {
  this.timeout(400_000);

  it('splits one shared family equally, whoever pays first', async () => {
    for (const order of [[0, 1], [1, 0]]) {
      const coverage = [[true, true], [true, true], [true, false], [true, false], [false, true], [false, true]];
      const c = await fair(coverage);
      const start = await Promise.all(c.agencies.map(a => balance(c, a)));
      for (const a of order) await fund(c, a, a === 0 ? first : cap);
      await finish(c, order);
      assert.equal(await balance(c, c.families[0]), cap);
      const spent = await Promise.all(c.agencies.map(async (a, i) => start[i] - await balance(c, a)));
      // Two shared people at half the limit each, plus two people alone at the full offer.
      assert.deepEqual(spent, [cap + 2n * first, cap + 2n * cap]);
      assert.equal(await balance(c, c.treasury), 0n);
    }
  });

  it('matches plain arithmetic for random programmes, any order and awkward limits', async () => {
    const limits = [cap, 12_301n, 7n, 100n, 1n, 9_999_999n];
    for (let seed = 1; seed <= 12; seed++) {
      const random = seeded(9_000 + seed);
      const limit = limits[seed % limits.length];
      const coverage = mixed(random);
      const sizes = coverage.map(() => 1 + Math.floor(random() * 11));
      const rates = [0, 1, 2].map(() => BigInt(Math.floor(random() * 1_000_000)) * (limit + limit / 5n + 1n) / 1_000_000n);
      const order = [0, 1, 2].sort(() => random() - .5);
      const c = await fair(coverage, { sizes, limit });
      const want = plan({ sizes, coverage, rates, limit, group: 2 });
      const start = await Promise.all(c.agencies.map(a => balance(c, a)));
      for (const a of order) await fund(c, a, rates[a]);
      await finish(c, order);
      assert.deepEqual(await Promise.all(c.families.map(f => balance(c, f))), want.families, `families, seed ${seed}`);
      const got = await Promise.all(c.agencies.map(async (a, i) => start[i] - await balance(c, a)));
      assert.deepEqual(got, want.deposit.map((d, a) => d - want.refunds[a]), `agencies, seed ${seed}`);
      assert.equal(await balance(c, c.treasury), want.treasury, `treasury, seed ${seed}`);
      assert.ok(want.treasury >= 0n);
      for (const a of [0, 1, 2]) {
        const r = await c.aegis.roundOf(a);
        assert.equal(await decrypt64(r.full, c.at, c.auditor), BigInt(want.full[a]));
        assert.equal(await decrypt64(r.reduced, c.at, c.auditor), BigInt(want.shared[a]));
        const safe = want.full[a] >= 2 && want.shared[a] >= 2;
        const report = await c.aegis.reportOf(a);
        assert.equal(await decrypt64(report.spent, c.at, c.agencies[a]), safe ? want.spent[a] : 0n);
        assert.equal(await decrypt64(report.people, c.at, c.agencies[a]), safe ? await decrypt64(r.covered, c.at, c.agencies[a]) : 0n);
        assert.equal(await decrypt64(r.left, c.at, c.auditor), safe ? 0n : want.deposit[a] - want.spent[a]);
      }
    }
  });

  it('lets an agency that never paid, or was cancelled, share nothing', async () => {
    const random = seeded(31);
    const coverage = mixed(random);
    const sizes = coverage.map(() => 1 + Math.floor(random() * 4));
    for (const cancelled of [false, true]) {
      const c = await fair(coverage, { sizes, cancelDelay: 600 });
      const rates = [first, cap, cap], took = [true, false, true];
      const want = plan({ sizes, coverage, rates, limit: cap, group: 2, took });
      const start = await Promise.all(c.agencies.map(a => balance(c, a)));
      await fund(c, 0, rates[0]);
      if (cancelled) await submitFunding(c, 1, rates[1]);
      await fund(c, 2, rates[2]);
      await round(c, 0, 5); await round(c, 2, 5);
      await advance(3700);
      if (cancelled) {
        await refused(c.aegis.settle(0, gas), wrongStage); // money that may still count keeps every round open
        await advance(700);
        await wait(c.aegis.cancelUnconfirmed(1, gas));
      }
      await refused(c.aegis.settle(1, gas), wrongStage);
      for (const a of [2, 0]) await wait(c.aegis.settle(a, gas));
      await advance(120);
      await wait(c.aegis.sweep(gas));
      assert.deepEqual(await Promise.all(c.families.map(f => balance(c, f))), want.families);
      assert.deepEqual(await Promise.all(c.agencies.map(async (a, i) => start[i] - await balance(c, a))), want.deposit.map((d, a) => d - want.refunds[a]));
      assert.equal(await balance(c, c.treasury), want.treasury);
    }
  });

  it('holds a refund for a small group, gives nothing away and pays the treasury', async () => {
    // Agency 0 covers three people alone but shares only one, so its refund would show that person's payment.
    const c = await fair([[true, false], [true, false], [true, false], [true, true], [false, true], [false, true]]);
    const start = await balance(c, c.agencies[0]);
    await fund(c, 0, first); await fund(c, 1, cap);
    await round(c, 0); await round(c, 1);
    await advance(3700);
    const events = [];
    for (const a of [0, 1]) events.push((await wait(c.aegis.settle(a, gas))).logs.filter(log => log.address === c.at).map(log => log.topics[0]));
    assert.deepEqual(events[0], events[1]);
    assert.equal(start - await balance(c, c.agencies[0]), 4n * first);
    const report = await c.aegis.reportOf(0);
    assert.deepEqual([await decrypt64(report.spent, c.at, c.agencies[0]), await decrypt64(report.people, c.at, c.agencies[0])], [0n, 0n]);
    assert.equal(await decrypt64((await c.aegis.roundOf(0)).left, c.at, c.auditor), first - cap / 2n);
    await advance(120);
    await wait(c.aegis.sweep(gas));
    assert.equal(await balance(c, c.treasury), first - cap / 2n + cap / 2n);
    await refused(c.aegis.sweep(gas), wrongStage);
  });

  it('opens a report only when its own agency asks, after settlement', async () => {
    const c = await fair([[true, true], [true, true], [true, false], [true, false], [false, true], [false, true]], { sizes: [2, 1, 1, 3, 1, 1] });
    await refused(c.aegis.connect(c.agencies[0]).openReport(gas), wrongStage);
    await fund(c, 0, first); await fund(c, 1, cap);
    await round(c, 0); await round(c, 1);
    await advance(3700);
    for (const a of [0, 1]) await wait(c.aegis.settle(a, gas));
    const { spent, people } = await c.aegis.reportOf(0);
    for (const who of [c.agencies[1], c.auditor, c.registrar, c.treasury, c.outsider, c.families[0]])
      for (const handle of [spent, people]) await assert.rejects(decrypt64(handle, c.at, who));
    await assert.rejects(publicNumber(spent));
    for (const who of [c.auditor, c.registrar, c.outsider]) await refused(c.aegis.connect(who).openReport(gas), notAllowed);
    await wait(c.aegis.connect(c.agencies[0]).openReport(gas));
    assert.equal(await publicNumber(spent), 3n * cap / 2n + 4n * first);
    assert.equal(await publicNumber(people), 7n);
    await assert.rejects(publicNumber((await c.aegis.reportOf(1)).spent));
  });

  it('shows the auditor counts only, and shows nobody else a round', async () => {
    const c = await fair([[true, true], [true, true], [true, false], [true, false], [false, true], [false, true]]);
    await fund(c, 0, first); await fund(c, 1, cap);
    await round(c, 0); await round(c, 1);
    await advance(3700);
    for (const a of [0, 1]) await wait(c.aegis.settle(a, gas));
    for (const a of [0, 1]) {
      const r = await c.aegis.roundOf(a);
      assert.deepEqual([await decrypt64(r.full, c.at, c.auditor), await decrypt64(r.reduced, c.at, c.auditor)], [2n, 2n]);
      for (const handle of [r.rate, r.left, r.full, r.reduced])
        for (const who of [...c.agencies, c.registrar, c.treasury, c.outsider, c.families[0]]) await assert.rejects(decrypt64(handle, c.at, who));
      for (const who of [c.agencies[1 - a], c.auditor, c.registrar, c.outsider]) await assert.rejects(decrypt64(r.covered, c.at, who));
    }
    for (const who of [...c.agencies, c.registrar, c.auditor, c.treasury, c.outsider, c.families[1]]) {
      await assert.rejects(decrypt64(await c.aegis.receivedOf(0), c.at, who));
      await assert.rejects(helpers.decryptBool({ ebool: await c.aegis.coverageOf(0, 0), contractAddress: c.at, userAddress: who.address }));
    }
  });

  it('settles each agency once, only after closing and only when every round is finished', async () => {
    const c = await fair([[true, true], [true, true], [true, false], [true, false], [false, true], [false, true]]);
    await fund(c, 0, first); await fund(c, 1, cap);
    await round(c, 0); await round(c, 1);
    await refused(c.aegis.settle(0, gas), wrongStage); // still open for other agencies
    await advance(3700);
    await refused(c.aegis.sweep(gas), wrongStage);
    await wait(c.aegis.settle(0, gas));
    await refused(c.aegis.settle(0, gas), wrongStage);
    await advance(120);
    await refused(c.aegis.sweep(gas), wrongStage); // agency 1 is not settled yet
    await wait(c.aegis.settle(1, gas));
    await wait(c.aegis.sweep(gas));
  });

  it('refuses more than three agencies', async () => {
    const [registrar, auditor, treasury, , ...others] = await ethers.getSigners();
    const token = await (await ethers.deployContract('MockCUSD', [], gas)).getAddress();
    const closesAt = (await ethers.provider.getBlock('latest')).timestamp + 3600;
    const create = n => ethers.deployContract('AegisFair', [token, registrar.address, auditor.address, treasury.address, cap, 2, closesAt,
      others.slice(0, n).map(a => a.address), 60, 60], gas);
    await create(3);
    await refused(create(4), /BadInput/);
  });

  it('measures the cost of enrolment, payment and settlement', async () => {
    const random = seeded(77);
    const coverage = mixed(random, 6);
    const c = await fair(coverage);
    const show = async (label, receipt) => {
      const { globalHCU, maxHCUDepth } = await fhevm.computeTransactionHCU(receipt.hash).catch(() => ({}));
      console.log(`      ${label}: ${globalHCU} HCU, depth ${maxHCUDepth}, ${receipt.gasUsed} gas`);
    };
    const logs = await c.aegis.queryFilter(c.aegis.filters.Enrolled());
    await show('enrol', await ethers.provider.getTransactionReceipt(logs.at(-1).transactionHash));
    const locked = await c.aegis.queryFilter(c.aegis.filters.Locked());
    await show('lock', await ethers.provider.getTransactionReceipt(locked[0].transactionHash));
    for (const a of [0, 1, 2]) await fund(c, a, [first, cap, cap][a]);
    for (const size of [1, 6, 8]) {
      const state = await c.aegis.roundOf(0);
      await show(`process ${size}`, await wait(c.aegis.process(0, state.next, size, gas)));
    }
    for (const a of [0, 1, 2]) await round(c, a, 6);
    await advance(3700);
    for (const a of [0, 1, 2]) await show(`settle ${a}`, await wait(c.aegis.settle(a, gas)));
    await advance(120);
    await show('sweep', await wait(c.aegis.sweep(gas)));
  });
});
