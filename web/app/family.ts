import { ZeroHash, type Provider } from 'ethers';
import { transfersTo, type ActivityLog } from './activity';
import { contract, token, type Address, type Programme, type WalletSession } from './chain';

export type FamilyData = { size: bigint; limit: bigint; total: bigint; earlier: bigint; now: bigint;
  /** Missing when Zama had not finished it. */
  wallet?: bigint;
  receipts: { agency: number; value: bigint; time?: number }[] };
type Source = { programme: Programme; log: ActivityLog; provider: Provider; logProvider: Provider };

/** The public payments that visited one enrolled wallet, one per funded round. */
async function visits({ programme, log, provider, logProvider }: Source, wallet: string) {
  const enrolled = log.events.find(event => event.name === 'Enrolled' && event.args.wallet.toLowerCase() === wallet.toLowerCase());
  if (!enrolled) throw new Error('unauthorised');
  const household = enrolled.args.household;
  const steps = log.events.filter(event => event.name === 'Processed' && event.args.household === household);
  const asset = (log.token ?? await contract(programme.address, provider).token()) as Address;
  // The saved file already holds the reference of each payment. Only newer payments need a transaction receipt.
  const amounts = new Map(log.payments.filter(payment => payment.household === household).map(({ hash, amount }) => [hash, amount]));
  const newer = steps.map(step => step.hash).filter(hash => !amounts.has(hash));
  for (const { hash, amount } of await transfersTo(provider, logProvider, asset, programme.address, wallet, newer)) amounts.set(hash, amount);
  return { household: BigInt(household), asset, payments: steps.filter(step => amounts.has(step.hash)).map(step =>
    ({ handle: amounts.get(step.hash)!, agency: Number(step.args.agency), block: step.block, time: step.time })) };
}

/**
 * Opens one family's own record and wallet balance together, because each separate decryption is slow over Nym. The caller's wallet must be that family.
 * Zama refuses the whole request while it still works on one value, and the balance is the newest. If the request fails and `withoutNewest` is
 * given, that session opens the record alone, and `wallet` stays undefined.
 */
export async function readFamily(source: Source, wallet: string, session: WalletSession,
  withoutNewest?: (error: unknown) => Promise<WalletSession>): Promise<FamilyData> {
  await source.log.update(source.logProvider);
  const { household, asset, payments } = await visits(source, wallet);
  const aegis = contract(source.programme.address, source.provider);
  const own = source.programme.address as Address;
  const [size, limit, total, balance]: Address[] = await Promise.all([aegis.householdSizeOf(household), aegis.limitOf(household), aegis.receivedOf(household),
    token(asset, source.provider).confidentialBalanceOf(wallet)]);
  const record = [...[size, limit, total].map(encryptedValue => ({ encryptedValue, contractAddress: own })),
    ...payments.map(payment => payment.handle).filter(handle => handle !== ZeroHash).map(encryptedValue => ({ encryptedValue, contractAddress: asset }))];
  const newest = balance === ZeroHash ? [] : [{ encryptedValue: balance, contractAddress: asset }];
  let late = false;
  const plain = await session.reveal([...record, ...newest]).catch(async error => {
    // A refusal is about access, not about time. A wallet that never held money has nothing to leave out.
    if (!withoutNewest || !newest.length || isRefusal(error)) throw error;
    late = true;
    return (await withoutNewest(error)).reveal(record);
  });
  const open = (handle: Address) => handle === ZeroHash ? 0n : BigInt(plain[handle] as bigint);
  const receipts = await Promise.all(payments.map(async ({ handle, agency, block, time }) => ({ agency, value: open(handle),
    time: time ?? (await source.provider.getBlock(block).catch(() => null))?.timestamp })));
  // The contract holds the total, so a saved file with a wrong or missing payment cannot go unnoticed.
  if (source.log.finished && receipts.reduce((sum, { value }) => sum + value, 0n) !== open(total)) throw new Error('receipt');
  const now = receipts.findLast(receipt => receipt.value > 0n)?.value ?? 0n;
  return { size: open(size), limit: open(limit), total: open(total), earlier: open(total) - now, now, wallet: late ? undefined : open(balance), receipts };
}

export type Attempt = 'refused' | 'opened' | 'unfinished';

/** Really asks to open another family's payment. The amount is never returned, even if the request were allowed. */
export async function tryAnotherFamily(source: Source, wallet: string, session: WalletSession): Promise<Attempt> {
  const other = source.log.events.find(event => event.name === 'Enrolled' && event.args.wallet.toLowerCase() !== wallet.toLowerCase());
  if (!other) throw new Error('unauthorised');
  const { asset, payments } = await visits(source, other.args.wallet);
  if (!payments.length) throw new Error('receipt');
  try {
    await session.reveal([{ encryptedValue: payments[0].handle, contractAddress: asset }]);
    return 'opened';
  } catch (error) { return isRefusal(error) ? 'refused' : 'unfinished'; }
}

type Problem = { code?: unknown; name?: unknown; message?: unknown; cause?: unknown };
/** Looks through an error and the errors that caused it. */
function anyCause(error: unknown, test: (problem: Problem) => boolean) {
  for (let e = error as Problem | undefined, depth = 0; e && depth < 5; depth++) {
    if (test(e)) return true;
    e = e.cause as typeof e;
  }
  return false;
}
/** Only the access rules count as a refusal. A slow or broken connection proves nothing. */
export const isRefusal = (error: unknown) => anyCause(error, ({ code, message }) => code === 'NOT_ENTITLED' || /not (?:authorized|allowed|entitled)/i.test(String(message)));
/** Zama has not finished a value yet: its server says so, or it accepted the request and gave no result in time. */
export const isNotReady = (error: unknown) => anyCause(error, ({ name, message }) => name === 'RelayerTimeoutError' || /not_ready_for_decryption|readiness_check_timed_out|response_timed_out/.test(String(message)));
