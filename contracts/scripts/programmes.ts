import { programmePayments, seeded, type Programme } from '../../simulation/src/model.ts';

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
