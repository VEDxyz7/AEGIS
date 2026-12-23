import { ZeroHash, type JsonRpcProvider } from 'ethers';
import { withDemoFamily, type Address } from '../chain';
import { DECRYPT_MS, askAhead } from '../family/ahead';
import { giftsContract } from './round';

/** `zatoshi` is missing when the gift has not been counted. */
export type Gift = { zatoshi?: bigint; answer: bigint };

/** Opens one gift with the receipt's own key, which can only sign decryption requests here. Every request goes through the page's gate. */
export function openGift({ rpc, chainId, provider }: { rpc: string; chainId: number; provider: JsonRpcProvider }, gifts: string, key: string): Promise<Gift> {
  return withDemoFamily({ rpc, chainId, timeout: DECRYPT_MS }, key, async session => {
    const receipt = await session.signer.getAddress(), contract = giftsContract(gifts, provider);
    const [ready, handle, answer] = await Promise.all([askAhead(session, chainId, receipt, provider),
      contract.giftOf(receipt) as Promise<Address>, contract.answer() as Promise<bigint>]);
    if (handle === ZeroHash) return { answer };
    return { answer, zatoshi: BigInt((await ready.reveal([{ encryptedValue: handle, contractAddress: gifts as Address }]))[handle] as bigint) };
  });
}
