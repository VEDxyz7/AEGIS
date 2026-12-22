import type { Provider } from 'ethers';
import { transfersTo, type ActivityLog } from './activity';
import { contract, type Address, type Programme, type WalletSession } from './chain';

export type FamilyData = { size: bigint; limit: bigint; total: bigint; earlier: bigint; now: bigint;
  receipts: { agency: number; value: bigint; time?: number }[] };
type Source = { programme: Programme; log: ActivityLog; provider: Provider; logProvider: Provider };

/** The public transactions that visited one enrolled wallet, one per funded round. */
async function visits({ programme, log, provider, logProvider }: Source, wallet: string) {
  const enrolled = log.events.find(event => event.name === 'Enrolled' && event.args.wallet.toLowerCase() === wallet.toLowerCase());
  if (!enrolled) throw new Error('unauthorised');
  const household = enrolled.args.household;
  const steps = log.events.filter(event => event.name === 'Processed' && event.args.household === household);
  const asset = await contract(programme.address, provider).token() as Address;
  const transfers = await transfersTo(provider, logProvider, asset, programme.address, wallet, steps.map(step => step.hash));
  return { household: BigInt(household), asset, payments: transfers.map(transfer => {
    const step = steps.find(item => item.hash === transfer.hash)!;
    return { handle: transfer.amount, agency: Number(step.args.agency), block: step.block, time: step.time };
  }) };
}

/** Opens one family's own record. The caller's wallet must be that family. */
export async function readFamily(source: Source, wallet: string, session: WalletSession): Promise<FamilyData> {
  await source.log.update(source.logProvider);
  const { household, asset, payments } = await visits(source, wallet);
  const aegis = contract(source.programme.address, source.provider);
  const own = source.programme.address as Address;
  const [size, limit, total]: Address[] = await Promise.all([aegis.householdSizeOf(household), aegis.limitOf(household), aegis.receivedOf(household)]);
  const plain = await session.reveal([...[size, limit, total].map(encryptedValue => ({ encryptedValue, contractAddress: own })),
    ...payments.map(payment => ({ encryptedValue: payment.handle, contractAddress: asset }))]);
  const open = (handle: Address) => BigInt(plain[handle] as bigint);
  const receipts = await Promise.all(payments.map(async ({ handle, agency, block, time }) => ({ agency, value: open(handle),
    time: time ?? (await source.provider.getBlock(block).catch(() => null))?.timestamp })));
  const now = receipts.findLast(receipt => receipt.value > 0n)?.value ?? 0n;
  return { size: open(size), limit: open(limit), total: open(total), earlier: open(total) - now, now, receipts };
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

/** Only the access rules count as a refusal. A slow or broken connection proves nothing. */
export function isRefusal(error: unknown) {
  for (let e = error as { code?: unknown; message?: unknown; cause?: unknown } | undefined, depth = 0; e && depth < 5; depth++) {
    if (e.code === 'NOT_ENTITLED' || /not (?:authorized|allowed|entitled)/i.test(String(e.message))) return true;
    e = e.cause as typeof e;
  }
  return false;
}
