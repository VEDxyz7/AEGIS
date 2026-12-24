import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { Contract, Interface, ZeroAddress, ZeroHash, formatEther, formatUnits, getCreateAddress, keccak256, toQuantity } from 'ethers';
import { jointRead, jointRuntime, loadJoint, saveJoint } from './joint.ts';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, connect, historyServers, localRpc, protocol } from './networks.ts';
import { artifact, allowWrites, getFactory, OperatorError } from './runtime.ts';
import { describe, quiet, reflected, write } from './transactions.ts';
import { demoShops, hiddenPayment, readPayment } from './shopcode.ts';
import { familyNumber, familyStart, shopStart } from './wallets.ts';
import { blockTimes, readReceipts } from './history.ts';

export const tokenInterface = new Interface([
  'function confidentialTransferAndCall(address,bytes32,bytes,bytes) returns(bytes32)',
  'function decimals() view returns(uint8)',
  'function confidentialBalanceOf(address) view returns(bytes32)',
  'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)',
]);
const cap = 16_777_216n;
/** Whole payment including input-proof verification. Local plaintext storage has a different gas cost. */
export const SHOP_GAS_BUDGET = 4_000_000n;
export const shopsAt = async (address, runner) => new Contract(address, (await artifact('Shops')).abi, runner);
export function validateShops(state, chain) {
  if (state.chainId !== Number(chain) || !state.address || !state.token || state.shops?.length !== 8)
    throw new OperatorError('Invalid shops deployment record for this network');
  if (BigInt(chain) === BSC_CHAIN && state.token.toLowerCase() !== protocol.cUSDCMock)
    throw new OperatorError('Testnet record does not use the approved confidential token');
}
function exclusive(file) {
  const lock = `${file}.lock`;
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid < 1) throw new OperatorError('Invalid shops lock');
    try { process.kill(pid, 0); throw new OperatorError('Another shops writer is running'); }
    catch (e) { if (e.code !== 'ESRCH') throw e; unlinkSync(lock); }
  }
  writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
  return () => unlinkSync(lock);
}

/** Public events only. Receipt fallback plus bounded log scans; an incomplete history fails closed. */
export async function shopsHistory(provider, state, servers = [provider]) {
  const c = await shopsAt(state.address, provider);
  const head = await provider.getBlock('latest');
  await reflected(provider, head.number);
  const hashes = new Set<string>(state.transactions.map(t => t.hash));
  if (state.pending) hashes.add(state.pending.hash);
  for (let from = state.startBlock; from <= head.number; from += 5000) {
    const filter = { address: state.address, fromBlock: from, toBlock: Math.min(head.number, from + 4999) };
    const lists = await Promise.all(servers.map(s => s.getLogs(filter).catch(() => [])));
    for (const log of lists.flat()) hashes.add(log.transactionHash);
  }
  const receipts = await readReceipts(servers, hashes);
  const events = receipts.flatMap(receipt => receipt.logs.filter(l => l.address.toLowerCase() === state.address.toLowerCase())
    .map(log => ({ receipt, index: log.index, event: c.interface.parseLog(log) })))
    .filter(x => x.event).sort((a, b) => a.receipt.blockNumber - b.receipt.blockNumber || a.receipt.index - b.receipt.index || a.index - b.index);
  const paid = events.filter(x => x.event.name === 'Paid');
  if (BigInt(paid.length) !== await c.payments() || paid.some((x, i) => x.event.args.payment !== BigInt(i + 1)))
    throw new OperatorError('Incomplete shops history. Try the configured log server again; no write was sent.');
  let lastPaidOut = null, watermark = 0n, n = 0n;
  for (const x of events) {
    if (x.event.name === 'Paid') n = x.event.args.payment;
    if (x.event.name === 'PaidOut') { lastPaidOut = x.receipt; watermark = n; }
  }
  return { c, paid, receipts, lastPaidOut, watermark, count: BigInt(paid.length), head };
}

/** A till reads one fixed group of twenty, never a single chosen customer's payment. */
export async function readShopWindow(ctx, c, at, payment: bigint, shop: number, hooks: any = {}) {
  const first = (payment - 1n) / 20n * 20n + 1n;
  const handles = await Promise.all(Array.from({ length: 20 }, (_, i) => c.partOf(first + BigInt(i), shop)));
  hooks.window?.(first, first + 19n, handles);
  const items = handles.map(handle => ({ handle, contract: at })).filter(item => item.handle !== ZeroHash);
  const values = await jointRead(ctx, ctx.derived(shopStart + shop - 1), items);
  const selected = handles[Number(payment - first)];
  if (selected === ZeroHash) throw new OperatorError('Payment part is not available yet');
  return values[items.findIndex(item => item.handle === selected)];
}

/** Reserve a signed transaction before broadcast. A lost RPC answer is retried with the same hash, never a new nonce. */
async function durableWrite(ctx, state, file, stage, signer, transaction, landed, hooks) {
  if (!state.pending) {
    const head = await ctx.provider.getBlock('latest');
    await reflected(ctx.provider, head.number);
    await quiet(ctx.provider, [signer.address]);
    const nonce = transaction.nonce ?? await ctx.provider.getTransactionCount(signer.address, 'pending');
    const raw = await signer.signTransaction({ ...transaction, nonce, chainId: state.chainId, type: 0,
      gasLimit: transaction.gasLimit ?? (ctx.local ? cap : SHOP_GAS_BUDGET), gasPrice: BigInt(await ctx.provider.send('eth_gasPrice', [])) });
    state.pending = { stage, raw, hash: keccak256(raw) };
    saveJoint(file, state);
  }
  const pending = state.pending;
  if (pending.stage !== stage) throw new OperatorError('Resume the previous shops command first');
  const record = asyncReceipt => {
    hooks.beforeRecord?.(stage, asyncReceipt);
    if (asyncReceipt.status !== 1) throw new OperatorError('Shops transaction failed. Inspect its public receipt before continuing.');
    if (!state.transactions.some(t => t.hash === asyncReceipt.hash)) state.transactions.push({ stage, hash: asyncReceipt.hash,
      block: asyncReceipt.blockNumber, gas: asyncReceipt.gasUsed.toString() });
    state.startBlock ??= asyncReceipt.blockNumber;
    delete state.pending;
    saveJoint(file, state);
  };
  const old = await ctx.provider.getTransactionReceipt(pending.hash);
  if (old) { record(old); await reflected(ctx.provider, old.blockNumber, landed); return old; }
  return write({ role: stage === 'deploy' ? 'DEPLOYER' : 'KEEPER', stage, signer,
    send: () => ctx.provider.broadcastTransaction(pending.raw), record: (_stage, receipt) => record(receipt), landed,
    onSent: hash => { if (hash !== pending.hash) throw new OperatorError('Unexpected transaction hash'); } });
}

export async function sponsorCheck(provider, family, asset, ask = async request => {
  const response = await fetch('https://bsc-megafuel-testnet.nodereal.io', { method: 'POST',
    headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'pm_isSponsorable', params: [request] }) });
  const result = await response.json();
  if (!response.ok || result.error) throw new OperatorError('Fee sponsor unavailable; no payment was sent');
  return result.result;
}) {
  const data = tokenInterface.encodeFunctionData('confidentialTransferAndCall', [ZeroAddress, ZeroHash, '0x', '0x']);
  const result = await ask({ from: family, to: asset, value: '0x0', data, gas: toQuantity(SHOP_GAS_BUDGET) });
  const approved = result?.sponsorable ?? result?.Sponsorable;
  if (typeof approved !== 'boolean') throw new OperatorError('Fee sponsor returned an unrecognised answer');
  const need = SHOP_GAS_BUDGET * BigInt(await provider.send('eth_gasPrice', []));
  const balance = await provider.getBalance(family);
  return { approved, shortfall: balance >= need ? 0n : need - balance };
}

export async function shopsCommand(args = process.argv.slice(2), hooks: any = {}) {
  const { positionals: [command], values: v } = parseArgs({ args, allowPositionals: true, options: {
    network: { type: 'string', default: 'local' }, record: { type: 'string' }, token: { type: 'string' },
    'confirm-testnet': { type: 'boolean', default: false }, shop: { type: 'string' }, payment: { type: 'string' },
    family: { type: 'string' }, roster: { type: 'string' },
  } });
  if (!['start', 'check', 'pay-out', 'open', 'sponsor'].includes(command)) throw new OperatorError('Use shops start, check, pay-out, open or sponsor');
  if (!['local', 'testnet'].includes(v.network)) throw new OperatorError('Only local and testnet are supported');
  const local = v.network === 'local', chain = local ? LOCAL_CHAIN : BSC_CHAIN;
  const file = v.record ?? `deployments/${v.network}-shops.json`, log = hooks.log ?? console.log;
  if (['start', 'pay-out'].includes(command)) allowWrites(v.network, v['confirm-testnet']);
  // Public commands do not construct wallets or load private configuration.
  if (['check', 'sponsor'].includes(command)) {
    const provider = connect(local ? localRpc() : bscRpc(), chain);
    const servers = local ? [provider] : historyServers();
    try {
      if (BigInt(await provider.send('eth_chainId', [])) !== chain) throw new OperatorError('Unexpected chain');
      if (command === 'sponsor') {
        if (local) throw new OperatorError('The real fee sponsor serves testnet only');
        const number = familyNumber(v.family);
        const roster = JSON.parse(readFileSync(v.roster ?? process.env.AEGIS_FAMILY_ROSTER ?? 'family-roster.json', 'utf8'));
        if (roster.length !== 50) throw new OperatorError('Expected a public roster of fifty wallets');
        const result = await sponsorCheck(provider, roster[number - 1], protocol.cUSDCMock, hooks.askSponsor);
        log(result.approved ? 'Fee sponsorship: approved (policy probe only; a payment can still fail).' :
          `Fee sponsorship: declined. Add at least ${formatEther(result.shortfall)} test BNB for the planned gas limit; check the estimate before paying.`);
        return result;
      }
      const state = loadJoint(file); validateShops(state, chain);
      const history = await shopsHistory(provider, state, servers);
      log(`Payments: ${history.count}`);
      const times = history.lastPaidOut ? await blockTimes(servers, [history.lastPaidOut]) : null;
      log(history.lastPaidOut ? `Last pay-out: ${new Date(times.get(history.lastPaidOut.blockNumber) * 1000).toISOString()}, block ${history.lastPaidOut.blockNumber}, transaction ${history.lastPaidOut.hash}` : 'Shops have not been paid out yet.');
      return history;
    } finally { for (const p of new Set([provider, ...servers])) p.destroy(); }
  }
  // Decryption signs a scoped permit but sends no transaction. Only writers require public-write approval.
  const ctx = await jointRuntime(v.network, v['confirm-testnet'] || command === 'open');
  const release = command === 'open' ? () => {} : exclusive(file);
  try {
    const signer = ctx.derived(command === 'pay-out' ? 2 : 0);
    if (command === 'pay-out' && signer.address !== await ctx.keeper.getAddress()) throw new OperatorError('Derived keeper differs from the configured test wallet');
    let state = existsSync(file) ? loadJoint(file) : null;
    if (!state) {
      if (command !== 'start') throw new OperatorError('Start shops before using this command');
      const token = local ? v.token : protocol.cUSDCMock;
      if (!token || await ctx.provider.getCode(token) === '0x') throw new OperatorError('Pass a deployed local token with --token');
      if (!local && v.token && v.token.toLowerCase() !== token) throw new OperatorError('Testnet uses the approved cUSDCMock only');
      if (await new Contract(token, tokenInterface, ctx.provider).decimals() !== 6n) throw new OperatorError('Expected six token decimals');
      const head = await ctx.provider.getBlock('latest'); await reflected(ctx.provider, head.number);
      await quiet(ctx.provider, [signer.address]);
      const nonce = await ctx.provider.getTransactionCount(signer.address, 'pending');
      state = { chainId: Number(chain), token, address: getCreateAddress({ from: signer.address, nonce }), nonce,
        shops: demoShops.map((name, i) => ({ name, address: ctx.derived(shopStart + i).address })), transactions: [] };
      saveJoint(file, state);
    }
    validateShops(state, chain);
    if (v.token && v.token.toLowerCase() !== state.token.toLowerCase()) throw new OperatorError('Requested token differs from the saved deployment');
    if (command === 'start') {
      if (await ctx.provider.getCode(state.address) === '0x') {
        const tx = await (await getFactory('Shops', signer)).getDeployTransaction(state.token, state.shops.map(s => s.address));
        // durableWrite uses the reserved nonce. No intervening command may use this wallet.
        if (!state.pending && await ctx.provider.getTransactionCount(signer.address, 'pending') !== state.nonce)
          throw new OperatorError('Reserved deployment nonce changed; inspect the record, do not deploy a second contract');
        await durableWrite(ctx, state, file, 'deploy', signer, { ...tx, nonce: state.nonce }, async () => await ctx.provider.getCode(state.address) !== '0x', hooks);
      } else if (state.pending?.stage === 'deploy') {
        await durableWrite(ctx, state, file, 'deploy', signer, {}, async () => await ctx.provider.getCode(state.address) !== '0x', hooks);
      }
      const c = await shopsAt(state.address, ctx.provider);
      if ((await c.token()).toLowerCase() !== state.token.toLowerCase() ||
        JSON.stringify((await c.shopList()).map(x => x.toLowerCase())) !== JSON.stringify(state.shops.map(s => s.address.toLowerCase())))
        throw new OperatorError('Reserved address does not contain the expected shops');
      state.contract = state.address; // Publish Agent 1's sync field only after the deployment is confirmed.
      saveJoint(file, state);
      log('Shops ready. Public deployment record saved.'); return state;
    }
    const c = await shopsAt(state.address, ctx.provider);
    if (command === 'open') {
      const shop = Number(v.shop), payment = BigInt(v.payment ?? 0);
      if (!Number.isInteger(shop) || shop < 1 || shop > 8 || payment < 1n || payment > await c.payments()) throw new OperatorError('Unknown shop or payment');
      const wallet = ctx.derived(shopStart + shop - 1);
      if (wallet.address.toLowerCase() !== state.shops[shop - 1].address.toLowerCase()) throw new OperatorError('Shop wallet differs from the deployment');
      const raw = await readShopWindow(ctx, c, state.address, payment, shop, hooks);
      const decoded = readPayment(raw);
      if (decoded.shop !== 0) throw new OperatorError('This part has the old tagged format; check the deployment');
      log(raw === 0n ? `This payment was not for shop ${shop}.` : `Payment ${payment}: UAH ${formatUnits(decoded.amount, 6)} for shop ${shop}.`);
      return;
    }
    if (state.pending) await durableWrite(ctx, state, file, 'pay-out', signer, {}, async () =>
      !!(await ctx.provider.getTransactionReceipt(state.transactions.at(-1)?.hash))?.logs.some(l => l.address.toLowerCase() === state.address.toLowerCase() && c.interface.parseLog(l)?.name === 'PaidOut'), hooks);
    const servers = local ? [ctx.provider] : historyServers();
    try {
      const history = await shopsHistory(ctx.provider, state, servers);
      if (history.count === history.watermark) { log('No new payments since the last pay-out.'); return; }
      const data = c.interface.encodeFunctionData('payOut');
      await durableWrite(ctx, state, file, 'pay-out', signer, { to: state.address, data }, async () => {
        const receipt = await ctx.provider.getTransactionReceipt(state.transactions.at(-1)?.hash);
        return !!receipt?.logs.some(l => l.address.toLowerCase() === state.address.toLowerCase() && c.interface.parseLog(l)?.name === 'PaidOut');
      }, hooks);
      log('All shops paid in one transaction.');
    } finally { if (!local) for (const p of servers) p.destroy(); }
  } finally { release(); await ctx.close?.(); ctx.provider.destroy(); }
}

/** Rehearsal only: encrypted signed transaction persisted before broadcast; never a public-network sender. */
export async function localShopPayment(ctx, file, state, familyNumberValue, nominal, shop, hooks: any = {}) {
  allowWrites('local', false);
  if (!ctx.local || BigInt(await ctx.provider.send('eth_chainId', [])) !== LOCAL_CHAIN) throw new OperatorError('Local rehearsal only');
  let entry = existsSync(file) ? loadJoint(file) : null;
  if (!entry) {
    const family = ctx.derived(familyStart + familyNumber(familyNumberValue) - 1);
    const head = await ctx.provider.getBlock('latest'); await reflected(ctx.provider, head.number);
    const input = await ctx.encrypt([{ type: 'euint64', value: hiddenPayment(nominal, shop) }], state.token, family.address);
    const raw = await family.signTransaction({ chainId: 31337, type: 0, nonce: await ctx.provider.getTransactionCount(family.address, 'pending'),
      to: state.token, data: tokenInterface.encodeFunctionData('confidentialTransferAndCall', [state.address, input.encryptedValues[0], input.inputProof, '0x']), gasLimit: cap, gasPrice: 0n });
    entry = { hash: keccak256(raw), raw }; saveJoint(file, entry);
  }
  let receipt = await ctx.provider.getTransactionReceipt(entry.hash);
  if (!receipt) {
    await ctx.provider.send('hardhat_setNextBlockBaseFeePerGas', ['0x0']);
    const tx = await ctx.provider.broadcastTransaction(entry.raw);
    receipt = await tx.wait();
    hooks.beforeRecord?.('payment', receipt);
  }
  if (receipt.status !== 1) throw new OperatorError('Local payment failed');
  await reflected(ctx.provider, receipt.blockNumber);
  return receipt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await shopsCommand().catch(e => { console.error(`FAIL: ${describe(e)}`); process.exitCode = 1; })
    .finally(() => process.stdout.write('', () => process.exit()));
}
