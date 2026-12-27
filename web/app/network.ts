import type { Wallet } from './chain';

const codeOf = (error: unknown) => {
  const e = error as { code?: unknown; data?: { originalError?: { code?: unknown } } };
  return e?.data?.originalError?.code ?? e?.code;
};
/** Asks the wallet to move to this programme's network. If the wallet does not know the network, it asks to add it first. It never sends a transaction. */
export async function switchNetwork(source: Wallet, chainId: number, rpc: string) {
  const wanted = `0x${chainId.toString(16)}`;
  const move = () => source.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: wanted }] });
  try { await move(); return; }
  catch (error) { if (codeOf(error) !== 4902) throw error; }
  const live = chainId === 97;
  await source.request({ method: 'wallet_addEthereumChain', params: [{ chainId: wanted, chainName: live ? 'BNB Smart Chain Testnet' : 'Local rehearsal', rpcUrls: [rpc],
    nativeCurrency: live ? { name: 'Test BNB', symbol: 'tBNB', decimals: 18 } : { name: 'Test ETH', symbol: 'ETH', decimals: 18 },
    ...(live && { blockExplorerUrls: ['https://testnet.bscscan.com'] }) }] });
  // Some wallets only add the network, so ask for the switch once more if it did not happen.
  if (BigInt(await source.request({ method: 'eth_chainId' }) as string) !== BigInt(chainId)) await move();
}
