import { Interface, ZeroHash, keccak256, toQuantity, type JsonRpcProvider, type Wallet } from 'ethers';

const token = new Interface([
  'function confidentialBalanceOf(address) view returns(bytes32)',
  'function confidentialTransfer(address,bytes32) returns(bytes32)',
  'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)',
]);
export type Order = { chain: JsonRpcProvider; asset: string; agent: string; family: string };
export type Collected = { hash: string; amount: string };
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** The transfer of the family's whole encrypted balance. It reuses the balance's own reference, so nothing is encrypted here. */
export async function prepare({ chain, asset, agent, family }: Order) {
  const read = await chain.call({ to: asset, data: token.encodeFunctionData('confidentialBalanceOf', [family]) });
  const balance = token.decodeFunctionResult('confidentialBalanceOf', read)[0] as string;
  if (balance === ZeroHash) throw new Error('never-paid');
  const data = token.encodeFunctionData('confidentialTransfer', [agent, balance]);
  const estimate = await chain.estimateGas({ from: family, to: asset, data });
  return { to: asset, data, gasLimit: estimate * 12n / 10n };
}

/** Signs with a zero fee and sends through the fee sponsor. The same press can never pay twice, because the nonce is fixed. */
export async function collect(order: Omit<Order, 'family'>, wallet: Wallet, sponsor: JsonRpcProvider, chainId: number, onSent?: (hash: string) => void): Promise<Collected> {
  const [{ to, data, gasLimit }, nonce] = await Promise.all([prepare({ ...order, family: wallet.address }), order.chain.getTransactionCount(wallet.address, 'latest')]);
  const check = await sponsor.send('pm_isSponsorable', [{ from: wallet.address, to, value: '0x0', data, gas: toQuantity(gasLimit) }]);
  if (!(check?.sponsorable ?? check?.Sponsorable)) throw new Error('not-sponsored');
  const signed = await wallet.signTransaction({ type: 0, chainId, nonce, to, data, value: 0n, gasPrice: 0n, gasLimit });
  const hash = keccak256(signed);
  onSent?.(hash);
  // The answer may never come, so after 20 seconds look for the result instead. The transfer itself is sent only once.
  try { await Promise.race([sponsor.send('eth_sendRawTransaction', [signed]), pause(20_000)]); }
  catch (error) {
    // An answer from the sponsor is a refusal. A lost reply is not: the transfer may have arrived, so wait for this same hash.
    const { error: direct, info } = error as { error?: { message?: string }; info?: { error?: { message?: string } } };
    const answer = direct ?? info?.error;
    if (answer && !/already known/i.test(String(answer.message))) throw new Error('not-sponsored');
  }
  return confirm(order, hash);
}

/** Waits for the result. After a timeout, call this again with the same hash. Never sign a second transfer. */
export async function confirm({ chain, asset, agent }: Omit<Order, 'family'>, hash: string, attempts = 40): Promise<Collected> {
  let failures = 0;
  for (let i = 0; i < attempts; i++) {
    // One lost answer is normal over Nym. Three in a row end the wait, and the same hash can be checked again.
    const receipt = await chain.getTransactionReceipt(hash).then(found => { failures = 0; return found; },
      () => { if (++failures === 3) throw new Error('pending'); return null; });
    if (receipt) {
      const moved = receipt.logs.filter(log => log.address.toLowerCase() === asset.toLowerCase()).map(log => token.parseLog(log))
        .find(event => event?.name === 'ConfidentialTransfer' && event.args.to.toLowerCase() === agent.toLowerCase());
      if (receipt.status !== 1 || !moved) throw new Error('failed');
      return { hash, amount: moved.args.amount };
    }
    await pause(3_000);
  }
  throw new Error('pending');
}
