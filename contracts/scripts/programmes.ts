import { fairCosts, programmePayments, seeded, type Programme } from '../../simulation/src/model.ts';

export const DECIMALS = 6;
export const UNIT = 10n ** BigInt(DECIMALS);
export const DENOMINATION = '1 test token = 1 UAH';
export const AGENCY_TEST_BALANCE = 5_000_000n * UNIT;
const limit = 12_300n * UNIT;

export type Demo = Programme & { name: string; seed?: number; minGroup: number; agencyNames: string[]; batchSizes: number[] };

export const small: Demo = {
  name: 'small', minGroup: 5, limit, batchSizes: [1, 1, 1],
  agencyNames: ['Amber Commons', 'Birch Relief', 'Cedar Table'],
  sizes: [2, 1, 4, 3],
  coverage: [[true, true, false], [true, false, true], [false, true, false], [false, false, true]],
  rates: [10_800n * UNIT, limit, limit],
};

export const main: Demo = (() => {
  const seed = 7251;
  const random = seeded(seed);
  const sizes = Array.from({ length: 50 }, () => 1 + Math.floor(random() * 5));
  return { name: 'main', seed, minGroup: 5, limit, sizes, batchSizes: [6, 1, 1], agencyNames: small.agencyNames,
    coverage: sizes.map(() => small.agencyNames.map(() => random() < .5)),
    rates: [10_800n * UNIT, limit, limit] };
})();

export function budget(demo: Demo, agency: number): bigint {
  const covered = demo.sizes.reduce((total, size, i) => total + (demo.coverage[i][agency] ? size : 0), 0);
  return BigInt(covered) * demo.rates[agency];
}

export function expectedProgramme(demo: Demo) {
  const payments = programmePayments(demo);
  const families = demo.sizes.map((_, i) => payments.reduce((sum, round) => sum + round[i], 0n));
  let treasury = 0n;
  const agencies = payments.map((round, agency) => {
    let full = 0;
    let reduced = 0;
    let paid = 0n;
    for (const [i, pay] of round.entries()) {
      if (demo.coverage[i][agency]) {
        if (pay === BigInt(demo.sizes[i]) * demo.rates[agency]) full++;
        else reduced++;
      }
      paid += pay;
    }
    const leftover = budget(demo, agency) - paid;
    const refund = full >= demo.minGroup && reduced >= demo.minGroup ? leftover : 0n;
    treasury += leftover - refund;
    return { full, reduced, refund };
  });
  return { payments, families, agencies, treasury };
}

/** One card given out by one desk. The same person can hold a card from two or three desks. */
export type Row = { desk: number; person: number; size: number; cover: boolean[] };
export type JointDemo = { name: string; minGroup: number; limit: bigint; rates: bigint[]; agencyNames: string[]; people: number; rows: Row[] };
export const DESKS = 3;
/** Made up on purpose, so it can never be a real person's number. */
export const demoId = (person: number) => `DEMO-${String(person + 1).padStart(6, '0')}`;

/** Every person goes to one desk. Some go to a second desk, and a few to all three. */
function jointDemo(name: string, seed: number, people: number, twice: number, thrice: number, minGroup: number): JointDemo {
  const random = seeded(seed);
  const pick = (n: number) => Math.floor(random() * n);
  const cover = () => { const row = small.agencyNames.map(() => random() < .5); if (!row.includes(true)) row[pick(3)] = true; return row; };
  const rows: Row[] = [];
  for (let person = 0; person < people; person++) {
    const size = 1 + pick(5), first = pick(DESKS);
    const visits = person < thrice ? DESKS : person < thrice + twice ? 2 : 1;
    for (let visit = 0; visit < visits; visit++) rows.push({ desk: (first + visit) % DESKS, person, size, cover: cover() });
  }
  for (let i = rows.length - 1; i > 0; i--) { const j = pick(i + 1); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return { name, minGroup, limit, rates: small.rates, agencyNames: small.agencyNames, people, rows };
}
export const jointSmall = jointDemo('joint-small', 4013, 14, 4, 1, 2);
export const joint = jointDemo('joint', 90210, 200, 26, 2, 10);

/** What AEGIS receives: a person's first card keeps the family size and gains every desk's agencies. Later cards get a size of zero. */
export function merged({ rows, rates, limit }: JointDemo): Programme & { repeats: number } {
  const first = new Map<number, number>();
  const sizes = rows.map(row => row.size), coverage = rows.map(row => [...row.cover]);
  for (const [i, { person, cover }] of rows.entries()) {
    const earlier = first.get(person);
    if (earlier === undefined) { first.set(person, i); continue; }
    cover.forEach((covered, agency) => { if (covered) coverage[earlier][agency] = true; });
    sizes[i] = 0;
  }
  return { sizes, coverage, rates, limit, repeats: rows.length - first.size };
}

export function expectedJoint(demo: JointDemo) {
  const programme = merged(demo);
  return { ...fairCosts(programme, demo.minGroup), payments: programmePayments(programme), repeats: programme.repeats, sizes: programme.sizes, coverage: programme.coverage };
}
