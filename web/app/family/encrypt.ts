import { Interface, Wallet, ZeroAddress, type JsonRpcProvider } from 'ethers';
import type { ZamaSDK } from '@zama-fhe/sdk';
import { ReadOnlyWallet, rpcProvider, type Address } from '../chain';
import { ZAMA } from './connection';
import files from './encryption-files.json';

/** Zama's library checks its public key against a contract on Ethereum Sepolia before it encrypts. */
export const SEPOLIA = 'https://ethereum-sepolia-rpc.publicnode.com';
const signers = new Interface(['function getCoprocessorSigners() view returns(address[])', 'function getThreshold() view returns(uint256)']);

let loaded: Promise<Uint8Array[]> | undefined;
let prepared: Promise<ZamaSDK> | undefined;
/** Runs `start` once. After a failure, the next call starts again. */
const once = <T,>(kept: Promise<T> | undefined, start: () => Promise<T>, forget: () => void) => {
  if (kept) return kept;
  const fresh = start();
  fresh.catch(forget);
  return fresh;
};

/** Zama's two public files, from this website. Every visit loads both, so the website's host cannot tell who is about to pay. */
export const loadFiles = () => loaded = once(loaded, () => Promise.all([files.publicKey, files.crs].map(async ({ sha256 }) => {
  const reply = await fetch(`/encryption/${sha256}.bin`);
  if (!reply.ok) throw new Error('encryption files');
  return new Uint8Array(await reply.arrayBuffer());
})), () => { loaded = undefined; });

/** One client for the whole visit. It keeps the checked key, so a payment only has to encrypt and ask Zama to confirm. */
const client = (rpc: string) => prepared = once(prepared, async () => {
  const [[publicKey, crs], { ZamaSDK }, { createConfig }, { bscTestnet, sepolia }, { web }] = await Promise.all([loadFiles(), import('@zama-fhe/sdk'),
    import('@zama-fhe/sdk/ethers'), import('@zama-fhe/sdk/chains'), import('@zama-fhe/sdk/web')]);
  const main = rpcProvider(rpc, 97), other = rpcProvider(SEPOLIA, 11155111);
  // With a plain address the library gives up on a read after 10 seconds, which is too short for Nym.
  const through = (provider: JsonRpcProvider) => ({ request: ({ method, params = [] }: { method: string; params?: unknown }) => provider.send(method, params as unknown[]) }) as never;
  const silent = { debug() {}, info() {}, warn() {}, error() {} };
  // The library checks Zama's answer with these two facts. `combine` keeps them until then.
  for (const name of ['getCoprocessorSigners', 'getThreshold']) void main.call({ to: bscTestnet.inputVerifierContractAddress, data: signers.encodeFunctionData(name) }).catch(() => {});
  return new ZamaSDK(createConfig({
    // The library's settings ask for a signer. This one is random, and encrypting never uses it.
    signer: new ReadOnlyWallet(Wallet.createRandom().privateKey, main), telemetry: 'off', logger: silent, runtime: { singleThread: true },
    chains: [{ ...bscTestnet, network: through(main), keyVerification: { chain: { ...sepolia, network: through(other) } } }],
    // Zama's own encryption worker would go around the gate, so the page does the work itself.
    relayers: { 97: web({ offloadEncrypt: false, batchRpcCalls: true, timeout: 240_000, fheEncryptionKey: {
      publicKeyBytes: { id: files.publicKey.id, bytes: publicKey }, crsBytes: { id: files.crs.id, capacity: files.crs.capacity as never, bytes: crs },
      metadata: { relayerUrl: ZAMA, chainId: 97 },
    } }) },
  }));
}, () => { prepared = undefined; });

/** Everything that does not depend on an amount or a family. Every visit runs this as soon as the connection is ready. A failure is tried again when the family pays. */
export async function warmUp(rpc: string, chainId: number) {
  await loadFiles();
  if (chainId !== 97) return;
  // With an empty list, the library (SDK 3.10.0) loads and checks its key, then stops because there is nothing to encrypt. It sends nothing to Zama.
  await (await client(rpc)).encrypt({ values: [], contractAddress: ZeroAddress as Address, userAddress: ZeroAddress as Address }).catch(() => {});
}

/** Encrypts one number for one contract and one wallet, on this page. */
export async function encryptNumber(rpc: string, chainId: number, value: bigint, token: string, user: string): Promise<{ handle: string; proof: string }> {
  const values = [{ type: 'euint64' as const, value }];
  // The page cannot react for a few seconds while it encrypts, so let it show its message first.
  await new Promise(resolve => setTimeout(resolve, 50));
  if (process.env.NEXT_PUBLIC_CHAIN_ID === '31337') {
    const { withLocalCleartext } = await import('../local-cleartext');
    const signer = new Wallet(Wallet.createRandom().privateKey);
    return withLocalCleartext(rpc, signer, user, async () => {}, async session => {
      const { encryptedValues, inputProof } = await session.encrypt(values, token);
      return { handle: encryptedValues[0], proof: inputProof };
    });
  }
  if (chainId !== 97) throw new Error('network');
  const { encryptedValues, inputProof } = await (await client(rpc)).encrypt({ values, contractAddress: token as Address, userAddress: user as Address });
  return { handle: encryptedValues[0], proof: inputProof };
}
