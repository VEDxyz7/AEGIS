import { Contract, ZeroHash, zeroPadValue } from 'ethers';
import { jointRead } from './joint.ts';
import { blockTimes } from './history.ts';
import { OperatorError } from './runtime.ts';
import { tokenInterface } from './shops.ts';

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
/** Public transfer order around a Paid event: incoming, change before Paid, then the token's own refund. */
export function paymentFlows(state, family, receipt, paidIndex) {
  const flow = receipt.logs.filter(l => same(l.address, state.token)).flatMap(log => {
    try {
      const event = tokenInterface.parseLog(log);
      return event?.name === 'ConfidentialTransfer' ? [{ ...event.args.toObject(), index: log.index }] : [];
    } catch { return []; }
  });
  const sent = flow.findLast(l => l.index < paidIndex && same(l.from, family) && same(l.to, state.address));
  const change = sent && flow.find(l => l.index > sent.index && l.index < paidIndex && same(l.from, state.address) && same(l.to, family));
  const refund = flow.find(l => l.index > paidIndex && same(l.from, state.address) && same(l.to, family));
  if (!sent || !change || !refund || flow.filter(l => l.index >= sent.index && l.index <= refund.index).length !== 3) return [];
  return [sent, change, refund];
}

/** Snapshot plus complete public log queries; every private value is opened as the family and stays in memory. */
export async function familyLedger(ctx, state, history, wallet, servers) {
  const at = wallet.address, first = state.startBlock, last = history.head.number;
  const token = new Contract(state.token, tokenInterface, ctx.provider);
  const historical = async block => {
    for (const server of servers) {
      try { return await token.connect(server).confidentialBalanceOf(at, { blockTag: block }); } catch {}
    }
    throw new OperatorError('Historical family balance unavailable');
  };
  const [openingHandle, closingHandle] = await Promise.all([historical(Math.max(0, first - 1)), historical(last)]);
  const logs = new Map<string, any>();
  const add = log => {
    if (!same(log.address, state.token) || log.blockNumber < first || log.blockNumber > last) return;
    try {
      const event = tokenInterface.parseLog(log);
      if (event?.name === 'ConfidentialTransfer' && (same(event.args.from, at) || same(event.args.to, at)))
        logs.set(`${log.transactionHash}:${log.index}`, { ...event.args.toObject(), handle: event.args.amount });
    } catch {}
  };
  for (const receipt of history.receipts) receipt.logs.forEach(add);
  const signature = tokenInterface.getEvent('ConfidentialTransfer').topicHash, addressTopic = zeroPadValue(at, 32);
  for (let from = first; from <= last; from += 5000) {
    for (const topics of [[signature, addressTopic], [signature, null, addressTopic]]) {
      const answers = await Promise.allSettled(servers.map(server => server.getLogs({ address: state.token,
        fromBlock: from, toBlock: Math.min(last, from + 4999), topics })));
      if (!answers.some(r => r.status === 'fulfilled')) throw new OperatorError('Family transfer history unavailable');
      for (const answer of answers) if (answer.status === 'fulfilled') answer.value.forEach(add);
    }
  }
  const own = history.paid.filter(p => same(p.event.args.from, at));
  const records = await Promise.all(own.map(p => history.c.paymentOf(p.event.args.payment, { blockTag: last })));
  const items: { handle: string; contract: string }[] = [];
  const put = (handle, contract) => {
    if (handle !== ZeroHash && !items.some(i => i.handle === handle && same(i.contract, contract))) items.push({ handle, contract });
  };
  for (const h of [openingHandle, closingHandle, ...[...logs.values()].map(l => l.handle)]) put(h, state.token);
  records.forEach(r => put(r.paid, state.address));
  const opened = new Map<string, bigint>();
  for (let from = 0; from < items.length; from += 100) {
    const group = items.slice(from, from + 100), values = await jointRead(ctx, wallet, group);
    group.forEach((item, i) => opened.set(`${item.contract.toLowerCase()}:${item.handle}`, values[i]));
  }
  const value = (handle, contract = state.token) => handle === ZeroHash ? 0n : opened.get(`${contract.toLowerCase()}:${handle}`);
  let expected = value(openingHandle);
  for (const log of logs.values()) {
    if (same(log.to, at)) expected += value(log.handle);
    if (same(log.from, at)) expected -= value(log.handle);
  }
  const times = await blockTimes(servers, own.map(p => p.receipt));
  let previous = 0n, checked = true;
  for (const [i, p] of own.entries()) {
    const record = records[i], raw = value(record.paid, state.address), flow = paymentFlows(state, at, p.receipt, p.index);
    const amounts = flow.map(l => value(l.amount));
    const tag = raw & 15n;
    checked &&= same(record.from, at) && record.previous === previous && record.time === BigInt(times.get(p.receipt.blockNumber))
      && amounts.length === 3 && amounts.every(a => a !== undefined)
      && (raw === 0n ? amounts[1] === 0n && amounts[2] === amounts[0] : amounts[0] === raw && amounts[1] === tag && amounts[2] === 0n);
    previous = p.event.args.payment;
  }
  checked &&= await history.c.lastPaymentOf(at, { blockTag: last }) === previous;
  return { closing: value(closingHandle), expected, checked, balanceHandles: [openingHandle, closingHandle].filter(h => h !== ZeroHash) };
}
