import { ZeroHash, computeAddress, type JsonRpcProvider } from 'ethers';
import { ActivityLog, type SavedActivity } from '../activity';
import { contract, money, token, withDemoFamily, type Address, type Programme } from '../chain';
import { readFamily, type FamilyData } from '../family';
import { askAhead } from './ahead';

/** Nym is slower than a normal connection, so one decryption may take up to four minutes here. */
const DECRYPT_MS = 240_000;
export type Place = { programme: Programme; log: ActivityLog };
export type Statement = Omit<FamilyData, 'wallet'> & { wallet?: bigint; closed: boolean };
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

/** Opens the record and the wallet balance in one session. The key only signs decryption requests here. */
export function openStatement({ rpc, chainId, provider, logProvider }: Chain, place: Place, key: string): Promise<Statement> {
  return withDemoFamily({ rpc, chainId, timeout: DECRYPT_MS }, key, async session => {
    const wallet = await session.signer.getAddress();
    const [data, closed] = await Promise.all([askAhead(session, chainId, wallet, provider).then(ready => readFamily({ ...place, provider, logProvider }, wallet, ready)),
      hasClosed(place.programme, provider)]);
    return { ...data, closed };
  });
}

/** Opens only the wallet balance, after money has moved. */
export function openBalance({ rpc, chainId, provider }: Chain, { programme }: Place, key: string): Promise<bigint> {
  return withDemoFamily({ rpc, chainId, timeout: DECRYPT_MS }, key, async session => {
    const wallet = await session.signer.getAddress();
    const asset = await contract(programme.address, provider).token() as Address;
    const [ready, handle] = await Promise.all([askAhead(session, chainId, wallet, provider), token(asset, provider).confidentialBalanceOf(wallet) as Promise<Address>]);
    if (handle === ZeroHash) return 0n;
    return BigInt((await ready.reveal([{ encryptedValue: handle, contractAddress: asset }]))[handle] as bigint);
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
