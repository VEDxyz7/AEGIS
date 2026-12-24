import { Interface, ZeroHash, keccak256, toQuantity, type JsonRpcProvider, type TransactionReceipt, type Wallet } from 'ethers';
import { shopsAbi } from '../shops';

const token = new Interface([
  'function confidentialBalanceOf(address) view returns(bytes32)',
  'function confidentialTransfer(address,bytes32) returns(bytes32)',
  'function confidentialTransferAndCall(address,bytes32,bytes,bytes) returns(bytes32)',
  'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)',
]);
const shops = new Interface(shopsAbi);
/** `to` is the cash agent, or the one contract that all shops share. */
export type Order = { chain: JsonRpcProvider; asset: string; to: string; family: string };
type Prepared = { to: string; data: string; gasLimit: bigint };
/** A fifth more than the estimate. One payment to eight shops takes about 3.1 million gas. */
async function withGas({ chain, asset, family }: Order, data: string): Promise<Prepared> {
  return { to: asset, data, gasLimit: await chain.estimateGas({ from: family, to: asset, data }) * 12n / 10n };
}
export const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** The transfer of the family's whole encrypted balance. It reuses the balance's own reference, so nothing is encrypted here. */
export async function prepareCash(order: Order): Promise<Prepared> {
  const { chain, asset, to, family } = order;
  const read = await chain.call({ to: asset, data: token.encodeFunctionData('confidentialBalanceOf', [family]) });
  const balance = token.decodeFunctionResult('confidentialBalanceOf', read)[0] as string;
  if (balance === ZeroHash) throw new Error('never-paid');
  return withGas(order, token.encodeFunctionData('confidentialTransfer', [to, balance]));
}
/** One payment. The hidden number holds the amount and the shop. The last argument stays empty, because everyone can read it. */
export const preparePayment = (order: Order, { handle, proof }: { handle: string; proof: string }) =>
  withGas(order, token.encodeFunctionData('confidentialTransferAndCall', [order.to, handle, proof, '0x']));

/** Less than any payment to the shops takes, so this alone stops only an empty card. */
export const SMALLEST_PAYMENT_GAS = 2_000_000n;
/** The price of gas, if the wallet holds enough for this much of it. A payment to a shop is too large for the fee sponsor, so the card pays its own fee. */
export async function feeOnCard(chain: JsonRpcProvider, family: string, gas: bigint) {
  const [price, held] = await Promise.all([chain.send('eth_gasPrice', []), chain.getBalance(family)]);
  if (held < gas * BigInt(price)) throw new Error('no-fee-money');
  return BigInt(price);
}
/** Keeps the server's own words, so that a refusal can be understood. */
const refusal = (code: 'not-sponsored' | 'not-accepted', words: string) => Object.assign(new Error(code), { words: words.slice(0, 200) });
/**
 * Signs once and sends once. With a sponsor the fee is zero. Without one the wallet pays its own fee, and the transfer goes straight to the chain's server.
 * The same press can never pay twice, because the nonce is fixed. Look for the result with `receiptOf`.
 */
export async function sendOnce(chain: JsonRpcProvider, preparing: Promise<Prepared>, wallet: Wallet, sponsor: JsonRpcProvider | undefined, chainId: number, onSent: (hash: string) => void) {
  const [{ to, data, gasLimit }, nonce] = await Promise.all([preparing, chain.getTransactionCount(wallet.address, 'latest')]);
  let gasPrice = 0n;
  if (sponsor) {
    const check = await sponsor.send('pm_isSponsorable', [{ from: wallet.address, to, value: '0x0', data, gas: toQuantity(gasLimit) }]);
    if (!(check?.sponsorable ?? check?.Sponsorable)) throw refusal('not-sponsored', 'not on its list');
  } else gasPrice = await feeOnCard(chain, wallet.address, gasLimit);
  const signed = await wallet.signTransaction({ type: 0, chainId, nonce, to, data, value: 0n, gasPrice, gasLimit });
  onSent(keccak256(signed));
  // The answer may never come, so after 20 seconds look for the result instead. The transfer itself is sent only once.
  try { await Promise.race([(sponsor ?? chain).send('eth_sendRawTransaction', [signed]), pause(20_000)]); }
  catch (error) {
    // An answer is a refusal. A lost reply is not: the transfer may have arrived, so wait for this same hash.
    const { error: direct, info } = error as { error?: { message?: string }; info?: { error?: { message?: string } } };
    const answer = direct ?? info?.error;
    if (answer && !/already known/i.test(String(answer.message))) throw refusal(sponsor ? 'not-sponsored' : 'not-accepted', String(answer.message));
  }
}

/** Waits for the result. After a timeout, call this again with the same hash. Never sign a second transfer. */
async function receiptOf(chain: JsonRpcProvider, hash: string, attempts = 40): Promise<TransactionReceipt> {
  let failures = 0;
  for (let i = 0; i < attempts; i++) {
    // One lost answer is normal over Nym. Three in a row end the wait, and the same hash can be checked again.
    const receipt = await chain.getTransactionReceipt(hash).then(found => { failures = 0; return found; },
      () => { if (++failures === 3) throw new Error('pending'); return null; });
    if (receipt) return receipt;
    await pause(3_000);
  }
  throw new Error('pending');
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The block in which the whole balance moved to the cash agent. */
export async function confirmCash({ chain, asset, to }: Order, hash: string) {
  const { status, logs, blockNumber: block } = await receiptOf(chain, hash);
  const moved = logs.filter(log => same(log.address, asset)).map(log => token.parseLog(log)).some(event => event?.name === 'ConfidentialTransfer' && same(event.args.to, to));
  if (status !== 1 || !moved) throw new Error('failed');
  return { block };
}
/** The block and the public number of the payment. Only the family's own receipt says how much moved. */
export async function confirmPayment({ chain, to, family }: Order, hash: string) {
  const { status, logs, blockNumber: block } = await receiptOf(chain, hash);
  const paid = logs.filter(log => same(log.address, to)).map(log => shops.parseLog(log)).find(event => event?.name === 'Paid' && same(event.args.from, family));
  if (status !== 1 || !paid) throw new Error('failed');
  return { block, number: paid.args.payment as bigint };
}
