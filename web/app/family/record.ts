import { ZeroHash, computeAddress, type JsonRpcProvider } from 'ethers';
import { ActivityLog, type SavedActivity } from '../activity';
import { contract, money, token, withDemoFamily, type Address, type Programme } from '../chain';
import { readFamily, type FamilyData } from '../family';
import { shopsContract, type Shops } from '../shops';
import { DECRYPT_MS, askAhead } from './ahead';
import { kindOf, note } from './note';
import { caughtUp, findPayments, withReceipts, type Receipt } from './payments';

export type Place = { programme: Programme; log: ActivityLog };
/** `wallet` and `payments` are missing until Zama has finished them. `shops` is missing when no shop takes this programme's money. */
export type Statement = FamilyData & { closed: boolean; shops?: Shops; payments?: Receipt[] };
type Chain = { rpc: string; chainId: number; provider: JsonRpcProvider; logProvider: JsonRpcProvider };

/** Loads the saved activity files from this site. No outside service is asked. */
export function savedPlaces(programmes: Programme[], chainId: number): Promise<Place[]> {
  return Promise.all(programmes.map(async programme => {
    const saved = await fetch(programme.exported, { cache: 'no-cache' }).then(response => response.ok ? response.json() as Promise<SavedActivity> : null).catch(() => null);
    const log = new ActivityLog(programme, chainId);
    log.adopt(saved);
    return { programme, log };
  }));
}

/** The first programme that enrolled this wallet. An unfinished programme may need its newest events first. */
export async function findPlace(places: Place[], key: string, logProvider: JsonRpcProvider): Promise<Place | undefined> {
  const wallet = computeAddress(key).toLowerCase();
  const find = () => places.find(({ log }) => log.events.some(event => event.name === 'Enrolled' && event.args.wallet.toLowerCase() === wallet));
  const saved = find();
  if (saved) return saved;
  for (const { log } of places) await log.update(logProvider);
  return find();
}

/** A programme that has closed stays closed. */
async function hasClosed(programme: Programme, provider: JsonRpcProvider) {
  const [closesAt, block] = await Promise.all([contract(programme.address, provider).closesAt() as Promise<bigint>, provider.getBlock('latest')]);
  return BigInt(block!.timestamp) >= closesAt;
}

const lastPayment = (shops: Shops, provider: JsonRpcProvider, wallet: string) => shopsContract(shops.contract, provider).lastPaymentOf(wallet) as Promise<bigint>;
const assetOf = async ({ programme, log }: Place, provider: JsonRpcProvider) => (log.token ?? await contract(programme.address, provider).token()) as Address;

/** Opens the record, the wallet balance and the family's last payments together. If that fails, opens the record alone. The key only signs decryption requests here. */
export function openStatement({ rpc, chainId, provider, logProvider }: Chain, place: Place, shops: Shops | undefined, key: string): Promise<Statement> {
  return withDemoFamily({ rpc, chainId, timeout: DECRYPT_MS }, key, async session => {
    const wallet = await session.signer.getAddress();
    const taken = shops && (await assetOf(place, provider)).toLowerCase() === shops.token.toLowerCase();
    const ready = await askAhead(session, chainId, wallet, provider);
    const finding = taken ? lastPayment(shops, provider, wallet).then(last => findPayments(shops, provider, last)) : undefined;
    const both = finding && withReceipts(ready, shops!, finding);
    const [data, closed] = await Promise.all([readFamily({ ...place, provider, logProvider }, wallet, both?.session ?? ready, async error => {
      // If the payments themselves could not be found, Zama was never asked, so that error ends the visit's request as before.
      await finding;
      note({ what: 'record', error: kindOf(error) });
      return ready;
    }), hasClosed(place.programme, provider)]);
    return { ...data, closed, shops: taken ? shops : undefined, payments: data.wallet === undefined ? undefined : both?.receipts() };
  });
}

/** Opens the wallet balance and the last payments again, after money has moved in `block`. */
export function openWallet({ rpc, chainId, provider }: Chain, place: Place, shops: Shops | undefined, key: string, block: number): Promise<Pick<Statement, 'wallet' | 'payments'>> {
  return withDemoFamily({ rpc, chainId, timeout: DECRYPT_MS }, key, async session => {
    const wallet = await session.signer.getAddress();
    const asset = await assetOf(place, provider), ready = await askAhead(session, chainId, wallet, provider);
    const [handle, last] = await caughtUp(provider, block, () => Promise.all([token(asset, provider).confidentialBalanceOf(wallet) as Promise<Address>,
      shops ? lastPayment(shops, provider, wallet) : 0n]));
    const both = shops && withReceipts(ready, shops, findPayments(shops, provider, last));
    const plain = handle === ZeroHash ? {} : await (both?.session ?? ready).reveal([{ encryptedValue: handle, contractAddress: asset }]);
    return { wallet: BigInt(plain[handle] as bigint ?? 0n), payments: both?.receipts() };
  });
}

/** The statement in one or two plain sentences. */
export function explain({ limit, total, earlier, now }: Pick<FamilyData, 'limit' | 'total' | 'earlier' | 'now'>) {
  if (limit === 0n) return 'Your limit is UAH 0, so this programme had no payment for you.';
  const start = `Your limit is ${money(limit)}.`;
  if (total === 0n) return `${start} No payment has been added for you in this programme.`;
  const full = total === limit;
  if (earlier === 0n) return `${start} You received ${money(now)}${full ? ', which is your full limit' : ''}.`;
  return full ? `${start} You had already received ${money(earlier)}, so this payment was ${money(now)}.`
    : `${start} You had already received ${money(earlier)}, and this payment added ${money(now)}.`;
}
