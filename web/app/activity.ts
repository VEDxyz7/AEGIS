import { Interface, type Provider } from 'ethers';
import { abi, tokenAbi, type Programme } from './chain';
import type { JointData } from './joint';

export type PublicEvent = { name: string; args: Record<string, string>; block: number; hash: string; time?: number };
/** The public, encrypted reference of one payment. Only the family can open the amount. */
export type Payment = { household: string; hash: string; amount: `0x${string}` };
export type SavedActivity = { chainId: number; address: string; token?: string; startBlock: number; throughBlock: number; events: PublicEvent[]; payments?: Payment[] } & Partial<JointData>;
export type LogSource = { getBlockNumber(): Promise<number>;
  getLogs(filter: { address: string; fromBlock: number; toBlock: number }): Promise<readonly { topics: readonly string[]; data: string; blockNumber: number; transactionHash: string }[]> };

const RANGE = 5_000;
/** Read a few recent blocks again, because a public node can report a block before it serves that block's logs. */
const OVERLAP = 20;
const programmeEvents = new Interface(abi);
const tokenEvents = new Interface(tokenAbi);

/** Public activity for one programme: the saved file first, then only the blocks that follow it. */
export class ActivityLog {
  events: PublicEvent[] = [];
  token?: string;
  payments: Payment[] = [];
  /** Only a joint programme's file has this. */
  joint?: JointData;
  private seen = new Set<string>();
  private next: number;
  private programme: Programme;
  private chainId: number;

  constructor(programme: Programme, chainId: number) {
    this.programme = programme;
    this.chainId = chainId;
    this.next = programme.block;
  }

  /** After the final sweep no more programme events can happen. */
  get finished() { return this.events.some(event => event.name === 'Swept'); }

  private add(event: PublicEvent) {
    const key = [event.hash, event.name, event.args.agency, event.args.household].join(':');
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.events.push(event);
  }

  /** Accepts a saved file only when it belongs to exactly this deployment. */
  adopt(saved: SavedActivity | null) {
    if (saved?.chainId !== this.chainId || typeof saved.address !== 'string' || !Array.isArray(saved.events)
      || saved.address.toLowerCase() !== this.programme.address.toLowerCase() || saved.startBlock !== this.programme.block
      || !Number.isSafeInteger(saved.throughBlock) || saved.throughBlock < saved.startBlock) return false;
    for (const event of saved.events) this.add(event);
    this.token = saved.token;
    this.payments = saved.payments ?? [];
    if (saved.enrolment && saved.reports) this.joint = { enrolment: saved.enrolment, reports: saved.reports };
    this.next = saved.throughBlock + 1;
    return true;
  }

  /** One request per 5,000 blocks covers every event type. A finished programme needs none. */
  async update(source: LogSource) {
    if (this.finished) return;
    const head = await source.getBlockNumber();
    for (let from = Math.max(this.programme.block, this.next - OVERLAP); from <= head && this.next <= head; from += RANGE) {
      const to = Math.min(head, from + RANGE - 1);
      for (const log of await source.getLogs({ address: this.programme.address, fromBlock: from, toBlock: to })) {
        const event = programmeEvents.parseLog(log);
        if (event) this.add({ name: event.name, block: log.blockNumber, hash: log.transactionHash,
          args: Object.fromEntries(event.fragment.inputs.map(({ name }, i) => [name, String(event.args[i])])) });
      }
      this.next = to + 1;
    }
  }
}

/** Everything the public page needs that events alone can prove. */
export function summarise(events: PublicEvent[]) {
  const named = (name: string) => events.filter(event => event.name === name);
  const agencies = (name: string) => named(name).map(event => Number(event.args.agency));
  const count = named('Enrolled').length;
  const order = agencies('RoundStarted');
  const processed = agencies('Processed');
  const [settled, cancelled, rejected, submitted] = ['Settled', 'RoundCancelled', 'FundingRejected', 'FundingSubmitted'].map(agencies);
  const times = (list: number[], agency: number) => list.filter(id => id === agency).length;
  return {
    count, order, locked: named('Locked').length > 0, swept: named('Swept').length > 0,
    markers: new Set(named('Processed').map(event => `${event.args.household}:${event.args.agency}`)),
    settlement: events.filter(event => ['Settled', 'RoundCancelled', 'Swept'].includes(event.name)),
    round(agency: number) {
      const next = times(processed, agency);
      const status = settled.includes(agency) ? 4 : cancelled.includes(agency) ? 5
        : order.includes(agency) ? (count > 0 && next === count ? 3 : 2)
        : times(submitted, agency) > times(rejected, agency) ? 1 : 0;
      return { next, status };
    },
  };
}
export type Summary = ReturnType<typeof summarise>;

/** Token transfers from the programme to one wallet, read straight from known transactions. */
export async function transfersTo(provider: Provider, fallback: Provider, asset: string, programme: string, wallet: string, hashes: string[]) {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const found = await Promise.all(hashes.map(async hash => {
    const receipt = await provider.getTransactionReceipt(hash).catch(() => null) ?? await fallback.getTransactionReceipt(hash);
    if (!receipt) throw new Error('receipt');
    return receipt.logs.filter(log => same(log.address, asset)).flatMap(log => {
      const event = tokenEvents.parseLog(log);
      return event?.name === 'ConfidentialTransfer' && same(event.args.from, programme) && same(event.args.to, wallet)
        ? [{ hash, block: receipt.blockNumber, amount: event.args.amount as `0x${string}` }] : [];
    });
  }));
  return found.flat();
}

