import { readFileSync } from 'node:fs';
import { aegisPayment, seeded } from './model.ts';

const wfp = JSON.parse(readFileSync(new URL('../../reference/data/wfp-ukraine-2022.json', import.meta.url), 'utf8'));
const counts = wfp.withCoordination;
export const limitPerPerson = wfp.standardRate.perPersonPerPeriod as number;
export const targets = Object.freeze({
  households: Math.round(counts.householdsUploaded / 1000),
  planned: Math.round(counts.assistanceUploaded / 1000),
  overlapHouseholds: Math.round(counts.householdsPrevented / 1000),
  secondPayments: Math.round(counts.assistancePrevented / 1000),
});
export const organisations = [
  'Amber Commons', 'Birch Relief', 'Cedar Table', 'Dawn Bridge', 'Elm Haven', 'Fern Support',
  'Grove Partners', 'Harbor Meadow', 'Indigo Pantry', 'Juniper Circle', 'Kestrel Trust',
  'Linden House', 'Maple Neighbours', 'North Orchard', 'Oak Lantern', 'Pine Shelter',
  'Quill Community', 'River Vale',
];
export const scenarios = [0, 10, 25, 50].flatMap(partialShare =>
  [25, 50, 75].map(firstShare => ({ partialShare, firstShare })));

export type Assumptions = { partialShare: number; firstShare: number };
export type Model = 'full-rate' | 'legacy';
type Household = { id: string; size: number };
type Offer = { householdId: string; organization: string; category: string; currency: 'UAH';
  amount: number; start: string; end: string };

function allocate(total: number, capacities: number[]): number[] {
  const capacity = capacities.reduce((sum, value) => sum + value, 0);
  if (total < 0 || total > capacity) throw new Error('Planned total is outside synthetic capacity');
  const amounts = capacities.map(value => Math.floor(value * total / capacity));
  let remainder = total - amounts.reduce((sum, value) => sum + value, 0);
  for (const [i, max] of capacities.entries()) {
    if (remainder === 0) break;
    if (amounts[i] < max) {
      amounts[i]++;
      remainder--;
    }
  }
  if (remainder !== 0) throw new Error('Synthetic allocation did not conserve the planned total');
  return amounts;
}

function fitSizes(count: number, people: number, random: () => number) {
  if (people < count || people > 6 * count) throw new Error('Household size capacity exceeded');
  const sizes = Array<number>(count).fill(1);
  const slots = Array.from({ length: count * 5 }, (_, i) => i % count);
  for (let i = 0; i < people - count; i++) {
    const j = i + Math.floor(random() * (slots.length - i));
    [slots[i], slots[j]] = [slots[j], slots[i]];
    sizes[slots[i]]++;
  }
  return sizes;
}

export function generate(seed: number, { partialShare, firstShare }: Assumptions, model: Model = 'full-rate') {
  const random = seeded(seed);
  const overlapCount = targets.overlapHouseholds;
  const singleCount = targets.households - overlapCount;
  // Membership uses position only. The draws do not use partial status.
  const legacy = model === 'legacy';
  const overlapSizes = legacy ? Array.from({ length: overlapCount }, () => 3 + Math.floor(random() * 3))
    : fitSizes(overlapCount, 184 + (seed & 1), random);
  const partialCount = Math.round(overlapCount * partialShare / 100);
  const firstOverlaps = overlapSizes.map((size, i) =>
    size * limitPerPerson * (i < partialCount ? firstShare : 100) / 100);
  const overlapTotal = firstOverlaps.reduce((sum, v) => sum + v, 0);
  const caps = overlapSizes.map(size => size * limitPerPerson);
  const secondAmounts = legacy ? allocate(targets.secondPayments, caps) : caps;
  const remaining = targets.planned - secondAmounts.reduce((sum, value) => sum + value, 0) - overlapTotal;
  const singleSizes = legacy ? Array.from({ length: singleCount }, () => 1 + Math.floor(random() * 5))
    : fitSizes(singleCount, Math.round(remaining / limitPerPerson), random);
  const households: Household[] = [...overlapSizes, ...singleSizes].map((size, i) => ({ id: `synthetic-${i + 1}`, size }));
  const eligible = households.slice(0, overlapCount);
  const firstSingles = legacy ? allocate(remaining, singleSizes.map(size => size * limitPerPerson))
    : singleSizes.map(size => size * limitPerPerson);
  const firstOrgs = households.map(() => Math.floor(random() * organisations.length));
  const makeOffer = ({ id }: Household, organization: string, amount: number): Offer => ({
    householdId: id, organization, category: 'cash assistance', currency: 'UAH', amount,
    start: wfp.period.start, end: wfp.period.end,
  });
  const first = [...firstOverlaps, ...firstSingles].map((amount, i) =>
    makeOffer(households[i], organisations[firstOrgs[i]], amount));
  const second = secondAmounts.map((amount, i) => makeOffer(eligible[i],
    organisations[(firstOrgs[i] + 1 + Math.floor(random() * (organisations.length - 1))) % organisations.length], amount));
  return { synthetic: true, model, seed, partialShare, firstShare, partialCount, households, first, second };
}

export function partialDiagnostics(data: ReturnType<typeof generate>) {
  let people = 0;
  let partialPeople = 0;
  let partialSecondPayments = 0;
  let secondPayments = 0;
  let owed = 0;
  for (const [i, offer] of data.second.entries()) {
    const size = data.households[i].size;
    people += size;
    secondPayments += offer.amount;
    if (i >= data.partialCount) continue;
    partialPeople += size;
    partialSecondPayments += offer.amount;
    owed += Math.min(offer.amount, size * limitPerPerson - data.first[i].amount);
  }
  return { people, partialPeople, partialSecondPayments, owed,
    peopleShare: partialPeople / people, secondPaymentShare: partialSecondPayments / secondPayments };
}

export function compare(data: ReturnType<typeof generate>) {
  const limits = new Map(data.households.map(h => [h.id, h.size * limitPerPerson]));
  const demand = new Map<string, number>();
  const offers = [...data.first, ...data.second];
  for (const offer of offers) demand.set(offer.householdId, (demand.get(offer.householdId) ?? 0) + offer.amount);
  return (['No check', 'Shared records', 'AEGIS'] as const).map(policy => {
    const totals = new Map<string, number>();
    const paidRecords = new Map<string, { index: number; org: string }>();
    const visible = new Set<number>();
    for (const [index, offer] of offers.entries()) {
      const id = offer.householdId;
      const paid = totals.get(id) ?? 0;
      const limit = limits.get(id)!;
      let amount = offer.amount;
      if (policy === 'AEGIS') amount = Number(aegisPayment(BigInt(amount), BigInt(limit), BigInt(paid)));
      if (policy === 'Shared records' && paid > 0) {
        const earlier = paidRecords.get(id)!;
        if (earlier.org !== offer.organization) visible.add(earlier.index);
        amount = 0;
      }
      if (amount > 0) paidRecords.set(id, { index, org: offer.organization });
      totals.set(id, paid + amount);
    }
    let aboveLimit = 0;
    let stillOwed = 0;
    for (const [id, limit] of limits) {
      const paid = totals.get(id)!;
      aboveLimit += Math.max(0, paid - limit);
      stillOwed += Math.max(0, Math.min(limit, demand.get(id)!) - paid);
    }
    return { policy, aboveLimit, stillOwed, visibleRecords: visible.size };
  });
}
