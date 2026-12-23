import { computeHmac, getBytes, toUtf8Bytes } from 'ethers';

/** Spaces, dashes, dots and small letters make no difference, so two desks can type one number in two ways. */
export function cleanId(text: string): string {
  const number = text.normalize('NFKC').toUpperCase().replace(/[\s\p{Pd}./]/gu, '');
  if (!/^[\p{L}\p{N}]{4,32}$/u.test(number)) throw new Error('That ID number isn\'t right. Type only its letters and digits.');
  return number;
}

/**
 * What a desk encrypts in place of an ID number. An ID number is short, so anyone could try them all against a plain hash.
 * This hash needs the desks' shared list key, and the result is encrypted as well. The number itself never leaves the desk.
 */
export const tagFor = (listKey: string, idNumber: string): bigint =>
  BigInt(computeHmac('sha256', getBytes(listKey), toUtf8Bytes(`AEGIS list v1 ${cleanId(idNumber)}`)).slice(0, 18));
