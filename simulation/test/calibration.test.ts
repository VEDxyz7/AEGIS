import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, generate, limitPerPerson, organisations, scenarios, targets } from '../src/calibration.ts';
import { parityFixture, programmePayments } from '../src/model.ts';

test('all assumptions reproduce the WFP calibration inputs with 18 fictional organisations', () => {
  for (const assumption of scenarios) {
    const data = generate(220226, assumption);
    assert.equal(data.synthetic, true);
    assert.equal(data.households.length, targets.households);
    assert.equal(data.second.length, targets.overlapHouseholds);
    assert.equal(new Set(data.second.map(o => o.householdId)).size, targets.overlapHouseholds);
    assert.equal(data.second.reduce((sum, o) => sum + o.amount, 0), targets.secondPayments);
    assert.equal([...data.first, ...data.second].reduce((sum, o) => sum + o.amount, 0), targets.planned);
    assert.equal(new Set(data.first.map(o => o.organization)).size, organisations.length);
    for (const [i, second] of data.second.entries()) {
      assert.notEqual(second.organization, data.first[i].organization);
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
