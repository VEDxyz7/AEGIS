import { readFile } from 'node:fs/promises';
import { Contract, Wallet, formatEther, getAddress } from 'ethers';
import { GAS_LIMIT } from './keeper.ts';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, checkNetwork, connect, localRpc, protocol } from './networks.ts';
import type { Demo } from './programmes.ts';
import { errorKind, gwei } from './transactions.ts';

/** Expected gas for one programme, from the local rehearsal with a small allowance. */
const expectedGas = {
  small: { DEPLOYER: 4_000_000n, REGISTRAR: 9_500_000n, KEEPER: 26_000_000n, AGENCY: 3_000_000n },
  main: { DEPLOYER: 4_000_000n, REGISTRAR: 112_000_000n, KEEPER: 246_000_000n, AGENCY: 3_000_000n },
};
const signers = ['DEPLOYER', 'REGISTRAR', 'KEEPER', 'AGENCY_1', 'AGENCY_2', 'AGENCY_3'];
const watchers = ['AUDITOR', 'TREASURY'];

/** Reads the operator settings. Problems name a setting and never include its value. */
export async function readSettings(env = process.env) {
  const problems: string[] = [];
  const addresses: Record<string, string> = {};
  const read = (role: string, name: string, parse: (value: string) => string) => {
    if (!env[name]) problems.push(`${name} is missing`);
    else try { addresses[role] = parse(env[name]!); } catch { problems.push(`${name} is not valid`); }
  };
  for (const role of signers) read(role, `AEGIS_${role}_KEY`, key => new Wallet(key).address);
  for (const role of watchers) read(role, `AEGIS_${role}_ADDRESS`, getAddress);
  if (!env.AEGIS_TEST_MNEMONIC) problems.push('AEGIS_TEST_MNEMONIC is missing (the live check needs it)');
  let roster: string[] = [];
  if (!env.AEGIS_FAMILY_ROSTER) problems.push('AEGIS_FAMILY_ROSTER is missing');
  else {
    try {
      roster = JSON.parse(await readFile(env.AEGIS_FAMILY_ROSTER, 'utf8')).map(getAddress);
      if (roster.length !== 50) problems.push(`The family roster has ${roster.length} wallets. It needs 50`);
    } catch { problems.push('The family roster file is missing or not valid'); }
  }
  const everyone = [...Object.values(addresses), ...roster];
  if (new Set(everyone).size !== everyone.length) problems.push('Two roles or families share one wallet');
  return { problems, addresses, families: roster.length };
}

type Check = { name: string; ok: boolean; detail: string };

/** Read-only. Needs no confirmation flag and sends nothing. */
export async function preflight(target: string, demo: Demo): Promise<Check[]> {
  const local = target === 'local';
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail: string) => { checks.push({ name, ok, detail }); };
  const attempt = async (name: string, work: () => Promise<void>) => {
    try { await work(); }
    catch (error) { add(name, false, errorKind(error) === 'network' ? 'network timeout. Try again' : 'could not be read'); }
  };
  const chain = local ? LOCAL_CHAIN : BSC_CHAIN;
  const provider = connect(local ? localRpc() : bscRpc(), chain);
  try {
    let addresses: Record<string, string> = {};
    let online = false;
    await attempt('Chain', async () => {
      const id = BigInt(await provider.send('eth_chainId', []));
      online = id === chain;
      add('Chain', online, `${id}, expected ${chain}`);
    });
    if (local) {
      add('Settings', true, 'local development wallets');
      if (online) {
        const accounts = await provider.send('eth_accounts', []);
        addresses = Object.fromEntries(['DEPLOYER', 'REGISTRAR', 'KEEPER', ...watchers, 'AGENCY_1', 'AGENCY_2', 'AGENCY_3'].map((role, i) => [role, accounts[i]]));
      }
    } else {
      const settings = await readSettings();
      addresses = settings.addresses;
      add('Settings', settings.problems.length === 0, settings.problems.join('. ') || `complete, with ${settings.families} family wallets`);
    }
    if (!online) return checks;
    if (local) add('Contracts', true, 'local cleartext host');
    else {
      await attempt('Contracts', async () => {
        await checkNetwork(provider);
        add('Contracts', true, 'all present, six decimals, one-to-one wrapper');
      });
      await attempt('Token', async () => {
        const paused = await new Contract(protocol.cUSDCMock, ['function paused() view returns (bool)'], provider).paused();
        add('Token', !paused, paused ? 'paused. Do not start until it is unpaused' : 'not paused');
      });
    }
    await attempt('Gas price', async () => {
      const price = BigInt(await provider.send('eth_gasPrice', []));
      add('Gas price', true, `${gwei(price)} gwei`);
      for (const role of signers) {
        if (!addresses[role]) continue;
        const gas = expectedGas[demo.name as 'main' | 'small'][role.startsWith('AGENCY') ? 'AGENCY' : role];
        const needed = (gas + BigInt(GAS_LIMIT)) * price;
        const balance = await provider.getBalance(addresses[role]);
        add(`${role} balance`, balance >= needed, `${formatEther(balance)} tBNB, needs ${formatEther(needed)}` +
          (balance >= needed ? '' : role === 'DEPLOYER' ? '. Send it more test BNB' : '. Run wallets share'));
      }
    });
    return checks;
  } finally { provider.destroy(); }
}

export function printChecks(checks: Check[]) {
  for (const { name, ok, detail } of checks) console.log(`${ok ? 'OK  ' : 'STOP'} ${name}: ${detail}`);
  return checks.every(check => check.ok);
}
