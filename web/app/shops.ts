import { Contract, isAddress, type ContractRunner } from 'ethers';

/** The public facts about the eight made-up shops. scripts/sync-shops.mjs writes them. */
export type Shops = { chainId: number; contract: string; token: string; startBlock: number; shops: { name: string; address: string }[] };
export const shopsAbi = [
  'function payments() view returns(uint64)', 'function lastPaymentOf(address) view returns(uint64)',
  'function paymentOf(uint256) view returns(tuple(address from,uint64 previous,uint32 time,bytes32 paid))',
  'function partOf(uint256,uint256) view returns(bytes32)', 'function totalOf(uint256) view returns(bytes32)',
  'function shopNumber(address) view returns(uint256)', 'event Paid(uint256 indexed payment,address indexed from)',
];
export const shopsContract = (address: string, runner: ContractRunner) => new Contract(address, shopsAbi, runner);

/** Undefined means that no shops are set up on this network yet. */
export async function loadShops(file: string, chainId: number): Promise<Shops | undefined> {
  const response = await fetch(file, { cache: 'no-cache' });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error('shops');
  const saved = await response.json() as Shops;
  if (saved.chainId !== chainId) return undefined;
  if (![saved.contract, saved.token].every(address => isAddress(address)) || !saved.shops?.length) throw new Error('shops');
  return saved;
}
/** Shops are numbered from 1. */
export const shopName = ({ shops }: Shops, number: number) => `${shops[number - 1]?.name ?? 'Unknown shop'} (demo)`;
/** Money has two decimals. A payment leaves a few millionths in the wallet, so a balance is rounded down. */
export const CENT = 10_000n;
export const wholeCents = (amount: bigint) => amount - amount % CENT;
