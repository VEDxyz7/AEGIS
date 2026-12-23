import { Interface, type JsonRpcProvider } from 'ethers';
import type { WalletSession } from '../chain';

/** Nym is slower than a normal connection, so one decryption may take up to four minutes here. */
export const DECRYPT_MS = 240_000;
const checks = new Interface(['function getVersion() view returns(string)', 'function getCurrentKmsContextId() view returns(uint256)',
  'function persistAllowed(bytes32,address) view returns(bool)']);

/**
 * Zama's library (SDK 3.10.0) makes about 18 small checks, mostly one after another, before it decrypts. Asking for them together
 * lets `combine` answer them from memory. A check this list misses is still made, only more slowly.
 */
export async function askAhead(session: WalletSession, chainId: number, wallet: string, provider: JsonRpcProvider): Promise<WalletSession> {
  if (chainId !== 97) return session;
  const { bscTestnet: { aclContractAddress: acl, inputVerifierContractAddress: input, kmsContractAddress: kms } } = await import('@zama-fhe/sdk/chains');
  const ask = (to: string, name: string, args: string[] = []) => { void provider.call({ to, data: checks.encodeFunctionData(name, args) }).catch(() => {}); };
  for (const to of [acl, input, kms]) ask(to, 'getVersion');
  ask(kms, 'getCurrentKmsContextId');
  return { ...session, reveal: values => {
    for (const { encryptedValue, contractAddress } of values) for (const reader of [wallet, contractAddress]) ask(acl, 'persistAllowed', [encryptedValue, reader]);
    return session.reveal(values);
  } };
}
