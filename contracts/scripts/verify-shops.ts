import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { Contract } from 'ethers';
import { jointRead, jointRuntime, loadJoint, LOCAL_ACL } from './joint.ts';
import { protocol, historyServers } from './networks.ts';
import { familyNumber, familyStart, shopStart, strangerIndex, cashAgentIndex } from './wallets.ts';
import { OperatorError } from './runtime.ts';
import { attemptForbidden } from './verification.ts';
import { askAcl } from './verify-joint.ts';
import { readPayment } from './shopcode.ts';
import { shopsHistory, tokenInterface, validateShops, readShopWindow } from './shops.ts';
import { familyLedger, familyOpening, paymentFlows } from './shops-ledger.ts';
import { ShopCheck } from './shops-check.ts';

export const labels = ['One successful transaction, sent by the family itself', 'Family receipt names the expected shop',
  'Receipt, change and refund match the actual transfers', 'All eight shops open exactly their own part',
  'Forbidden roles are denied every private handle', 'No private handle is publicly decryptable',
  'Family balance fits all its payments and other transfers'];
/** Deliberately separate from the command producer. Expected values never come from its journal. */
export function assessShops(actual, expected) {
  const sameAddress = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
  return [actual.success && sameAddress(actual.from, expected.family) && sameAddress(actual.to, expected.token) && actual.oneCall,
    actual.positive && actual.chosen === expected.shop,
    actual.receipt === actual.sent && actual.change === BigInt(actual.chosen) && actual.refund === 0n
      && actual.net === actual.sent - actual.change - actual.refund && actual.net > 0n && actual.receipt === expected.receipt,
    actual.parts.length === 8 && actual.parts.every((value, i) => value === (i + 1 === expected.shop ? actual.net : 0n)),
    actual.denied === expected.denied, actual.publicHandles === expected.publicHandles,
    actual.ledgerChecked && actual.closing === expected.balance];
}

export async function verifyShops(args = process.argv.slice(2), hooks: any = {}) {
  const { values: v } = parseArgs({ args, options: { network: { type: 'string', default: 'testnet' }, record: { type: 'string' },
    payment: { type: 'string' }, family: { type: 'string' }, shop: { type: 'string' } } });
  if (!['local', 'testnet'].includes(v.network)) throw new OperatorError('Only local and testnet are supported');
  const family = familyNumber(v.family), shop = Number(v.shop), payment = BigInt(v.payment ?? 0);
  if (!Number.isInteger(shop) || shop < 1 || shop > 8 || payment < 1n) throw new OperatorError('Pass a valid shop and payment');
  // This only constructs signers for scoped private reads. It never calls a writer or sends a transaction.
  const log = hooks.log ?? console.log, check = new ShopCheck(hooks.beforeStep);
  const step = check.run.bind(check);
  let ctx, servers = [];
  try {
    ctx = await step('history', () => jointRuntime(v.network, true));
    servers = ctx.local ? [ctx.provider] : historyServers();
    const state = await step('history', async () => {
      const loaded = loadJoint(v.record ?? `deployments/${v.network}-shops.json`);
      validateShops(loaded, ctx.local ? 31337 : 97); return loaded;
    });
    const history = await step('history', () => shopsHistory(ctx.provider, state, servers));
    await step('history', async () => {
      if ((await history.c.token()).toLowerCase() !== state.token.toLowerCase() ||
        JSON.stringify((await history.c.shopList()).map(s => s.toLowerCase())) !== JSON.stringify(state.shops.map(s => s.address.toLowerCase())))
        throw new OperatorError('On-chain token or shops do not match the record');
    });
    const found = history.paid.find(x => x.event.args.payment === payment);
    if (!found) throw new OperatorError('Payment event not found in complete history');
    const receipt = found.receipt, transaction = await step('history', () => ctx.provider.getTransaction(receipt.hash));
    const wallet = ctx.derived(familyStart + family - 1), shops = Array.from({ length: 8 }, (_, i) => ctx.derived(shopStart + i));
    if (shops.some((s, i) => s.address.toLowerCase() !== state.shops[i].address.toLowerCase())) throw new OperatorError('Shop wallets differ from the record');
    const opening = await familyOpening(ctx, state, history, wallet, servers, step);
    check.confirmOlder = opening.confirm;
    const c = history.c, kept = await step('receipt', () => c.paymentOf(payment));
    const tokenLogs = receipt.logs.filter(l => l.address.toLowerCase() === state.token.toLowerCase())
      .map(l => { try { return tokenInterface.parseLog(l); } catch { return null; } }).filter(l => l?.name === 'ConfidentialTransfer');
    const flow = await step('transfers', async () => {
      const foundFlow = paymentFlows(state, wallet.address, receipt, found.index);
      if (foundFlow.length !== 3) throw new OperatorError('Incomplete payment transfer evidence');
      return foundFlow;
    });
    const decoded = transaction ? tokenInterface.parseTransaction({ data: transaction.data }) : null;
    const raw = (await step('receipt', () => jointRead(ctx, wallet, [{ handle: kept.paid, contract: state.address }]), true))[0];
    const amounts = await step('transfers', () => jointRead(ctx, wallet,
      flow.map(l => ({ handle: l.amount, contract: state.token }))), true);
    const partHandles = await step('shop parts', () => Promise.all(shops.map((_, i) => c.partOf(payment, i + 1))));
    const totals = await step('shop parts', () => Promise.all(shops.map((_, i) => c.totalOf(i + 1))));
    const parts: bigint[] = [];
    for (let i = 0; i < 8; i++) parts.push(await step('shop parts', () => readShopWindow(ctx, c, state.address, payment, i + 1), true));
    const ledger = await familyLedger(ctx, state, history, wallet, servers, { opening, check: step });
    const acl = new Contract(ctx.local ? LOCAL_ACL : protocol.acl, [
      'function persistAllowed(bytes32,address) view returns(bool)', 'function isAllowedForDecryption(bytes32) view returns(bool)'], ctx.provider);
    // Every prohibited role/value pair is checked on chain. An actual decryption refusal is also required for every role.
    const pairs: unknown[][] = [], probes: { who: any; items: any[] }[] = [];
    const outsiders = [...ctx.agencies, ctx.auditor, ctx.derived(strangerIndex), ctx.derived(cashAgentIndex), ctx.derived(familyStart + (family % 50))];
    for (const who of [...outsiders, ...shops]) {
      const forbidden = [{ handle: kept.paid, contract: state.address },
        ...[...flow.map(l => l.amount), ...ledger.balanceHandles].map(handle => ({ handle, contract: state.token }))];
      for (let i = 0; i < 8; i++) if (who.address !== shops[i].address) forbidden.push(
        { handle: partHandles[i], contract: state.address }, { handle: totals[i], contract: state.address });
      // A family owns its receipt, but no shop's part or aggregate.
      for (const item of forbidden) pairs.push([item.handle, who.address]);
      probes.push({ who, items: [forbidden[0]] });
    }
    for (let i = 0; i < 8; i++) pairs.push([partHandles[i], wallet.address], [totals[i], wallet.address]);
    const rights = await step('refusals', () => askAcl(ctx, acl, 'persistAllowed', pairs));
    let realDenials = true;
    const forbiddenRead = hooks.forbiddenRead ?? ((who, items) => jointRead(ctx, who, items));
    for (const probe of probes) {
      const result = await step('refusals', () => attemptForbidden(() => forbiddenRead(probe.who, probe.items)));
      if (result === 'unverified') await step('refusals', async () => { throw new OperatorError('Refusal could not be confirmed'); });
      if (result === 'opened') realDenials = false;
    }
    const handles = [kept.paid, ...partHandles, ...totals, ...flow.map(l => l.amount), ...ledger.balanceHandles];
    const publicRights = await step('refusals', () => askAcl(ctx, acl, 'isAllowedForDecryption', handles.map(h => [h])));
    const actual = {
      success: receipt.status === 1, from: receipt.from, to: receipt.to,
      oneCall: tokenLogs.length === 3 && flow.length === 3 && !!decoded && decoded.name === 'confidentialTransferAndCall' && decoded.args[0].toLowerCase() === state.address.toLowerCase()
        && decoded.args[3] === '0x' && found.event.args.from === wallet.address && kept.from === wallet.address
        && history.paid.filter(x => x.receipt.hash === receipt.hash).length === 1,
      positive: raw > 0n, chosen: readPayment(raw).shop, receipt: raw, sent: amounts[0], change: amounts[1], refund: amounts[2],
      net: amounts[0] - amounts[1] - amounts[2], parts,
      denied: rights.every(v => !v) && realDenials, publicHandles: publicRights.some(Boolean),
      closing: ledger.closing, ledgerChecked: ledger.checked,
    };
    const expected = { family: wallet.address, token: state.token, shop, receipt: amounts[0], denied: true, publicHandles: false, balance: ledger.expected };
    const checks = assessShops(actual, hooks.expected ? hooks.expected(expected) : expected);
    checks.forEach((ok, i) => log(`${labels[i]}: ${ok ? 'PASS' : 'FAIL'}`));
    return checks.every(Boolean);
  } catch (error) {
    log(check.message(error));
    return false;
  } finally {
    if (!ctx?.local) for (const p of servers) p.destroy();
    await ctx?.close?.(); ctx?.provider.destroy();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await verifyShops().then(ok => { if (!ok) process.exitCode = 1; }).catch(() => {
    console.error('Verification history: FAIL (configuration or network unavailable).'); process.exitCode = 1;
  }).finally(() => process.stdout.write('', () => process.exit()));
