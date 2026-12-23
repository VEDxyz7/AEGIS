// Copies the public facts about the made-up shops into the website. A hosted build without ../contracts uses the committed copy.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Saves only the chain, the two contracts, the first block, and each shop's name and address. Returns false while the shops are not deployed. */
export function saveShops({ chainId, contract, token, startBlock, shops }, target) {
  if (!contract) return false;
  const address = value => /^0x[0-9a-fA-F]{40}$/.test(value);
  const list = Array.isArray(shops) ? shops.map(({ name, address }) => ({ name, address })) : [];
  if (![contract, token].every(address) || !Number.isSafeInteger(chainId) || !Number.isSafeInteger(startBlock) || list.length < 5 || list.length > 10
    || !list.every(shop => address(shop.address) && typeof shop.name === 'string' && shop.name)) throw new Error('The shops record is not valid');
  const text = JSON.stringify({ chainId, contract, token, startBlock, shops: list }, null, 2) + '\n';
  mkdirSync(dirname(target), { recursive: true });
  if (!existsSync(target) || readFileSync(target, 'utf8') !== text) writeFileSync(target, text);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = fileURLToPath(new URL('../../contracts/deployments/testnet-shops.json', import.meta.url));
  const target = fileURLToPath(new URL('../public/events/shops.json', import.meta.url));
  if (existsSync(source)) {
    const record = JSON.parse(readFileSync(source, 'utf8'));
    if (record.chainId !== 97) throw new Error('contracts/deployments/testnet-shops.json is not a BSC testnet record');
    if (!saveShops(record, target)) console.log('The shops are not deployed yet, so their addresses were not copied.');
  }
}
