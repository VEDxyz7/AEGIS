import { AbiCoder, BrowserProvider, Contract, JsonRpcProvider, Wallet as KeyWallet, formatUnits,
  type Eip1193Provider, type JsonRpcSigner, type TypedDataDomain, type TypedDataField } from 'ethers';
import type { GenericStorage } from '@zama-fhe/sdk';

export type Wallet = Eip1193Provider & { on?: (s: string, fn: (...args: unknown[]) => void) => void;
  removeListener?: (s: string, fn: (...args: unknown[]) => void) => void };
/** In a joint programme several desks enrol, so one row is a card. One person can hold two. */
export type Programme = { label: string; address: string; block: number; exported: string; joint?: boolean };
export type Address = `0x${string}`;
export type Encrypted = { type: 'euint8' | 'euint64'; value: bigint } | { type: 'ebool'; value: boolean };
export const abi = [
  'function householdCount() view returns(uint256)', 'function households(uint256) view returns(address)',
  'function enrolled(address) view returns(bool)', 'function agencyId(address) view returns(uint256)',
  'function agencies(uint256) view returns(address)', 'function registrar() view returns(address)',
  'function auditor() view returns(address)', 'function treasury() view returns(address)',
  'function cap() view returns(uint64)', 'function sweepDelay() view returns(uint64)', 'function cancelDelay() view returns(uint64)',
  'function closesAt() view returns(uint64)', 'function locked() view returns(bool)', 'function swept() view returns(bool)',
  'function processingRound() view returns(bool ready,uint256 agency)', 'function token() view returns(address)',
  'function roundOf(uint256) view returns(tuple(uint8 status,uint32 next,bytes32 rate,bytes32 covered,bytes32 left,bytes32 full,bytes32 reduced,bytes32 funded))',
  'function householdSizeOf(uint256) view returns(bytes32)', 'function limitOf(uint256) view returns(bytes32)',
  'function receivedOf(uint256) view returns(bytes32)',
  'function enrol(address,bytes32,bytes32[],bytes)', 'function lock()', 'function fund(bytes32,bytes)',
  'function confirmFunding(uint256,bool,bytes)', 'function cancelUnconfirmed(uint256)',
  'event Enrolled(uint256 household,address wallet)', 'event Locked(uint256 households)',
  'event FundingSubmitted(uint256 agency)', 'event FundingRejected(uint256 agency)', 'event Processed(uint256 agency,uint256 household)',
  'event RoundStarted(uint256 agency)', 'event RoundCancelled(uint256 agency)', 'event Settled(uint256 agency)', 'event Swept()',
];
export const tokenAbi = [
  'function setOperator(address,uint48)', 'function isOperator(address,address) view returns(bool)',
  'function confidentialBalanceOf(address) view returns(bytes32)',
  'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)',
];
export const names = ['Amber Commons', 'Birch Relief', 'Cedar Table'];
export const statusLabels = ['Awaiting offer', 'Awaiting proof', 'Confirmed', 'Processed', 'Settled', 'Cancelled'];
export const gas = { gasLimit: 16_777_216 };
export const zeroRefund = 'No refund released. Either everything was spent or the amount is held for privacy. The auditor can confirm.';
export const wallet = () => (window as unknown as { ethereum?: Wallet }).ethereum;
export const rpcProvider = (url: string, chainId: number) => new JsonRpcProvider(url, chainId, { batchMaxCount: 1, staticNetwork: true });
export const contract = (address: string, runner: ConstructorParameters<typeof Contract>[2]) => new Contract(address, abi, runner);
export const token = (address: string, runner: ConstructorParameters<typeof Contract>[2]) => new Contract(address, tokenAbi, runner);
export const money = (amount: bigint) => {
  const [whole, fraction] = formatUnits(amount, 6).split('.');
  const decimal = fraction.replace(/0+$/, '');
  return `UAH ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${decimal ? `.${decimal}` : ''}`;
};

export function memoryStorage() {
  const entries = new Map<string, unknown>();
  let active = true;
  const storage: GenericStorage = {
    async get<T>(key: string) { return (entries.get(key) ?? null) as T | null; },
    async set(key, value) { if (active) entries.set(key, value); },
    async delete(key) { entries.delete(key); },
  };
  return { storage, close: () => { active = false; entries.clear(); } };
}

type Signer = JsonRpcSigner | KeyWallet;
export type Step = 'wallet' | 'encrypting' | 'opening' | 'confirming';
/** `timeout` limits one decryption. The family page allows more, because Nym is slower. */
type Connection = { rpc: string; chainId: number; progress?: (step: Step) => void; timeout?: number };
type Work<T> = (session: WalletSession) => Promise<T>;
export type WalletSession = {
  signer: Signer;
  /** Sends one transaction and waits for its confirmation. */
  send: (transaction: () => Promise<{ wait(): Promise<unknown> }>) => Promise<void>;
  encrypt: (values: Encrypted[], address: string) => Promise<{ encryptedValues: readonly string[]; inputProof: string }>;
  reveal: (values: { encryptedValue: Address; contractAddress: Address }[]) => Promise<Record<Address, unknown>>;
  proof: (handle: Address) => Promise<{ ok: boolean; proof: string }>;
};

export async function withWallet<T>(connection: Connection, walletAddress: string, work: Work<T>): Promise<T> {
  const { chainId } = connection;
  const injected = wallet();
  if (!injected) throw new Error('wallet');
  if (Number(BigInt(await injected.request({ method: 'eth_chainId' }) as string)) !== chainId) throw new Error('network');
  const signer = await new BrowserProvider(injected).getSigner(walletAddress);
  if ((await signer.getAddress()).toLowerCase() !== walletAddress.toLowerCase()) throw new Error('wallet');
  return openSession(connection, signer, walletAddress, async () => {
    const accounts = await injected.request({ method: 'eth_accounts' }) as string[];
    const current = await injected.request({ method: 'eth_chainId' }) as string;
    if (accounts[0]?.toLowerCase() !== walletAddress.toLowerCase() || Number(BigInt(current)) !== chainId) throw new Error('wallet');
  }, work);
}

/** The public demo key can approve reading its own family's record and nothing else. */
export class ReadOnlyWallet extends KeyWallet {
  private refuse(): never { throw new Error('The demo key only approves decryption requests'); }
  override async sendTransaction(): Promise<never> { return this.refuse(); }
  override async signTransaction(): Promise<never> { return this.refuse(); }
  override async signMessage(): Promise<never> { return this.refuse(); }
  override signMessageSync(): never { return this.refuse(); }
  override async authorize(): Promise<never> { return this.refuse(); }
  override authorizeSync(): never { return this.refuse(); }
  override async signTypedData(domain: TypedDataDomain, types: Record<string, TypedDataField[]>, value: Record<string, unknown>) {
    if (!('UserDecryptRequestVerification' in types)) return this.refuse();
    return super.signTypedData(domain, types, value);
  }
}

export async function withDemoFamily<T>(connection: Connection, key: string, work: Work<T>): Promise<T> {
  const provider = rpcProvider(connection.rpc, connection.chainId);
  try {
    const signer = new ReadOnlyWallet(key, provider);
    return await openSession(connection, signer, signer.address, async () => {}, work);
  } finally { provider.destroy(); }
}

async function openSession<T>({ rpc, chainId, progress = () => {}, timeout = 90_000 }: Connection, signer: Signer, walletAddress: string,
  checkAccount: () => Promise<void>, work: Work<T>): Promise<T> {
  const send: WalletSession['send'] = async transaction => {
    progress('wallet');
    const sent = await transaction();
    progress('confirming');
    await sent.wait();
  };
  const tracked = (session: Omit<WalletSession, 'send'>): WalletSession => ({ ...session, send,
    encrypt: (values, address) => { progress('encrypting'); return session.encrypt(values, address); },
    reveal: values => { progress('opening'); return session.reveal(values); },
    proof: handle => { progress('opening'); return session.proof(handle); } });
  // Next.js replaces this constant at build time, so a hosted BSC build leaves the local test client out.
  if (process.env.NEXT_PUBLIC_CHAIN_ID === '31337') {
    if (chainId !== 31337) throw new Error('network');
    return (await import('./local-cleartext')).withLocalCleartext(rpc, signer, walletAddress, checkAccount, session => work(tracked(session)));
  }
  if (chainId !== 97) throw new Error('network');
  const { ZamaSDK } = await import('@zama-fhe/sdk');
  const { createConfig } = await import('@zama-fhe/sdk/ethers');
  const { bscTestnet } = await import('@zama-fhe/sdk/chains');
  const { web } = await import('@zama-fhe/sdk/web');
  const cache = memoryStorage();
  const silent = { debug() {}, info() {}, warn() {}, error() {} };
  const config = createConfig({ signer, storage: cache.storage, permitStorage: cache.storage, permitTTL: 1,
    telemetry: 'off', logger: silent, chains: [{ ...bscTestnet, network: rpc }], relayers: { 97: web() } });
  const sdk = new ZamaSDK(config);
  try {
    return await work(tracked({ signer, encrypt: async (values, address) => {
      await checkAccount();
      const result = await sdk.encrypt({ values, contractAddress: address as Address, userAddress: walletAddress as Address });
      await checkAccount();
      return result;
    }, reveal: async values => {
      await checkAccount();
      const addresses = [...new Set(values.map(value => value.contractAddress))];
      if (!addresses.length) throw new Error('unauthorised');
      await sdk.permits.grantPermit(addresses);
      const result = await sdk.decryption.decryptValues(values, { timeout });
      await checkAccount();
      return result;
    }, proof: async handle => {
      const result = await sdk.decryption.decryptPublicValues([handle]);
      await checkAccount();
      const [ok] = AbiCoder.defaultAbiCoder().decode(['bool'], result.abiEncodedClearValues);
      return { ok, proof: result.decryptionProof };
    } }));
  } finally { cache.close(); sdk.terminate(); }
}
