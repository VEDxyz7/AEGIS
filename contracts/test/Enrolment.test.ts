import assert from 'node:assert/strict';
import { UNIT, advance, balance, decrypt64, ethers, fhevm, fund, gas, helpers, round, seeded } from './helpers/aegis.js';
import { fairCosts } from '../../simulation/src/model.ts';
import { demoId, expectedJoint, jointSmall, merged as mergedDemo, type Row } from '../scripts/programmes.ts';
import { cleanId, tagFor } from '../scripts/idtag.ts';

const cap = 12_300n * UNIT;
const rates = [10_800n * UNIT, cap, cap];
const wait = async tx => (await tx).wait();
const wrongStage = /WrongStage/, notAllowed = /NotAllowed/, badInput = /BadInput/;
const refused = (work, name) => assert.rejects(work, name);
const bits = (cover: boolean[]) => cover.reduce((sum, yes, a) => sum + (yes ? 1 << a : 0), 0);
const KEY = '0x' + '11'.repeat(32);
const tagOf = (person: number) => tagFor(KEY, demoId(person));
const merged = (rows: Row[]) => mergedDemo({ ...jointSmall, rows });
const yes = true, no = false;

async function open({ desks = 3, contractName = 'AegisFair', group = 2, closeIn = 36_000, enrolIn = 7_200, perDesk = 100 } = {}) {
  const [organiser, auditor, treasury, outsider, keeper, ...rest] = await ethers.getSigners();
  const deskSigners = rest.slice(0, desks), agencies = rest.slice(desks, desks + 3), wallets = rest.slice(desks + 3);
  const token = await ethers.deployContract('MockCUSD', [], gas);
  const tk = await token.getAddress();
  const now = (await ethers.provider.getBlock('latest')).timestamp;
  const enrolment = await ethers.deployContract('Enrolment', [deskSigners.map(d => d.address), 3, perDesk, now + enrolIn], gas);
  const en = await enrolment.getAddress();
  const create = (registrar, agencyList = agencies) => ethers.deployContract(contractName, [tk, registrar, auditor.address, treasury.address, cap, group,
    now + closeIn, agencyList.map(a => a.address), 60, 86_400], gas);
  const aegis = await create(en);
  const at = await aegis.getAddress();
  await wait(enrolment.connect(organiser).setProgramme(at, gas));
  for (const agency of agencies) {
    await wait(token.mint(agency.address, 100_000_000n * UNIT, gas));
    await wait(token.connect(agency).setOperator(at, 2 ** 47, gas));
  }
  return { organiser, auditor, treasury, outsider, keeper, desks: deskSigners, agencies, wallets, families: wallets, token, tk, enrolment, en, aegis, at, closeIn, create };
}

async function register(c, row: Row, wallet: string, desk = c.desks[row.desk]) {
  const e = await fhevm.client.encryptValues({ values: [{ type: 'euint64', value: tagOf(row.person) }, { type: 'euint8', value: BigInt(row.size) },
    { type: 'euint8', value: BigInt(bits(row.cover)) }], contractAddress: c.en, userAddress: desk.address });
  return wait(c.enrolment.connect(desk).register(wallet, ...e.encryptedValues, e.inputProof, gas));
}
async function compareAll(c, batch = 40) {
  while (await c.enrolment.comparing() < await c.enrolment.entryCount())
    await wait(c.enrolment.connect(c.keeper).compare(await c.enrolment.comparing(), await c.enrolment.against(), batch, gas));
}
async function finishDesks(c) { for (const desk of c.desks) await wait(c.enrolment.connect(desk).finish(gas)); }
async function sendAll(c, batch = 4) { while (await c.enrolment.sent() < await c.enrolment.entryCount()) await wait(c.enrolment.connect(c.keeper).send(batch, gas)); }
async function enrolAll(c, rows: Row[], batch = 40) {
  for (const [i, row] of rows.entries()) await register(c, row, c.wallets[i].address);
  await compareAll(c, batch); await finishDesks(c); await sendAll(c);
}
const number32 = (c, euint32, who) => helpers.decryptUint32({ euint32, contractAddress: c.en, userAddress: who.address });

const example: Row[] = [
  { desk: 0, person: 1, size: 2, cover: [yes, no, no] },
  { desk: 1, person: 2, size: 1, cover: [no, yes, no] },
  { desk: 2, person: 1, size: 3, cover: [no, yes, no] }, // person 1 again
  { desk: 0, person: 3, size: 4, cover: [yes, yes, yes] },
  { desk: 1, person: 1, size: 2, cover: [no, no, yes] }, // and again
  { desk: 1, person: 4, size: 5, cover: [yes, no, no] },
  { desk: 2, person: 5, size: 1, cover: [no, no, no] },
];

describe('Joint enrolment', function () {
  this.timeout(400_000);

  for (const contractName of ['AegisFair', 'Aegis']) it(`gives a person on several lists one limit and every agency's help, with ${contractName}`, async () => {
    const c = await open({ contractName });
    await enrolAll(c, example, 3);
    assert.equal(await c.aegis.locked(), true);
    const { sizes, coverage, repeats } = merged(example);
    for (const a of [0, 1, 2]) await fund(c, a, rates[a]);
    for (const a of [0, 1, 2]) await round(c, a, 4);
    const want = fairCosts({ sizes, coverage, rates, limit: cap }, 2);
    const got = await Promise.all(example.map((_, i) => balance(c, c.wallets[i])));
    assert.deepEqual(got, want.families);
    assert.equal(got[0], 2n * cap);
    assert.deepEqual([got[2], got[4]], [0n, 0n]);
    assert.equal(await number32(c, await c.enrolment.repeatsHandle(), c.auditor), repeats);
  });

  it('keeps all agency help when comparison is resumed while desks are still adding cards', async () => {
    const c = await open();
    const rows: Row[] = [
      { desk: 0, person: 99, size: 2, cover: [true, false, false] },
      { desk: 1, person: 99, size: 5, cover: [false, true, false] },
      { desk: 2, person: 99, size: 1, cover: [false, false, true] },
    ];
    for (const [i, row] of rows.entries()) {
      await register(c, row, c.wallets[i].address);
      await compareAll(c, 1);
    }
    await finishDesks(c); await sendAll(c, 1);
    for (const a of [0, 1, 2]) {
      assert.equal(await decrypt64((await c.aegis.roundOf(a)).covered, c.at, c.agencies[a]), 2n);
      await fund(c, a, rates[a]);
      await round(c, a, 1);
    }
    assert.deepEqual(await Promise.all(rows.map((_, i) => balance(c, c.wallets[i]))), [2n * cap, 0n, 0n]);
    assert.equal(await number32(c, await c.enrolment.repeatsHandle(), c.auditor), 2);
  });

  it('runs the small joint programme from the desks to the treasury', async () => {
    const c = await open({ group: jointSmall.minGroup });
    const want = expectedJoint(jointSmall);
    await enrolAll(c, jointSmall.rows);
    const start = await Promise.all(c.agencies.map(a => balance(c, a)));
    for (const a of [0, 1, 2]) await fund(c, a, jointSmall.rates[a]);
    for (const a of [0, 1, 2]) await round(c, a, 10);
    await advance(c.closeIn);
    for (const a of [0, 1, 2]) await wait(c.aegis.settle(a, gas));
    await advance(120);
    await wait(c.aegis.sweep(gas));
    assert.deepEqual(await Promise.all(jointSmall.rows.map((_, i) => balance(c, c.wallets[i]))), want.families);
    assert.deepEqual(await Promise.all(c.agencies.map(async (a, i) => start[i] - await balance(c, a))), want.agencies.map(a => a.deposit - a.refund));
    assert.equal(await balance(c, c.treasury), want.treasury);
    assert.equal(await number32(c, await c.enrolment.repeatsHandle(), c.auditor), want.repeats);
    const released = want.agencies.map(a => a.refund > 0n);
    assert.deepEqual([...released].sort(), [false, true, true]); // this programme shows a released refund and a held one
    for (const [i, agency] of c.agencies.entries()) {
      const { spent, people } = await c.aegis.reportOf(i);
      assert.deepEqual([await decrypt64(spent, c.at, agency), await decrypt64(people, c.at, agency)], released[i] ? [want.agencies[i].cost, want.agencies[i].people] : [0n, 0n]);
    }
  });

  it('matches plain arithmetic for random lists, whatever the batch size', async () => {
    for (const batch of [1, 7, 50]) {
      const random = seeded(400 + batch);
      const used = [new Set<number>(), new Set<number>(), new Set<number>()];
      const rows: Row[] = [];
      while (rows.length < 18) {
        const desk = Math.floor(random() * 3), person = Math.floor(random() * 11);
        if (used[desk].has(person)) continue; // a desk notices its own repeats
        used[desk].add(person);
        rows.push({ desk, person, size: 1 + Math.floor(random() * 5), cover: [0, 1, 2].map(() => random() < .5) });
      }
      const c = await open();
      await enrolAll(c, rows, batch);
      const { sizes, coverage, repeats } = merged(rows);
      assert.ok(repeats > 4);
      const want = fairCosts({ sizes, coverage, rates, limit: cap }, 2);
      for (const a of [0, 1, 2]) await fund(c, a, rates[a]);
      for (const a of [0, 1, 2]) await round(c, a, 8);
      assert.deepEqual(await Promise.all(rows.map((_, i) => balance(c, c.wallets[i]))), want.families);
      assert.equal(await number32(c, await c.enrolment.repeatsHandle(), c.auditor), repeats);
      for (const a of [0, 1, 2]) assert.equal(await decrypt64((await c.aegis.roundOf(a)).covered, c.at, c.agencies[a]),
        sizes.reduce((sum, size, i) => sum + (coverage[i][a] ? BigInt(size) : 0n), 0n));
    }
  });

  it('shows nobody an entry, a match or the list', async () => {
    const c = await open();
    await enrolAll(c, example);
    for (const i of [0, 2]) {
      const e = await c.enrolment.entryOf(i);
      const row = example[i];
      for (const who of [...c.desks, ...c.agencies, c.auditor, c.treasury, c.organiser, c.keeper, c.wallets[i], c.wallets[1]]) {
        const args = { contractAddress: c.en, userAddress: who.address };
        await assert.rejects(helpers.decryptUint64({ euint64: e.tag, ...args }));
        await assert.rejects(helpers.decryptUint8({ euint8: e.size, ...args }));
        await assert.rejects(helpers.decryptUint8({ euint8: e.cover, ...args }));
        await assert.rejects(helpers.decryptBool({ ebool: e.repeated, ...args }));
      }
      assert.equal(e.desk, BigInt(row.desk + 1));
    }
    for (const who of [...c.desks, ...c.agencies, c.organiser, c.keeper, c.treasury]) await assert.rejects(number32(c, await c.enrolment.repeatsHandle(), who));
    // The family sees its own size and limit in the programme, as before. A repeated card shows no limit.
    const limit = async i => decrypt64(await c.aegis.limitOf(i), c.at, c.wallets[i]);
    assert.deepEqual([await limit(0), await limit(2)], [2n * cap, 0n]);
  });

  // Local storage is not encrypted, so gas can be compared only on testnet.
  it('takes the same public steps for a repeated entry as for any other', async () => {
    const same: Row = { desk: 1, person: 1, size: 2, cover: [no, yes, no] };
    const shapes = [];
    for (const person of [1, 9]) {
      const c = await open();
      const trace = receipt => receipt.logs.map(log => `${log.address === c.en ? 'enrolment' : log.address === c.at ? 'programme' : 'zama'} ${log.topics[0]}`);
      await register(c, example[0], c.wallets[0].address);
      const steps = [trace(await register(c, { ...same, person }, c.wallets[1].address))];
      steps.push(trace(await wait(c.enrolment.compare(0, 0, 10, gas))));
      await finishDesks(c);
      steps.push(trace(await wait(c.enrolment.send(2, gas))));
      shapes.push(steps);
    }
    assert.deepEqual(shapes[0], shapes[1]);
  });

  it('lets only desks enrol, only while enrolment is open, and only new, usable cards', async () => {
    const c = await open({ perDesk: 3 });
    const row = example[0];
    const card = c.wallets[0].address;
    for (const who of [c.organiser, c.auditor, c.agencies[0], c.outsider, c.wallets[1]]) await refused(register(c, row, card, who), notAllowed);
    await register(c, row, card);
    await refused(register(c, { ...row, desk: 1 }, card), badInput);
    for (const bad of [ethers.ZeroAddress, c.en, c.at, c.tk, c.auditor.address, c.treasury.address, c.agencies[2].address, c.desks[1].address])
      await refused(register(c, row, bad), badInput);
    for (const i of [1, 2]) await register(c, { ...row, person: 20 + i }, c.wallets[i].address);
    await refused(register(c, { ...row, person: 30 }, c.wallets[3].address), badInput); // this desk is full
    await register(c, { ...row, person: 30, desk: 1 }, c.wallets[3].address);
    await wait(c.enrolment.connect(c.desks[1]).finish(gas));
    await refused(register(c, { ...row, person: 31, desk: 1 }, c.wallets[4].address), wrongStage);
    await refused(c.enrolment.connect(c.desks[1]).finish(gas), wrongStage);
    await refused(c.enrolment.connect(c.outsider).finish(gas), notAllowed);
    await compareAll(c);
    await refused(c.enrolment.send(1, gas), wrongStage); // two desks are still open
    await advance(7_300);
    await refused(register(c, { ...row, person: 32, desk: 2 }, c.wallets[4].address), wrongStage);
    await sendAll(c, 2);
    assert.equal(await c.aegis.householdCount(), 4n);
    await refused(c.enrolment.send(1, gas), wrongStage);
  });

  it('compares in one fixed order and sends nothing before every comparison is done', async () => {
    const c = await open();
    await refused(c.enrolment.compare(0, 0, 1, gas), wrongStage);
    for (const [i, row] of example.entries()) await register(c, row, c.wallets[i].address);
    await finishDesks(c);
    await refused(c.enrolment.send(1, gas), wrongStage);
    await refused(c.enrolment.compare(0, 0, 0, gas), badInput);
    await wait(c.enrolment.compare(0, 0, 2, gas));
    const [comparing, against] = [await c.enrolment.comparing(), await c.enrolment.against()];
    await refused(c.enrolment.compare(0, 0, 2, gas), wrongStage); // a late copy of the same call
    await refused(c.enrolment.compare(comparing, against + 1n, 2, gas), wrongStage);
    await refused(c.enrolment.send(1, gas), wrongStage);
    await compareAll(c, 2);
    await refused(c.enrolment.compare(await c.enrolment.comparing(), 0, 1, gas), wrongStage);
    await refused(c.enrolment.send(0, gas), badInput);
    await sendAll(c, 3);
    // Nobody can enrol around the desks, not even the organiser.
    const e = await fhevm.client.encryptValues({ values: [{ type: 'euint8', value: 1n }, { type: 'ebool', value: true }], contractAddress: c.at, userAddress: c.organiser.address });
    await refused(c.aegis.connect(c.organiser).enrol(c.wallets[9].address, e.encryptedValues[0], [e.encryptedValues[1]], e.inputProof, gas), notAllowed);
  });

  it('names its programme once, and only a programme that fits', async () => {
    const c = await open();
    const now = (await ethers.provider.getBlock('latest')).timestamp;
    const fresh = async (agencyCount = 3) => ethers.deployContract('Enrolment', [c.desks.map(d => d.address), agencyCount, 10, now + 9_000], gas);
    const e = await fresh();
    await refused(c.enrolment.connect(c.organiser).setProgramme(c.at, gas), wrongStage);
    await refused(e.connect(c.outsider).setProgramme(c.at, gas), notAllowed);
    await refused(e.connect(c.organiser).setProgramme(c.at, gas), badInput); // that programme has another registrar
    for (const count of [2, 4]) {
      const other = await fresh(count);
      const programme = await c.create(await other.getAddress());
      await assert.rejects(other.connect(c.organiser).setProgramme(await programme.getAddress(), gas));
    }
    const right = await c.create(await e.getAddress());
    await wait(e.connect(c.organiser).setProgramme(await right.getAddress(), gas));
    const row = example[0];
    const bad = [[[c.desks[0].address], 3, 10, now + 9_000], [[c.desks[0].address, c.desks[0].address], 3, 10, now + 9_000],
      [[c.desks[0].address, ethers.ZeroAddress], 3, 10, now + 9_000], [c.desks.map(d => d.address), 1, 10, now + 9_000],
      [c.desks.map(d => d.address), 3, 0, now + 9_000], [c.desks.map(d => d.address), 3, 334, now + 9_000], [c.desks.map(d => d.address), 3, 10, now - 1]];
    for (const args of bad) await refused(ethers.deployContract('Enrolment', args, gas), badInput);
    assert.equal(row.desk, 0);
  });

  it('tells only the auditor who a repeated card belongs to, and only after that desk asks', async () => {
    const c = await open();
    await enrolAll(c, example);
    const first = async i => (await c.enrolment.reviewOf(i)).first;
    await refused(c.enrolment.connect(c.desks[0]).review(4, 5, gas), notAllowed); // entry 4 came from desk 1
    await refused(c.enrolment.connect(c.outsider).review(4, 5, gas), notAllowed);
    await refused(c.enrolment.connect(c.desks[1]).review(4, 0, gas), badInput);
    await wait(c.enrolment.connect(c.desks[1]).review(4, 1, gas));
    await assert.rejects(number32(c, await first(4), c.auditor)); // not finished yet
    await wait(c.enrolment.connect(c.desks[1]).review(4, 5, gas));
    await refused(c.enrolment.connect(c.desks[1]).review(4, 5, gas), wrongStage);
    assert.equal(await number32(c, await first(4), c.auditor), 1); // the oldest card, counted from 1
    for (const who of [...c.desks, ...c.agencies, c.organiser, c.keeper]) await assert.rejects(number32(c, await first(4), who));
    await wait(c.enrolment.connect(c.desks[1]).review(5, 9, gas));
    assert.equal(await number32(c, await first(5), c.auditor), 0); // this person was new
    await wait(c.enrolment.connect(c.desks[0]).review(0, 1, gas));
    assert.equal(await number32(c, await first(0), c.auditor), 0);
    await refused(c.enrolment.connect(c.desks[0]).review(99, 1, gas), wrongStage);
  });

  it('shows the number of repeats only when it is large enough', async () => {
    for (const repeats of [4, 5]) {
      const c = await open();
      const rows: Row[] = [...Array.from({ length: 6 }, (_, i) => ({ desk: 0, person: i, size: 1, cover: [yes, no, no] })),
        ...Array.from({ length: repeats }, (_, i) => ({ desk: 1, person: i, size: 1, cover: [no, yes, no] }))];
      for (const [i, row] of rows.entries()) await register(c, row, c.wallets[i].address);
      await refused(c.enrolment.connect(c.auditor).openRepeats(gas), wrongStage);
      await compareAll(c, 7); await finishDesks(c);
      // A running count would show the auditor which card raised it.
      await assert.rejects(number32(c, await c.enrolment.repeatsHandle(), c.auditor));
      await sendAll(c);
      await refused(c.enrolment.connect(c.organiser).openRepeats(gas), notAllowed);
      await wait(c.enrolment.connect(c.auditor).openRepeats(gas));
      await refused(c.enrolment.connect(c.auditor).openRepeats(gas), wrongStage);
      assert.equal(await helpers.decryptPublicUint32({ euint32: await c.enrolment.shownHandle() }), repeats === 5 ? 5 : 0);
      assert.equal(await number32(c, await c.enrolment.repeatsHandle(), c.auditor), repeats);
    }
  });

  it('turns one ID number into one tag, however it is typed', () => {
    // The website must match this example.
    assert.equal(tagFor(KEY, 'DEMO-000001'), 3369942550182724206n);
    for (const typed of ['demo-000001', ' DEMO 000 001 ', 'DEMO.000–001', 'ＤＥＭＯ-000001']) assert.equal(tagFor(KEY, typed), tagFor(KEY, 'DEMO-000001'));
    assert.notEqual(tagFor(KEY, 'DEMO-000002'), tagFor(KEY, 'DEMO-000001'));
    assert.notEqual(tagFor('0x' + '12'.repeat(32), 'DEMO-000001'), tagFor(KEY, 'DEMO-000001'));
    for (const bad of ['', '12', 'DEMO_1', '1'.repeat(33), 'a\u0000bcd']) assert.throws(() => cleanId(bad), /ID number/);
  });

  it('measures the cost', async () => {
    const random = seeded(5);
    const rows: Row[] = Array.from({ length: 36 }, (_, i) => ({ desk: i % 3, person: Math.floor(random() * 300), size: 1 + Math.floor(random() * 5),
      cover: [0, 1, 2].map(() => random() < .5) }));
    const c = await open();
    const show = async (label, receipt, per = 0) => {
      const { globalHCU, maxHCUDepth } = await fhevm.computeTransactionHCU(receipt.hash);
      console.log(`      ${label}: ${globalHCU} HCU, depth ${maxHCUDepth}, ${receipt.gasUsed} gas${per ? `, per comparison ${Math.round(Number(globalHCU) / per)} HCU and ${Math.round(Number(receipt.gasUsed) / per)} gas` : ''}`);
      assert.ok(globalHCU < 20_000_000 && maxHCUDepth < 5_000_000);
    };
    let last;
    for (const [i, row] of rows.entries()) last = await register(c, row, c.wallets[i].address);
    await show('register', last);
    for (const n of [1, 10, 50]) await show(`compare ${n}`, await wait(c.enrolment.compare(await c.enrolment.comparing(), await c.enrolment.against(), n, gas)), n);
    await compareAll(c, 50); await finishDesks(c);
    await show('send 1', await wait(c.enrolment.send(1, gas)));
    await show('send 4', await wait(c.enrolment.send(4, gas)));
    await sendAll(c, 4);
    await show('review', await wait(c.enrolment.connect(c.desks[2]).review(35, 50, gas)));
  });
});
