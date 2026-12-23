import { Contract, Wallet, ZeroHash, type JsonRpcProvider } from 'ethers';
import { ReadOnlyWallet, money, names, rpcProvider, type Address, type Programme } from './chain';

export type Report = { spent: bigint; people: bigint };
/** The extra public part of a joint programme's file. `null` means that nobody opened the number before the file was saved. */
export type JointData = {
  enrolment: { address: string; desks: number; cards: number; comparisons: number; repeats: number | null };
  reports: ({ agency: number; spent: string; people: string; transaction: string } | null)[];
};

export const jointAbi = ['function registrar() view returns(address)', 'function reportOf(uint256) view returns(tuple(bytes32 spent,bytes32 people))', 'function openReport()'];
/** Zama's public access list. Next.js replaces the constant at build time, so a hosted build holds only the first address. */
export const ACL = process.env.NEXT_PUBLIC_CHAIN_ID !== '31337' ? '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36' : '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D';

type Handles = { spent: Address; people: Address };
export type Opened = { repeats?: Address; reports: (Handles | undefined)[] };
/** Asks the contracts which numbers are open to everyone. An agency can open its report after the file was saved. */
export async function readOpened(programme: Programme, provider: JsonRpcProvider): Promise<Opened> {
  const aegis = new Contract(programme.address, jointAbi, provider), acl = new Contract(ACL, ['function isAllowedForDecryption(bytes32) view returns(bool)'], provider);
  // The programme names its own enrolment contract, so a wrong address in the file cannot matter.
  const enrolment = new Contract(await aegis.registrar(), ['function shownHandle() view returns(bytes32)'], provider);
  const open = async (...handles: Address[]) => !handles.includes(ZeroHash as Address)
    && (await Promise.all(handles.map(handle => acl.isAllowedForDecryption(handle) as Promise<boolean>))).every(Boolean);
  const [repeats, ...reports] = await Promise.all([
    enrolment.shownHandle().then(async (handle: Address) => await open(handle) ? handle : undefined),
    ...names.map(async (_, agency) => { const { spent, people }: Handles = await aegis.reportOf(agency); return await open(spent, people) ? { spent, people } : undefined; }),
  ]);
  return { repeats, reports };
}

/** Zama's public decryption. It needs no wallet, and works only for numbers that a contract has opened to everyone. */
async function askZama(rpc: string, chainId: number, handles: Address[]): Promise<bigint[]> {
  if (!handles.length) return [];
  if (process.env.NEXT_PUBLIC_CHAIN_ID === '31337') return (await import('./local-cleartext')).openLocalPublic(rpc, handles);
  if (chainId !== 97) throw new Error('network');
  const [{ ZamaSDK }, { createConfig }, { bscTestnet }, { web }] = await Promise.all([import('@zama-fhe/sdk'), import('@zama-fhe/sdk/ethers'), import('@zama-fhe/sdk/chains'), import('@zama-fhe/sdk/web')]);
  const provider = rpcProvider(rpc, chainId), silent = { debug() {}, info() {}, warn() {}, error() {} };
  // The library's settings ask for a signer. This one is random, and public decryption never uses it.
  const sdk = new ZamaSDK(createConfig({ signer: new ReadOnlyWallet(Wallet.createRandom().privateKey, provider), telemetry: 'off', logger: silent,
    chains: [{ ...bscTestnet, network: rpc }], relayers: { 97: web() } }));
  try {
    const { clearValues } = await sdk.decryption.decryptPublicValues(handles, { timeout: 90_000 });
    return handles.map(handle => BigInt(clearValues[handle] as bigint));
  } finally { sdk.terminate(); provider.destroy(); }
}

/** What Zama says about one number, next to what the file says. */
export type Answer = 'same' | 'different' | 'newer' | 'closed';
export type Checked = { repeats: { answer: Answer; value?: bigint }; reports: { answer: Answer; value?: Report }[] };
export async function checkWithZama(programme: Programme, saved: JointData, provider: JsonRpcProvider, rpc: string, chainId: number): Promise<Checked> {
  const opened = await readOpened(programme, provider);
  const handles = [...opened.repeats ? [opened.repeats] : [], ...opened.reports.flatMap(report => report ? [report.spent, report.people] : [])];
  const values = await askZama(rpc, chainId, handles), of = (handle: Address) => values[handles.indexOf(handle)];
  const answer = (inFile: boolean, open: boolean, same: () => boolean): Answer => !open ? inFile ? 'different' : 'closed' : !inFile ? 'newer' : same() ? 'same' : 'different';
  const repeats = opened.repeats && of(opened.repeats), old = saved.enrolment.repeats;
  return {
    repeats: { answer: answer(old !== null, repeats !== undefined, () => BigInt(old!) === repeats), value: repeats },
    reports: opened.reports.map((report, agency) => {
      const value = report && { spent: of(report.spent), people: of(report.people) }, before = saved.reports[agency] ?? null;
      return { answer: answer(before !== null, !!value, () => BigInt(before!.spent) === value!.spent && BigInt(before!.people) === value!.people), value };
    }),
  };
}

/** The contract turns both numbers into zero when a small group could show one family. */
export const reportText = ({ spent, people }: Report) => !spent && !people ? 'Held back for privacy' : `Spent ${money(spent)} and helped ${people} people`;
/** The contract shows zero for any number below five. */
export const repeatsText = (count: bigint) => count ? String(count) : 'Fewer than 5';
