export function cappedRate(rate: bigint, limit: bigint): bigint {
  return rate < limit ? rate : limit;
}

export function aegisPayment(offer: bigint, limit: bigint, received: bigint): bigint {
  const room = limit > received ? limit - received : 0n;
  return offer < room ? offer : room;
}

export function seeded(seed: number): () => number {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

export type Programme = {
  sizes: number[];
  coverage: boolean[][];
  rates: bigint[];
  limit: bigint;
};

/** Compute sequential policy results, including zero receipts for all uncovered families. */
export function programmePayments({ sizes, coverage, rates, limit }: Programme): bigint[][] {
  const received = sizes.map(() => 0n);
  return rates.map((rate, agency) => sizes.map((size, household) => {
    const people = BigInt(Math.min(size, 10));
    const offer = coverage[household][agency] ? people * cappedRate(rate, limit) : 0n;
    const pay = aegisPayment(offer, people * limit, received[household]);
    received[household] += pay;
    return pay;
  }));
}

export function parityFixture(seed = 29117): Programme {
  const random = seeded(seed);
  const sizes = Array.from({ length: 50 }, () => 1 + Math.floor(random() * 5));
  const coverage = sizes.map(() => Array.from({ length: 3 }, () => random() < 0.5));
  return { sizes, coverage, limit: 6_660n, rates: [4_500n, 6_660n, 5_200n] };
}

/**
 * What each agency pays for one shared person when the cost is split equally. Nobody pays more than it offered, and then
 * the others share the rest. This serves the lowest offer first, while AegisFair.sol uses one formula, so each checks the other.
 */
export function equalParts(offers: bigint[], limit: bigint): bigint[] {
  const capped = offers.map(offer => cappedRate(offer, limit));
  const order = [...offers.keys()].sort((a, b) => capped[a] < capped[b] ? -1 : capped[a] > capped[b] ? 1 : 0);
  const paid = offers.map(() => 0n);
  let left = limit;
  for (const [position, agency] of order.entries()) {
    const sharing = BigInt(order.length - position);
    if (capped[agency] * sharing <= left) { paid[agency] = capped[agency]; left -= capped[agency]; continue; }
    for (const other of order.slice(position)) paid[other] = (left + sharing - 1n) / sharing; // rounded up, as in the contract
    break;
  }
  return paid;
}

/** Each agency's cost after the split. `took` is false for an agency that never paid in. Payments to families do not change. */
export function fairCosts({ sizes, coverage, rates, limit }: Programme, group: number, took = rates.map(() => true)) {
  const agencies = rates.map(() => ({ deposit: 0n, cost: 0n, people: 0n, full: 0, shared: 0, refund: 0n }));
  const families = sizes.map((size, household) => {
    const people = BigInt(Math.min(size, 10));
    const covering = [...rates.keys()].filter(agency => took[agency] && coverage[household][agency]);
    const offers = covering.map(agency => cappedRate(rates[agency], limit));
    const parts = equalParts(offers, limit);
    if (people > 0n) for (const [i, agency] of covering.entries()) {
      const a = agencies[agency];
      a.deposit += people * offers[i]; a.cost += people * parts[i]; a.people += people;
      if (parts[i] < offers[i]) a.shared++; else a.full++;
    }
    const offered = offers.reduce((sum, offer) => sum + offer, 0n);
    return people * cappedRate(offered, limit);
  });
  for (const a of agencies) if (a.full >= group && a.shared >= group) a.refund = a.deposit - a.cost;
  const total = (values: bigint[]) => values.reduce((sum, value) => sum + value, 0n);
  return { families, agencies, treasury: total(agencies.map(a => a.deposit - a.refund)) - total(families) };
}
