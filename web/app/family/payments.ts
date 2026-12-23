import { ZeroAddress, type JsonRpcProvider } from 'ethers';
import type { Address, WalletSession } from '../chain';
import { readPayment } from '../shopcode';
import { shopsContract, type Shops } from '../shops';
import { pause } from './cash';

/** One of the family's own payments. A zero amount means that nobody was paid. */
export type Receipt = { number: bigint; amount: bigint; shop: number };
const LAST = 5;
type Found = { number: bigint; paid: Address }[];

/**
 * A public server can be a block behind. Questions asked at the same moment go to one server as one request, so asking for its newest
 * block too tells whether these answers already include `block`.
 */
export async function caughtUp<T>(provider: Pick<JsonRpcProvider, 'send'>, block: number, ask: () => Promise<T>, wait = 2_000): Promise<T> {
  for (let i = 0; i < 10; i++) {
    const [head, answer] = await Promise.all([provider.send('eth_blockNumber', []) as Promise<string>, ask()]);
    if (Number(head) >= block) return answer;
    await pause(wait);
  }
  throw new Error('behind');
}

/** The family's last payments, newest first. Each one names the payment before it. */
export async function findPayments(shops: Shops, provider: JsonRpcProvider, last: bigint): Promise<Found> {
  const contract = shopsContract(shops.contract, provider), found: Found = [];
  for (let number = last; number > 0n && found.length < LAST;) {
    let record = await contract.paymentOf(number);
    // A public server can be a block behind and not know a new payment yet.
    for (let i = 0; i < 5 && record.from === ZeroAddress; i++) { await pause(2_000); record = await contract.paymentOf(number); }
    if (record.from === ZeroAddress) throw new Error('behind');
    found.push({ number, paid: record.paid }); number = record.previous;
  }
  return found;
}

/** Adds the family's receipts to its next decryption request, because each separate request is slow over Nym. */
export function withReceipts(session: WalletSession, shops: Shops, finding: Promise<Found>) {
  let receipts: Receipt[] = [];
  finding.catch(() => {});
  const reveal: WalletSession['reveal'] = async values => {
    const found = await finding;
    const plain = await session.reveal([...values, ...found.map(({ paid }) => ({ encryptedValue: paid, contractAddress: shops.contract as Address }))]);
    receipts = found.map(({ number, paid }) => ({ number, ...readPayment(BigInt(plain[paid] as bigint)) }));
    return plain;
  };
  return { session: { ...session, reveal }, receipts: () => receipts };
}
