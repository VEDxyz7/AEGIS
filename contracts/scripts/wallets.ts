import { open, unlink } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { HDNodeWallet, JsonRpcProvider, Mnemonic, formatEther } from 'ethers';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, localRpc } from './networks.ts';
import { OperatorError, allowWrites } from './runtime.ts';

export const roles = ['DEPLOYER', 'REGISTRAR', 'KEEPER', 'AUDITOR', 'TREASURY', 'AGENCY_1', 'AGENCY_2', 'AGENCY_3'];
export const familyStart = roles.length;
export const strangerIndex = familyStart + 50;
export const gasByRole = { REGISTRAR: 120_000_000n, KEEPER: 250_000_000n, AGENCY_1: 4_000_000n,
  AGENCY_2: 4_000_000n, AGENCY_3: 4_000_000n };

export function walletAt(phrase: string, index: number) {
  return HDNodeWallet.fromPhrase(phrase, undefined, `m/44'/60'/0'/0/${index}`);
}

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
  const provider = new JsonRpcProvider(local ? localRpc() : bscRpc());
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
      const targetBalance = (gas * gasPrice * 130n + 99n) / 100n;
      const current = await provider.getBalance(to);
      if (current < targetBalance) share.push({ role, to, value: targetBalance - current });
    }
    const needed = share.reduce((total, line) => total + line.value + 21_000n * gasPrice, 0n);
    const deployerReserve = 12_000_000n * gasPrice * 130n / 100n;
    if (await provider.getBalance(await signer.getAddress()) < needed + deployerReserve) {
      throw new OperatorError(`Deployer needs at least ${formatEther(needed + deployerReserve)} test BNB at the current gas price.`);
    }
    for (const { role, to, value } of share) {
      const receipt = await (await signer.sendTransaction({ to, value, gasLimit: 21_000, gasPrice })).wait();
      console.log(`${role}: ${to} ${receipt!.hash}`);
    }
    console.log(share.length === 0 ? 'All role balances already cover the estimate.' : 'Test BNB shared.');
  } finally { provider.destroy(); }
}

export async function walletCommand() {
  const { positionals: [command], values } = parseArgs({ allowPositionals: true, options: {
    'chain-id': { type: 'string' }, network: { type: 'string', default: 'local' },
    'confirm-testnet': { type: 'boolean', default: false },
  } });
  if (command === 'create' && ['97', '31337'].includes(values['chain-id'] ?? '')) {
    console.log(JSON.stringify(await writeWalletFiles(BigInt(values['chain-id']!)), null, 2));
  } else if (command === 'share') await shareGas(values.network!, values['confirm-testnet']);
  else throw new OperatorError('Use wallets create --chain-id 97|31337 or wallets share --network local|testnet');
}
