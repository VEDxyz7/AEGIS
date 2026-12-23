// Copies the public addresses of the live gift round into the website. A hosted build without ../contracts uses the committed copy.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Saves only the chain, the two contracts and the first block. Returns false while `gifts start` has not finished. */
export function saveGiftRound({ chainId, programme, gifts, startBlock }, target) {
  if (!programme || !gifts) return false;
  if (![programme, gifts].every(address => /^0x[0-9a-fA-F]{40}$/.test(address)) || !Number.isSafeInteger(chainId) || !Number.isSafeInteger(startBlock)) throw new Error('The gift round record is not valid');
  const text = JSON.stringify({ chainId, programme, gifts, startBlock }, null, 2) + '\n';
  mkdirSync(dirname(target), { recursive: true });
  if (!existsSync(target) || readFileSync(target, 'utf8') !== text) writeFileSync(target, text);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = fileURLToPath(new URL('../../contracts/deployments/testnet-gifts.json', import.meta.url));
  const target = fileURLToPath(new URL('../public/events/gifts.json', import.meta.url));
  if (existsSync(source)) {
    const record = JSON.parse(readFileSync(source, 'utf8'));
    if (record.chainId !== 97) throw new Error('contracts/deployments/testnet-gifts.json is not a BSC testnet record');
    if (!saveGiftRound(record, target)) console.log('The gift round has not finished starting, so its addresses were not copied.');
  }
}
