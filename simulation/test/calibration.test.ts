import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, generate, limitPerPerson, organisations, partialDiagnostics, scenarios, targets } from '../src/calibration.ts';
import { parityFixture, programmePayments } from '../src/model.ts';

test('all assumptions reproduce the WFP calibration inputs with 18 fictional organisations', () => {
  for (const assumption of scenarios) {
    const data = generate(220226, assumption);
    assert.equal(data.synthetic, true);
    assert.equal(data.households.length, targets.households);
    assert.equal(data.second.length, targets.overlapHouseholds);
    assert.equal(new Set(data.second.map(o => o.householdId)).size, targets.overlapHouseholds);
    assert.ok(Math.abs(data.second.reduce((sum, o) => sum + o.amount, 0) / targets.secondPayments - 1) < .005);
    assert.ok(Math.abs([...data.first, ...data.second].reduce((sum, o) => sum + o.amount, 0) / targets.planned - 1) < .005);
    assert.equal(new Set(data.first.map(o => o.organization)).size, organisations.length);
    for (const [i, second] of data.second.entries()) {
      assert.notEqual(second.organization, data.first[i].organization);
      assert.equal(second.amount, data.households[i].size * limitPerPerson);
      const pct = i < data.partialCount ? assumption.firstShare : 100;
      assert.equal(data.first[i].amount, data.households[i].size * limitPerPerson * pct / 100);
    }
  }
});

test('same seed reproduces records, ordering and outputs', () => {
  const a = generate(19, scenarios[7]);
  const b = generate(19, scenarios[7]);
  assert.deepEqual(a, b);
  assert.deepEqual(compare(a), compare(b));
  assert.notDeepEqual(a.households, generate(20, scenarios[7]).households);
});

test('policy outputs distinguish overspend, denied top-ups and disclosure', () => {
  const [noCheck, shared, aegis] = compare(generate(220226, { partialShare: 50, firstShare: 50 }));
  assert.ok(noCheck.aboveLimit > 0);
  assert.equal(noCheck.visibleRecords, 0);
  assert.equal(shared.aboveLimit, 0);
  assert.ok(shared.stillOwed > 0);
  assert.equal(shared.visibleRecords, 79);
  assert.deepEqual(aegis, { policy: 'AEGIS', aboveLimit: 0, stillOwed: 0, visibleRecords: 0 });
  const [, full] = compare(generate(220226, { partialShare: 0, firstShare: 50 }));
  assert.equal(full.stillOwed, 0);
  assert.deepEqual(programmePayments(parityFixture()).map(round => round.length), [50, 50, 50]);
});

test('partial-cohort weighting and owed amounts hold across 256 seeds per scenario', () => {
  for (const assumption of scenarios) {
    let peopleShare = 0;
    let secondPaymentShare = 0;
    let count = 0;
    for (let seed = 220226; seed < 220482; seed++) {
      const data = generate(seed, assumption);
      const d = partialDiagnostics(data);
      const [noCheck, shared, aegis] = compare(data);
      const planned = [...data.first, ...data.second].reduce((sum, item) => sum + item.amount, 0);
      assert.ok(Math.abs(planned / targets.planned - 1) < .005);
      assert.ok(Math.abs(d.people * limitPerPerson / targets.secondPayments - 1) < .005);
      assert.equal(shared.stillOwed, d.owed);
      assert.ok([184, 185].includes(d.people));
      assert.equal(d.owed + noCheck.aboveLimit, d.people * limitPerPerson);
      assert.equal(shared.visibleRecords, targets.overlapHouseholds);
      assert.equal(noCheck.visibleRecords, 0);
      assert.deepEqual(aegis, { policy: 'AEGIS', aboveLimit: 0, stillOwed: 0, visibleRecords: 0 });
      peopleShare += d.peopleShare;
      secondPaymentShare += d.secondPaymentShare;
      count = data.partialCount;
    }
    assert.ok(Math.abs(peopleShare / 256 - count / targets.overlapHouseholds) < .003);
    assert.ok(Math.abs(secondPaymentShare / 256 - count / targets.overlapHouseholds) < .003);
  }
  const original = partialDiagnostics(generate(220226, { partialShare: 50, firstShare: 25 }, 'legacy'));
  assert.equal(original.owed, 616_352);
  assert.equal(original.owed, original.partialSecondPayments);
});
