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
