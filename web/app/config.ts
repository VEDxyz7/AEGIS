import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Wallet, isAddress } from 'ethers';
import { cleanCode } from './gifts/receipt';

const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID);
const live = chainId === 97;
const eventsBase = process.env.NEXT_PUBLIC_EVENTS_BASE || '/events';

/** The saved activity file already names its contract and first block, so hosting needs no settings for them. */
function programme(label: string, name: 'main' | 'small', address?: string, block?: string) {
  let saved: { chainId?: number; address?: string; startBlock?: number } = {};
  try { saved = JSON.parse(readFileSync(join(process.cwd(), 'public/events', `${name}.json`), 'utf8')); } catch { /* Not exported yet. */ }
  if (saved.chainId !== chainId) saved = {};
  return { label, address: address || saved.address || '', block: Number(block || saved.startBlock || 0), exported: `${eventsBase}/${name}.json` };
}

/** Refuses to publish any key except one belonging to an enrolled synthetic family. */
function demoFamilyKey() {
  const key = process.env.NEXT_PUBLIC_DEMO_FAMILY_KEY;
  if (!key || !live) return key || undefined;
  let allowed = false;
  try {
    const { address } = new Wallet(key);
    const saved = JSON.parse(readFileSync(join(process.cwd(), 'public/events/main.json'), 'utf8'));
    allowed = saved.events.some((event: { name: string; args: { wallet?: string } }) => event.name === 'Enrolled' && event.args.wallet === address);
  } catch { /* Reported below without the value. */ }
  if (!allowed) throw new Error('NEXT_PUBLIC_DEMO_FAMILY_KEY must be the key of an enrolled family in public/events/main.json. Remove it or fix it.');
  return key;
}

/** Public settings for the whole site. Read on the server at build time. */
export function siteSettings() {
  const rpc = process.env.NEXT_PUBLIC_RPC_URL || (live ? 'https://bsc-testnet.bnbchain.org' : 'http://127.0.0.1:8545');
  const logRpc = process.env.NEXT_PUBLIC_LOG_RPC_URL || (live ? 'https://bsc-prebsc-dataseed.bnbchain.org' : rpc);
  return { chainId, rpc, logRpc, demoKey: demoFamilyKey(), programmes: [
    programme('Main programme', 'main', process.env.NEXT_PUBLIC_MAIN_ADDRESS, process.env.NEXT_PUBLIC_MAIN_BLOCK),
    programme('Small programme', 'small', process.env.NEXT_PUBLIC_SMALL_ADDRESS, process.env.NEXT_PUBLIC_SMALL_BLOCK),
  ] };
}

/** One cash agent serves every family, so the address cannot show where a family lives. */
export function cashSettings() {
  const agent = process.env.NEXT_PUBLIC_CASH_AGENT, example = process.env.NEXT_PUBLIC_EXAMPLE_COLLECTION;
  if (agent && !isAddress(agent)) throw new Error('NEXT_PUBLIC_CASH_AGENT must be a wallet address');
  if (example && !/^0x[0-9a-f]{64}$/i.test(example)) throw new Error('NEXT_PUBLIC_EXAMPLE_COLLECTION must be a transaction hash');
  return { agent: agent || undefined, example: example || undefined,
    sponsorRpc: process.env.NEXT_PUBLIC_SPONSOR_RPC_URL || 'https://bsc-megafuel-testnet.nodereal.io' };
}

/** The example receipt is public on purpose: anyone can open that one test gift. A mistake must stop the build, not reach the site. */
export function giftSettings() {
  const example = process.env.NEXT_PUBLIC_EXAMPLE_RECEIPT;
  if (example) try { cleanCode(example); } catch { throw new Error('NEXT_PUBLIC_EXAMPLE_RECEIPT must be a receipt code with 16 letters and digits. Remove it or fix it.'); }
  return { file: `${eventsBase}/gifts.json`, example: example || undefined };
}
