import { main, small } from './programmes.ts';
import { OperatorError } from './runtime.ts';

/** Every public server in networks.ts accepts this many blocks per log request. */
const RANGE = 5_000;
const AGAIN = 'Wait a few minutes, then run the same command again.';

/** Public servers delete old blocks at different times, so ask each one, twice, until one has the answer. */
async function fromAny(servers, read, what: string) {
  for (const server of [...servers, ...servers]) {
    const found = await read(server).catch(() => null);
    if (found) return found;
  }
  throw new OperatorError(`No BNB server could supply ${what}. ${AGAIN}`);
}

async function inGroups<T, R>(items: T[], work: (item: T) => Promise<R>) {
  const done: R[] = [];
  for (let i = 0; i < items.length; i += 5) done.push(...await Promise.all(items.slice(i, i + 5).map(work)));
  return done;
}

export const readReceipts = (servers, hashes: Iterable<string>) => inGroups([...hashes], hash =>
  fromAny(servers, server => server.getTransactionReceipt(hash), `transaction ${hash}`));

/** The time of each block in these receipts. Reading by block hash rules out an answer about another block. */
export async function blockTimes(servers, receipts): Promise<Map<number, number>> {
  const blocks = new Map<number, string>(receipts.map(receipt => [receipt.blockNumber, receipt.blockHash]));
  return new Map(await inGroups([...blocks], async ([number, hash]): Promise<[number, number]> =>
    [number, (await fromAny(servers, server => server.getBlock(hash), `block ${number}`)).timestamp]));
}

/** One contract's events in these receipts, in order. */
export async function eventsOf(contract, receipts) {
  const address = await contract.getAddress();
  return receipts.flatMap(receipt => receipt.logs.filter(log => log.address === address).flatMap(log => {
    const event = contract.interface.parseLog(log);
    return event ? [{ name: event.name, args: event.args, inputs: event.fragment.inputs, receipt }] : [];
  }));
}

/** Compares the events with the contract's own counters, so a missing one cannot go unnoticed. */
async function complete(aegis, rounds: number, receipts) {
  const events = await eventsOf(aegis, receipts);
  const seen = (name: string, agency?: number) =>
    events.filter(event => event.name === name && (agency === undefined || Number(event.args.agency) === agency)).length;
  if (seen('Enrolled') !== Number(await aegis.householdCount()) || seen('Locked') !== Number(await aegis.locked())
    || seen('Swept') !== Number(await aegis.swept())) return false;
  for (let agency = 0; agency < rounds; agency++) {
    const { status, next } = await aegis.roundOf(agency);
    const during = (...statuses: bigint[]) => Number(statuses.includes(status));
    if (seen('Processed', agency) !== Number(next) || seen('Settled', agency) !== during(4n)
      || seen('RoundCancelled', agency) !== during(5n) || seen('RoundStarted', agency) !== during(2n, 3n, 4n)
      || seen('FundingSubmitted', agency) - seen('FundingRejected', agency) !== 1 - during(0n)) return false;
  }
  return true;
}

/** Every receipt of one programme, oldest first. Its record names them. A scan finds any that an interrupted run did not save. */
export async function programmeReceipts(record, aegis, servers) {
  const rounds = (record.programme === 'small' ? small : main).rates.length;
  const hashes = new Set<string>(record.transactions.map(tx => tx.hash));
  let receipts = await readReceipts(servers, hashes);
  if (!await complete(aegis, rounds, receipts)) {
    const address = await aegis.getAddress();
    const last = await aegis.runner.provider.getBlockNumber();
    for (let from = record.block; from <= last; from += RANGE) {
      const filter = { address, fromBlock: from, toBlock: Math.min(last, from + RANGE - 1) };
      // A server can answer with an empty list for blocks it has deleted, so combine what all of them know.
      const lists = await Promise.all(servers.map(server => server.getLogs(filter).catch(() => [])));
      for (const log of lists.flat()) hashes.add(log.transactionHash);
    }
    receipts = await readReceipts(servers, hashes);
    if (!await complete(aegis, rounds, receipts)) {
      throw new OperatorError(`The programme is still running, or the servers did not return every event. ${AGAIN}`);
    }
  }
  return receipts.sort((a, b) => a.blockNumber - b.blockNumber || a.index - b.index);
}
