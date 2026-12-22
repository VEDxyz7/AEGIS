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

export function generate(seed: number, { partialShare, firstShare }: Assumptions) {
  const random = seeded(seed);
  // The cohort positions are fixed before drawing sizes. Partial membership never uses size or offer value.
  const households: Household[] = Array.from({ length: targets.households }, (_, i) => ({
    id: `synthetic-${i + 1}`, size: i < targets.overlapHouseholds ? 3 + Math.floor(random() * 3) : 1 + Math.floor(random() * 5),
  }));
  const eligible = households.slice(0, targets.overlapHouseholds);
  const partialCount = Math.round(eligible.length * partialShare / 100);
  const firstOverlaps = eligible.map(({ size }, i) =>
    size * limitPerPerson * (i < partialCount ? firstShare : 100) / 100);
  const overlapTotal = firstOverlaps.reduce((sum, v) => sum + v, 0);
  const singles = households.slice(eligible.length);
  const firstSingles = allocate(targets.planned - targets.secondPayments - overlapTotal,
    singles.map(({ size }) => size * limitPerPerson));
  const secondAmounts = allocate(targets.secondPayments, eligible.map(({ size }) => size * limitPerPerson));
  const firstOrgs = households.map(() => Math.floor(random() * organisations.length));
  const makeOffer = ({ id }: Household, organization: string, amount: number): Offer => ({
    householdId: id, organization, category: 'cash assistance', currency: 'UAH', amount,
    start: wfp.period.start, end: wfp.period.end,
  });
  const first = [...firstOverlaps, ...firstSingles].map((amount, i) =>
    makeOffer(households[i], organisations[firstOrgs[i]], amount));
  const second = secondAmounts.map((amount, i) => makeOffer(eligible[i],
    organisations[(firstOrgs[i] + 1 + Math.floor(random() * (organisations.length - 1))) % organisations.length], amount));
  return { synthetic: true, seed, partialShare, firstShare, partialCount, households, first, second };
}

export function partialDiagnostics(data: ReturnType<typeof generate>) {
  let people = 0;
  let partialPeople = 0;
  let partialSecondPayments = 0;
  let owed = 0;
  for (const [i, offer] of data.second.entries()) {
    const size = data.households[i].size;
    people += size;
    if (i >= data.partialCount) continue;
    partialPeople += size;
    partialSecondPayments += offer.amount;
    owed += Math.min(offer.amount, size * limitPerPerson - data.first[i].amount);
  }
  return { people, partialPeople, partialSecondPayments, owed,
    peopleShare: partialPeople / people, secondPaymentShare: partialSecondPayments / targets.secondPayments };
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
