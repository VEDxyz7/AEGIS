import { Contract, formatUnits, isAddress, type JsonRpcProvider } from 'ethers';

export type GiftRound = { chainId: number; programme: string; gifts: string; startBlock: number };
const abi = ['function count() view returns(uint256)', 'function closed() view returns(bool)', 'function rate() view returns(uint64)',
  'function totalConfirmed() view returns(bool)', 'function openedTotal() view returns(uint64)', 'function answer() view returns(uint8)',
  'function giftOf(address) view returns(bytes32)'];
export const giftsContract = (address: string, provider: JsonRpcProvider) => new Contract(address, abi, provider);

/** The round's public addresses, from this site's own file. Undefined means there is no round on this network yet. */
export async function loadRound(file: string, chainId: number): Promise<GiftRound | undefined> {
  const response = await fetch(file, { cache: 'no-cache' });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error('round');
  const saved = await response.json() as GiftRound;
  if (saved.chainId !== chainId) return undefined;
  if (!isAddress(saved.gifts)) throw new Error('round');
  return saved;
}

const trim = (amount: string) => amount.replace(/\.0$/, '');
export const taz = (zatoshi: bigint) => `${trim(formatUnits(zatoshi, 8))} TAZ`;
/** `rate` is token base units for one zatoshi. A token has 6 decimals and TAZ has 8. */
export const rateText = (rate: bigint) => `1 TAZ = ${trim(formatUnits(rate * 100_000_000n, 6)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} test tokens`;
/** The contract's answer: 0 none, 1 waiting, 2 yes, 3 no. */
export const answerText = (answer: bigint) =>
  `Families were paid at least the value of these gifts: ${['Not answered yet', 'Waiting for the signed answer', 'Yes', 'No'][Number(answer)]}.`;
