import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Wallet, Transaction, ZeroAddress, formatEther, getAddress, keccak256, parseEther } from 'ethers';
import { DEVELOPMENT_PHRASE, loadJoint, saveJoint } from './joint.ts';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, localRpc, connect } from './networks.ts';
import { allowWrites, OperatorError } from './runtime.ts';
import { quiet, reflected, write } from './transactions.ts';
import { walletAt, familyStart } from './wallets.ts';

export const DEFAULT_FEE_TARGET = '0.0005';
const excluded = new Set([2, 43]);
function lock(file) {
  mkdirSync(dirname(file), { recursive: true }); const path = `${file}.lock`;
  if (existsSync(path)) {
    const pid = Number(readFileSync(path, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new OperatorError('Invalid fee journal lock');
    try { process.kill(pid, 0); throw new OperatorError('Another fee command is running'); }
    catch (e) { if (e.code !== 'ESRCH') throw e; unlinkSync(path); }
  }
  writeFileSync(path, String(process.pid), { flag: 'wx', mode: 0o600 });
  return () => unlinkSync(path);
}
async function roster(v, provider, local) {
  const addresses = v.roster || !local
    ? JSON.parse(readFileSync(v.roster ?? process.env.AEGIS_FAMILY_ROSTER ?? 'family-roster.json', 'utf8'))
    : (await provider.send('eth_accounts', [])).slice(familyStart, familyStart + 50);
  const list = addresses.map(getAddress);
  if (list.length !== 50 || new Set(list).size !== 50 || list.includes(ZeroAddress)) throw new OperatorError('Expected fifty distinct public family addresses');
  return list;
}
async function plan(provider, addresses, target, families = addresses.map((_, i) => i + 1), floor = 0) {
  const gasPrice = BigInt(await provider.send('eth_gasPrice', []));
  const block = Math.max((await provider.getBlock('latest')).number, floor);
  const candidates = families.filter(n => !excluded.has(n));
  const balances = await Promise.all(candidates.map(n => provider.getBalance(addresses[n - 1], block)));
  const payments = candidates.flatMap((family, i) => balances[i] < target ? [{ family, value: target - balances[i], to: addresses[family - 1] }] : []);
  const topUps = payments.reduce((n, p) => n + p.value, 0n), gasFees = BigInt(payments.length) * 21_000n * gasPrice;
  return { count: payments.length, target, topUps, gasFees, cost: topUps + gasFees, gasPrice, payments };
}

/** Native fee money only. Preview never constructs a signer, creates a journal or sends anything. */
export async function shopFees(v, hooks: any = {}) {
  const local = v.network === 'local', chain = local ? LOCAL_CHAIN : BSC_CHAIN;
  const confirmed = !!v['confirm-testnet'];
  if (confirmed) allowWrites(v.network, true);
  let target: bigint;
  try { target = parseEther(v.target ?? DEFAULT_FEE_TARGET); } catch { throw new OperatorError('Pass --target in test BNB'); }
  if (target <= 0n) throw new OperatorError('Fee target must be positive');
  const provider = hooks.provider ?? connect(local ? localRpc() : bscRpc(), chain), log = hooks.log ?? console.log;
  let release;
  try {
    if (BigInt(await provider.send('eth_chainId', [])) !== chain) throw new OperatorError('Unexpected fee network');
    const addresses = await roster(v, provider, local), quote = await plan(provider, addresses, target);
    log(`Eligible family wallets below ${formatEther(target)} test BNB: ${quote.count}. Families 2 and 43 are excluded.`);
    log(`Top-ups: ${formatEther(quote.topUps)} test BNB; estimated transaction fees: ${formatEther(quote.gasFees)}; total: ${formatEther(quote.cost)} test BNB.`);
    if (!confirmed) { log('Read-only preview. No fee money sent.'); return quote; }
    const signer = local ? walletAt(DEVELOPMENT_PHRASE, 0).connect(provider) : (() => {
      if (!process.env.AEGIS_DEPLOYER_KEY) throw new OperatorError('Load the existing test deployer configuration');
      try { return new Wallet(process.env.AEGIS_DEPLOYER_KEY, provider); } catch { throw new OperatorError('Invalid test deployer configuration'); }
    })();
    if (addresses.includes(signer.address)) throw new OperatorError('The fee roster must not contain the deployer');
    const file = v.record ?? `fee-journals/${v.network}-shops-fees.json`;
    const withinDeployments = relative(fileURLToPath(new URL('../deployments', import.meta.url)), resolve(file));
    if (withinDeployments === '' || (!(withinDeployments === '..' || withinDeployments.startsWith(`..${sep}`)) && !isAbsolute(withinDeployments)))
      throw new OperatorError('Keep fee journals outside the deployment folder');
    release = lock(file);
    const state = existsSync(file) ? loadJoint(file) : { kind: 'aegis-shop-fees-v1', chainId: Number(chain),
      deployer: signer.address, addresses, transactions: [], active: null };
    if (state.kind !== 'aegis-shop-fees-v1' || state.chainId !== Number(chain) || state.deployer !== signer.address ||
      JSON.stringify(state.addresses) !== JSON.stringify(addresses)) throw new OperatorError('Fee journal differs from this network, deployer or roster');
    if (state.active && state.active.target !== target.toString()) throw new OperatorError('Finish the previous fee pass with the same target');
    const persist = () => saveJoint(file, state);
    const finish = (intent, receipt) => {
      hooks.beforeRecord?.('fee', receipt);
      if (receipt.status !== 1) throw new OperatorError('Fee transaction failed; inspect its public receipt before continuing');
      if (!state.transactions.some(t => t.hash === receipt.hash)) state.transactions.push({ family: intent.family, hash: receipt.hash,
        nonce: intent.nonce, value: intent.value, block: receipt.blockNumber });
      if (!state.active.done.includes(intent.family)) state.active.done.push(intent.family);
      delete state.pending; persist(); hooks.afterWrite?.('fee', receipt);
    };
    const reconcile = async () => {
      const intent = state.pending;
      if (!intent) return;
      const tx = Transaction.from(intent.raw);
      if (!state.active || !state.active.families.includes(intent.family) || state.active.done.includes(intent.family) || excluded.has(intent.family) ||
        tx.hash !== intent.hash || tx.from !== signer.address || tx.chainId !== chain || tx.to !== addresses[intent.family - 1] ||
        tx.nonce !== intent.nonce || tx.value !== BigInt(intent.value) || tx.value <= 0n || tx.value > target || tx.gasLimit !== 21_000n || tx.data !== '0x')
        throw new OperatorError('Saved fee transaction differs from this pass');
      const landed = async () => await provider.getTransactionCount(signer.address, 'latest') > intent.nonce;
      const receipt = await provider.getTransactionReceipt(intent.hash);
      if (receipt) { finish(intent, receipt); await reflected(provider, receipt.blockNumber, landed); return; }
      if (await provider.getTransactionCount(signer.address, 'latest') > intent.nonce)
        throw new OperatorError('Fee nonce was used but its receipt is unavailable. Inspect the saved hash; no new payment sent.');
      await write({ role: 'DEPLOYER', stage: 'fee', signer, landed,
        send: async () => {
          const sent = await provider.broadcastTransaction(intent.raw);
          hooks.afterBroadcast?.('fee', sent.hash); return sent;
        }, record: (_stage, found) => finish(intent, found) });
    };
    // Resume the original pass first. Do not start a second pass within the same interrupted invocation.
    if (state.pending) await reconcile();
    const floor = Math.max(0, ...state.transactions.map(t => t.block));
    await reflected(provider, floor);
    await quiet(provider, [signer.address]);
    if (!state.active) {
      const fresh = await plan(provider, addresses, target, undefined, floor);
      state.active = { target: target.toString(), families: fresh.payments.map(p => p.family), done: [] };
    }
    const remaining = state.active.families.filter(n => !state.active.done.includes(n));
    if (remaining.some(n => !Number.isInteger(n) || n < 1 || n > 50 || excluded.has(n))) throw new OperatorError('Invalid family in fee pass');
    const current = await plan(provider, addresses, target, remaining, floor);
    for (const p of current.payments) if (await provider.getCode(p.to) !== '0x') throw new OperatorError('Fee money requires the ordinary test-wallet roster');
    const available = await provider.getBalance(signer.address);
    if (available < current.cost) throw new OperatorError(`Deployer is short by ${formatEther(current.cost - available)} test BNB. No new fee transfer sent.`);
    persist();
    for (const family of remaining) {
      const block = Math.max((await provider.getBlock('latest')).number, 0, ...state.transactions.map(t => t.block));
      const balance = await provider.getBalance(addresses[family - 1], block);
      if (balance >= target) { state.active.done.push(family); persist(); continue; }
      const used = Math.max(-1, ...state.transactions.map(t => t.nonce));
      const nonce = Math.max(await provider.getTransactionCount(signer.address, 'pending'), used + 1);
      const value = target - balance;
      const raw = await signer.signTransaction({ chainId: chain, type: 0, nonce, to: addresses[family - 1], value,
        data: '0x', gasLimit: 21_000n, gasPrice: current.gasPrice });
      state.pending = { family, nonce, value: value.toString(), raw, hash: keccak256(raw) };
      persist(); hooks.afterSigned?.('fee', state.pending.hash);
      await reconcile();
    }
    state.active = null; persist(); log('Fee pass complete. All eligible wallets in this pass reached the same target.');
    return quote;
  } finally { release?.(); if (!hooks.provider) provider.destroy(); }
}
