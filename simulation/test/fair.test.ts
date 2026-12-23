import assert from 'node:assert/strict';
import { test } from 'node:test';
import { equalParts, fairCosts, programmePayments, seeded } from '../src/model.ts';

test('splits one shared person equally, unless an agency offered less', () => {
  const limit = 12_300n;
  assert.deepEqual(equalParts([10_800n], limit), [10_800n]);
  assert.deepEqual(equalParts([10_800n, 12_300n], limit), [6_150n, 6_150n]);
  assert.deepEqual(equalParts([10_800n, 12_300n, 12_300n], limit), [4_100n, 4_100n, 4_100n]);
  assert.deepEqual(equalParts([2_000n, 12_300n, 12_300n], limit), [2_000n, 5_150n, 5_150n]);
  assert.deepEqual(equalParts([2_000n, 3_000n, 12_300n], limit), [2_000n, 3_000n, 7_300n]);
  assert.deepEqual(equalParts([2_000n, 3_000n], limit), [2_000n, 3_000n]);
  assert.deepEqual(equalParts([99_999n, 0n, 5n], 7n), [4n, 0n, 4n]);
});

test('always covers the payment, never costs more than the offer, and ignores the order', () => {
  const random = seeded(8);
  for (let i = 0; i < 20_000; i++) {
    const limit = 1n + BigInt(Math.floor(random() * 60));
    const offers = Array.from({ length: 1 + Math.floor(random() * 3) }, () => BigInt(Math.floor(random() * 70)));
    const parts = equalParts(offers, limit);
    const paid = parts.reduce((sum, part) => sum + part, 0n), offered = offers.reduce((sum, offer) => sum + (offer < limit ? offer : limit), 0n);
    const due = offered < limit ? offered : limit;
    assert.ok(paid >= due && paid - due < 3n); // whole units, so rounding adds at most two
    for (const [a, part] of parts.entries()) assert.ok(part <= offers[a] && part <= limit);
    assert.deepEqual(equalParts([...offers].reverse(), limit).reverse(), parts);
    // Whoever pays less than another agency has offered everything.
    for (const [a, x] of parts.entries()) for (const y of parts) if (x < y) assert.equal(x, offers[a] < limit ? offers[a] : limit);
  }
});

test('families receive the same money as with sequential rounds', () => {
  const random = seeded(99);
  for (let i = 0; i < 200; i++) {
    const programme = { limit: 12_300n, rates: [0, 1, 2].map(() => BigInt(Math.floor(random() * 14_000))),
      sizes: Array.from({ length: 30 }, () => Math.floor(random() * 12)), coverage: Array.from({ length: 30 }, () => [0, 1, 2].map(() => random() < .5)) };
    const rounds = programmePayments(programme), fair = fairCosts(programme, 2);
    assert.deepEqual(fair.families, programme.sizes.map((_, h) => rounds.reduce((sum, round) => sum + round[h], 0n)));
    assert.ok(fair.treasury >= 0n);
  }
});
