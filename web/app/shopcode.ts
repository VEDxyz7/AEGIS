/**
 * One hidden number carries a payment's amount and its shop.
 * The test token has 6 decimals and money has 2, so an amount is always a multiple of 10,000 = 16 × 625.
 * Its lowest four bits are free, and they carry the shop number. The number sent is a few millionths below the
 * amount, never above it, so a family can spend everything it has. The contract sends the shop number back as change.
 * So every payment leaves 16 millionths in the wallet, whichever shop it was.
 */
export const MAX_SHOP = 10;
/** The made-up shops of the demo, in the order of their numbers, from 1. */
export const demoShops = ['Green Grocer', 'Corner Bakery', 'City Pharmacy', 'Warm Clothes', 'Fuel and Stoves', 'Baby Supplies', 'School Supplies', 'Phone and Post'];
const CENT = 10_000n;

export function hiddenPayment(amount: bigint, shop: number): bigint {
  if (amount <= 0n || amount % CENT !== 0n || amount >= 1n << 64n) throw new Error('An amount has at most two decimals and is more than zero');
  if (!Number.isInteger(shop) || shop < 1 || shop > MAX_SHOP) throw new Error('Unknown shop');
  return amount - 16n + BigInt(shop);
}
/**
 * The opposite. Zero means that nobody was paid, for example because the wallet did not hold enough.
 * `shop` is zero for a shop's own part, because the contract takes the shop number out and sends it back to the family.
 */
export function readPayment(value: bigint): { amount: bigint; shop: number } {
  if (value === 0n) return { amount: 0n, shop: 0 };
  const shop = value % 16n;
  return { amount: value - shop + 16n, shop: Number(shop) };
}
