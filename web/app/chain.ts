import { AbiCoder, BrowserProvider, Contract, JsonRpcProvider, formatUnits, type Eip1193Provider } from 'ethers';
import type { GenericStorage } from '@zama-fhe/sdk';

export type Wallet = Eip1193Provider & { on?: (s: string, fn: (...args: unknown[]) => void) => void;
  removeListener?: (s: string, fn: (...args: unknown[]) => void) => void };
export type Programme = { label: string; address: string; block: number; exported: string };
export type Address = `0x${string}`;
export type Encrypted = { type: 'euint8' | 'euint64'; value: bigint } | { type: 'ebool'; value: boolean };
const abi = [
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
  'event Enrolled(uint256 household,address wallet)', 'event Processed(uint256 agency,uint256 household)',
  'event RoundStarted(uint256 agency)', 'event RoundCancelled(uint256 agency)', 'event Settled(uint256 agency)', 'event Swept()',
];
const tokenAbi = [
  'function setOperator(address,uint48)', 'function isOperator(address,address) view returns(bool)',
  'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)',
];
export const names = ['Amber Commons', 'Birch Relief', 'Cedar Table'];
export const statusLabels = ['Awaiting offer', 'Awaiting proof', 'Confirmed', 'Processed', 'Settled', 'Cancelled'];
export const gas = { gasLimit: 16_777_216 };
export const zeroRefund = 'No refund released. Either everything was spent or the amount is held for privacy. The auditor can confirm.';
export const wallet = () => (window as unknown as { ethereum?: Wallet }).ethereum;
export const rpcProvider = (url: string) => new JsonRpcProvider(url, undefined, { batchMaxCount: 1 });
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

export type WalletSession = {
  signer: Awaited<ReturnType<BrowserProvider['getSigner']>>;
  encrypt: (values: Encrypted[], address: string) => Promise<{ encryptedValues: readonly string[]; inputProof: string }>;
  reveal: (values: { encryptedValue: Address; contractAddress: Address }[]) => Promise<Record<Address, unknown>>;
  proof: (handle: Address) => Promise<{ ok: boolean; proof: string }>;
};

export async function withWallet<T>(rpc: string, chainId: number, walletAddress: string, work: (session: WalletSession) => Promise<T>): Promise<T> {
  const injected = wallet();
  if (!injected) throw new Error('wallet');
  if (Number(BigInt(await injected.request({ method: 'eth_chainId' }) as string)) !== chainId) throw new Error('network');
  const browser = new BrowserProvider(injected);
  const signer = await browser.getSigner(walletAddress);
  if ((await signer.getAddress()).toLowerCase() !== walletAddress.toLowerCase()) throw new Error('wallet');
  const checkAccount = async () => {
    const accounts = await injected.request({ method: 'eth_accounts' }) as string[];
    const current = await injected.request({ method: 'eth_chainId' }) as string;
    if (accounts[0]?.toLowerCase() !== walletAddress.toLowerCase() || Number(BigInt(current)) !== chainId) throw new Error('wallet');
  };
  if (chainId === 31337) return (await import('./local-cleartext')).withLocalCleartext(rpc, signer, walletAddress, checkAccount, work);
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
    return await work({ signer, encrypt: async (values, address) => {
      await checkAccount();
      const result = await sdk.encrypt({ values, contractAddress: address as Address, userAddress: walletAddress as Address });
      await checkAccount();
      return result;
    }, reveal: async values => {
      await checkAccount();
      const addresses = [...new Set(values.map(value => value.contractAddress))];
      if (!addresses.length) throw new Error('unauthorised');
      await sdk.permits.grantPermit(addresses);
      const result = await sdk.decryption.decryptValues(values, { timeout: 25_000 });
      await checkAccount();
      return result;
    }, proof: async handle => {
      const result = await sdk.decryption.decryptPublicValues([handle]);
      await checkAccount();
      const [ok] = AbiCoder.defaultAbiCoder().decode(['bool'], result.abiEncodedClearValues);
      return { ok, proof: result.decryptionProof };
    } });
  } finally { cache.close(); sdk.terminate(); }
}
