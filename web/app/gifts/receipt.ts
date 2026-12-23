import { Wallet, getAddress, isAddress, randomBytes, scrypt, toUtf8Bytes } from 'ethers';

/**
 * A donor's private receipt. The code is all the donor keeps: 16 letters and digits, 80 random bits.
 * It turns into a key that can decrypt one gift amount on BNB Chain. It holds no money and moves none.
 */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, so it can be written by hand
const SALT = toUtf8Bytes('AEGIS private gift receipt v1');
const MEMO = /^AEGIS-GIFT-1 (0x[0-9a-fA-F]{40})$/;

export const newCode = () => [...randomBytes(16)].map(byte => LETTERS[byte & 31]).join('').replace(/.{4}(?=.)/g, '$&-');

/** Accepts lower case, spaces, missing dashes, and O, I or L written for 0 and 1. */
export function cleanCode(text: string): string {
  const code = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (code.length !== 16 || [...code].some(letter => !LETTERS.includes(letter))) throw new Error('That receipt code isn\'t right. It has 16 letters and digits.');
  return code;
}

/** Slow on purpose, so nobody can try codes against the public list of receipts. */
export async function receiptWallet(text: string): Promise<Wallet> {
  return new Wallet(await scrypt(toUtf8Bytes(cleanCode(text)), SALT, 131_072, 8, 1, 32));
}

export const memoFor = (receipt: string) => `AEGIS-GIFT-1 ${getAddress(receipt)}`;

/** The receipt address in a gift's memo, or undefined for any other memo. A wrong checksum counts as no receipt. */
export function receiptIn(memo: unknown): string | undefined {
  const address = typeof memo === 'string' ? MEMO.exec(memo.replace(/\0+$/, ''))?.[1] : undefined;
  return address && isAddress(address) && address !== '0x0000000000000000000000000000000000000000' ? getAddress(address) : undefined;
}
