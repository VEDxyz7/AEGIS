import { open, unlink } from 'node:fs/promises';
import { createCipheriv, randomBytes, randomInt } from 'node:crypto';
import { parseArgs } from 'node:util';
import { HDNodeWallet, Mnemonic, formatEther, getBytes, id, scrypt, toUtf8Bytes } from 'ethers';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, connect, localRpc } from './networks.ts';
import { GAS_LIMIT } from './keeper.ts';
import { OperatorError, allowWrites } from './runtime.ts';
import { write } from './transactions.ts';

export const roles = ['DEPLOYER', 'REGISTRAR', 'KEEPER', 'AUDITOR', 'TREASURY', 'AGENCY_1', 'AGENCY_2', 'AGENCY_3'];
export const familyStart = roles.length;
export const strangerIndex = familyStart + 50;
/** One cash agent serves every family, so its address cannot show where a family lives. */
export const cashAgentIndex = strangerIndex + 1;
/** The joint programme: three enrolment desks, the wallet its list key comes from, and one card per row. */
export const deskStart = cashAgentIndex + 1;
export const listKeyIndex = deskStart + 3;
export const cardStart = 100;
/** Private spending: the wallets of the eight made-up shops. */
export const shopStart = 80;
/** This family's key is published as the demo key. Only the main programme paid it, so its wallet holds exactly what its record shows. */
const DEMO_FAMILY = 43;
// Expected gas across both programmes.
export const gasByRole = { REGISTRAR: 120_000_000n, KEEPER: 270_000_000n, AGENCY_1: 6_000_000n,
  AGENCY_2: 6_000_000n, AGENCY_3: 6_000_000n };
const DEPLOYER_GAS = 12_000_000n;

/** The network requires a transaction's whole gas limit upfront, so keep one spare limit on top of expected use. */
export const fundingFor = (gas: bigint, gasPrice: bigint) => ((gas + BigInt(GAS_LIMIT)) * gasPrice * 130n + 99n) / 100n;

export function walletAt(phrase: string, index: number) {
  return HDNodeWallet.fromPhrase(phrase, undefined, `m/44'/60'/0'/0/${index}`);
}

/** The secret every desk shares, so the same ID number gives the same tag. It never goes on the chain. */
export const listKey = (phrase: string) => id(`AEGIS list key v1 ${walletAt(phrase, listKeyIndex).privateKey}`);

function validateChain(chain: bigint) {
  if (chain !== BSC_CHAIN && chain !== LOCAL_CHAIN) throw new OperatorError('Only chain IDs 97 and 31337 are allowed');
}

export async function writeWalletFiles(chain: bigint, envPath = '.env', rosterPath = 'family-roster.json',
  makePhrase = () => Mnemonic.fromEntropy(randomBytes(16)).phrase) {
  validateChain(chain);
  const created: string[] = [];
  try {
    const env = await open(envPath, 'wx', 0o600);
    created.push(envPath);
    try {
      const roster = await open(rosterPath, 'wx', 0o600);
      created.push(rosterPath);
      try {
        const phrase = makePhrase();
        const wallets = roles.map((_, i) => walletAt(phrase, i));
        const families = Array.from({ length: 50 }, (_, i) => walletAt(phrase, familyStart + i).address);
        const lines = roles.map((role, i) => ['AUDITOR', 'TREASURY'].includes(role)
          ? `AEGIS_${role}_ADDRESS=${wallets[i].address}` : `AEGIS_${role}_KEY=${wallets[i].privateKey}`);
        await env.writeFile([`AEGIS_TEST_MNEMONIC="${phrase}"`, `AEGIS_FAMILY_ROSTER=${rosterPath}`, ...lines, ''].join('\n'));
        await roster.writeFile(JSON.stringify(families, null, 2) + '\n');
        return { roles: Object.fromEntries(roles.map((role, i) => [role, wallets[i].address])), families,
          stranger: walletAt(phrase, strangerIndex).address };
      } finally { await roster.close(); }
    } finally { await env.close(); }
  } catch (error) {
    await Promise.all(created.map(path => unlink(path)));
    if (error.code === 'EEXIST') throw new OperatorError('The environment or family roster file already exists. No file was overwritten.');
    throw error;
  }
}

export async function shareGas(target: string, confirm: boolean) {
  allowWrites(target, confirm);
  const local = target === 'local';
  const provider = connect(local ? localRpc() : bscRpc(), local ? LOCAL_CHAIN : BSC_CHAIN);
  try {
    const chain = BigInt(await provider.send('eth_chainId', []));
    validateChain(chain);
    if (chain !== (local ? LOCAL_CHAIN : BSC_CHAIN)) throw new OperatorError('RPC chain differs from the selected network');
    const phrase = process.env.AEGIS_TEST_MNEMONIC;
    if (!local && !phrase) throw new OperatorError('Run wallets create and load the generated environment first');
    const signer = local ? await provider.getSigner(0) : walletAt(phrase!, 0).connect(provider);
    const gasPrice = BigInt(await provider.send('eth_gasPrice', []));
    const share = [];
    for (const [role, gas] of Object.entries(gasByRole)) {
      const index = roles.indexOf(role);
      const to = local ? (await provider.getSigner(index)).address : walletAt(phrase!, index).address;
      const targetBalance = fundingFor(gas, gasPrice);
      const current = await provider.getBalance(to);
      if (current < targetBalance) share.push({ role, to, value: targetBalance - current });
    }
    const needed = share.reduce((total, line) => total + line.value + 21_000n * gasPrice, 0n);
    const deployerReserve = fundingFor(DEPLOYER_GAS, gasPrice);
    if (await provider.getBalance(await signer.getAddress()) < needed + deployerReserve) {
      throw new OperatorError(`Deployer needs at least ${formatEther(needed + deployerReserve)} test BNB at the current gas price.`);
    }
    for (const { role, to, value } of share) {
      await write({ role: 'DEPLOYER', stage: role, signer, send: () => signer.sendTransaction({ to, value, gasLimit: 21_000, gasPrice }),
        record: (_stage, receipt) => console.log(`${role}: ${to} ${receipt.hash}`) });
    }
    console.log(share.length === 0 ? 'All role balances already cover the estimate.' : 'Test BNB shared.');
  } finally { provider.destroy(); }
}

/** Families are numbered 1 to 50, as in the reports. */
export function familyNumber(value: string | undefined) {
  const family = /^[1-9]\d?$/.test(value ?? '') ? Number(value) : 0;
  if (family < 1 || family > 50) throw new OperatorError('Pass --family with a number from 1 to 50');
  return family;
}
const familyWallet = (phrase: string, family: number) => walletAt(phrase, familyStart + family - 1);

/** Encrypts a family's key with its PIN: a 16-byte salt, a 12-byte nonce, then the AES-GCM ciphertext and tag. web/app/family/card.ts opens it. */
async function sealKey(key: string, pin: string) {
  const salt = randomBytes(16), nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getBytes(await scrypt(toUtf8Bytes(pin), salt, 131_072, 8, 1, 32)), nonce);
  return Buffer.concat([salt, nonce, cipher.update(getBytes(key)), cipher.final(), cipher.getAuthTag()]).toString('hex');
}

/** The link and PIN for a family's card. The card follows #, which browsers never send to the website. Each call makes a new PIN. */
export async function makeCard(phrase: string, family: number, site: string) {
  if (family === DEMO_FAMILY) throw new OperatorError(`Family ${DEMO_FAMILY} is the public demo family. Its key is public, so it has no card.`);
  let url: URL;
  try { url = new URL('/family', site); } catch { throw new OperatorError('Pass --site with the website address, such as http://localhost:3000'); }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new OperatorError('A card link needs an https website, or localhost for a test');
  }
  const pin = String(randomInt(100_000_000)).padStart(8, '0');
  return { link: `${url.origin}/family#card=${await sealKey(familyWallet(phrase, family).privateKey, pin)}`, pin };
}

/** The one-person family whose payments are 10,800 and then 1,500. It holds synthetic test money only. */
export const demoFamilyKey = (phrase: string) => familyWallet(phrase, DEMO_FAMILY).privateKey;

function savedPhrase() {
  if (!process.env.AEGIS_TEST_MNEMONIC) throw new OperatorError('Run wallets create first');
  return process.env.AEGIS_TEST_MNEMONIC;
}

export async function walletCommand() {
  const { positionals: [command], values } = parseArgs({ allowPositionals: true, options: {
    'chain-id': { type: 'string' }, network: { type: 'string', default: 'local' },
    'confirm-testnet': { type: 'boolean', default: false }, family: { type: 'string' }, site: { type: 'string' },
  } });
  if (command === 'create' && ['97', '31337'].includes(values['chain-id'] ?? '')) {
    console.log(JSON.stringify(await writeWalletFiles(BigInt(values['chain-id']!)), null, 2));
  } else if (command === 'share') await shareGas(values.network!, values['confirm-testnet']);
  else if (command === 'demo-key') {
    console.log(`Public demo key for one synthetic family. Never send this wallet money.\n${demoFamilyKey(savedPhrase())}`);
  } else if (command === 'cash-agent') console.log(walletAt(savedPhrase(), cashAgentIndex).address);
  else if (command === 'card') {
    const { link, pin } = await makeCard(savedPhrase(), familyNumber(values.family), values.site ?? '');
    console.log(`The link and PIN together open this family's key. Do not share them, and give them to the family separately.\n${link}\nPIN: ${pin.slice(0, 4)} ${pin.slice(4)}`);
  }
  else throw new OperatorError('Use wallets create --chain-id 97|31337, demo-key, cash-agent, card --family 10 --site http://localhost:3000, or share --network local|testnet');
}
