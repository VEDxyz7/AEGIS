export async function readLogRanges<T>(first: number, last: number, read: (from: number, to: number) => Promise<T[]>) {
  if (!Number.isSafeInteger(first) || first < 0 || !Number.isSafeInteger(last)) throw new Error('Invalid log block range');
  const logs: T[] = [];
  for (let from = first; from <= last; from += 10_000) {
    logs.push(...await read(from, Math.min(last, from + 9999)));
  }
  return logs;
}
