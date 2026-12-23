import { getBytes, hexlify, scrypt, toUtf8Bytes } from 'ethers';

/** What a card link holds after `#card=`: a 16-byte salt, a 12-byte nonce, and the family's key encrypted with AES-GCM (32 bytes and a 16-byte tag). */
const pattern = /^#card=([0-9a-f]{152})$/i;
export type Card = { sealed: string } | 'refused';

/** Takes the card out of the link and clears the address bar at once. A link that holds a plain key, or anything else, is refused. */
export function takeCard(): Card | undefined {
  if (!location.hash.startsWith('#card=')) return;
  const found = pattern.exec(location.hash);
  history.replaceState(null, '', location.pathname);
  return found ? { sealed: `0x${found[1]}` } : 'refused';
}

/**
 * In a production build, Next.js writes the link it started with back into the address bar when it takes over the page.
 * Calling this after that clears the bar again and makes Next.js forget the card too. `nym-report.mjs --probe` checks it.
 */
export const clearLink = () => history.replaceState(null, '', location.pathname);

/** Marks the page's own second try. It lives in this tab's history entry, which survives a reload, and holds nothing about the family. */
const mark = 'aegisSecondTry';
/** True once, right after `loadAgain` reloaded the page by itself. Call it before `takeCard`, which clears the mark. */
export function takeSecondTry() {
  if (!history.state?.[mark]) return false;
  history.replaceState(null, '', location.href);
  return true;
}
/** Loads the page again, because only a page load can start a new connection. The encrypted card goes back into the link. The PIN and key do not. */
export function loadAgain(card: Card | undefined, byItself: boolean) {
  const hash = card && card !== 'refused' ? `#card=${card.sealed.slice(2)}` : '';
  history.replaceState(byItself ? { [mark]: true } : null, '', location.pathname + location.search + hash);
  location.reload();
}

/** The family's key, or undefined for a wrong PIN. The slow scrypt step makes each guess cost time and 128 MB of memory. */
export async function openCard(sealed: string, pin: string): Promise<string | undefined> {
  const bytes = getBytes(sealed);
  const secret = getBytes(await scrypt(toUtf8Bytes(pin), bytes.slice(0, 16), 131_072, 8, 1, 32));
  const aes = await crypto.subtle.importKey('raw', new Uint8Array(secret), 'AES-GCM', false, ['decrypt']);
  try { return hexlify(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(16, 28) }, aes, bytes.slice(28)))); }
  catch { return undefined; }
}
