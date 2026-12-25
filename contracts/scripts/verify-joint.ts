import { setTimeout as wait } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { Contract, ZeroHash } from 'ethers';
import { expectedJoint, type JointDemo } from './programmes.ts';
import { artifact, getAegis } from './runtime.ts';
import { BSC_CHAIN, historyServers, protocol } from './networks.ts';
import { eventsOf, programmeReceipts, readReceipts } from './history.ts';
import { attemptForbidden, gasVerdict } from './verification.ts';
import { describe } from './transactions.ts';
import { strangerIndex } from './wallets.ts';
import { getEnrolment, jointCommand, jointRead, LOCAL_ACL, publicJoint } from './joint.ts';

async function grouped<T, R>(values: T[], work: (value: T) => Promise<R>, size = 20, each = (_done: number) => {}) {
  const result: R[] = [];
  for (let i = 0; i < values.length; i += size) {
    result.push(...(await Promise.all(values.slice(i, i + size).map(work))));
    each(result.length);
  }
  return result;
}
/** What went wrong, in the words of the library. Addresses, hidden values and longer numbers are left out, because they could be private. */
export function reason(error, depth = 0): string {
  if (!error || depth > 3) return '';
  const words = String(error.shortMessage ?? error.message ?? error)
    .split('\n')[0]
    .replace(/0x[0-9a-fA-F]{6,}/g, '0x…')
    .replace(/\d[\d,.]{3,}/g, '…')
    .slice(0, 160);
  const cause = reason(error.cause, depth + 1);
  return `${error.name ?? 'Error'}: ${words}${cause && ` (${cause})`}`;
}
/** One lost answer must not spoil a long check, so ask up to six times, for about a minute and a half. The last failure still counts. */
export async function steady<T>(work: () => Promise<T>, pause = 3000, log = (_line: string) => {}): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await work();
    } catch (error) {
      if (tries === 6) throw error;
      log(`No answer yet, try ${tries} of 6. ${reason(error)}`);
      await wait(pause * 2 ** (tries - 1));
    }
  }
}
// The standard Multicall3 contract. Public BNB servers limit the number of calls, and a large programme needs thousands.
const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11';
/** The same yes-or-no question about many handles. On testnet, 500 travel in one call. */
export async function askAcl(ctx, acl, question: string, list: unknown[][]): Promise<boolean[]> {
  if (ctx.local) return grouped(list, (args) => acl[question](...args), 50);
  const multicall = new Contract(
    MULTICALL,
    [
      'function aggregate3((address target,bool allowFailure,bytes callData)[] calls) view returns ((bool success,bytes returnData)[])',
    ],
    ctx.provider
  );
  const result: boolean[] = [];
  for (let i = 0; i < list.length; i += 500) {
    const calls = list.slice(i, i + 500).map((args) => ({
      target: acl.target,
      allowFailure: false,
      callData: acl.interface.encodeFunctionData(question, args),
    }));
    for (const { returnData } of await steady(() => multicall.aggregate3(calls)))
      result.push(acl.interface.decodeFunctionResult(question, returnData)[0]);
  }
  return result;
}
/** Includes receipts omitted by an interruption. Server silence is never accepted as evidence of completeness. */
export async function jointReceipts(ctx, state, aegis, en) {
  if (ctx.local) {
    const end = Number(BigInt(await ctx.provider.send('eth_blockNumber', [])));
    const hashes = (
      await grouped(
        Array.from({ length: end - state.startBlock }, (_, i) => state.startBlock + i + 1),
        (n) => ctx.provider.send('eth_getBlockByNumber', [`0x${n.toString(16)}`, false])
      )
    ).flatMap((b) => b.transactions);
    return readReceipts([ctx.provider], hashes);
  }
  const servers = historyServers();
  try {
    const base = await programmeReceipts(
      { programme: 'main', block: state.startBlock, transactions: state.transactions },
      aegis,
      servers
    );
    const hashes = new Set<string>(base.map((r) => r.hash)),
      last = await ctx.provider.getBlockNumber();
    for (let from = state.startBlock; from <= last; from += 5000) {
      const filter = { address: state.enrolment, fromBlock: from, toBlock: Math.min(last, from + 4999) };
      const lists = await Promise.all(servers.map((s) => s.getLogs(filter).catch(() => [])));
      for (const event of lists.flat()) hashes.add(event.transactionHash);
    }
    const receipts = await readReceipts(servers, hashes);
    const registered = (await eventsOf(en, receipts)).filter((e) => e.name === 'Registered');
    if (registered.length !== Number(await en.entryCount())) throw Error('Incomplete enrolment history');
    return receipts;
  } finally {
    for (const s of servers) s.destroy();
  }
}

export type JointEvidence = {
  actual: Record<string, unknown>;
  expected: Record<string, unknown>;
  metrics: any;
  gasStatus: string;
};
/** Private evidence stays in memory. Neither this function nor its caller persists it. */
export async function collectJointEvidence(ctx, state, demo: JointDemo, log = (_line: string) => {}): Promise<JointEvidence> {
  const want = expectedJoint(demo),
    aegis = await getAegis(state.address, ctx.provider, 'AegisFair'),
    en = await getEnrolment(state.enrolment, ctx.provider);
  const token = new Contract(await aegis.token(), (await artifact('MockCUSD')).abi, ctx.provider),
    asset = await token.getAddress();
  const acl = new Contract(
    ctx.local ? LOCAL_ACL : protocol.acl,
    [
      'function persistAllowed(bytes32,address) view returns(bool)',
      'function isAllowedForDecryption(bytes32) view returns(bool)',
    ],
    ctx.provider
  );
  const receipts = await jointReceipts(ctx, state, aegis, en),
    pe = await eventsOf(aegis, receipts),
    ee = await eventsOf(en, receipts),
    te = await eventsOf(token, receipts);
  const actual: Record<string, unknown> = {},
    expected: Record<string, unknown> = {};
  const put = (label, value, correct) => {
    actual[label] = value;
    expected[label] = correct;
  };
  const read = (who, items) => steady(() => jointRead(ctx, who, items), ctx.local ? 50 : 3000, log);
  const entries = await grouped(
    demo.rows.map((_, i) => i),
    (i) => en.entryOf(i)
  );
  const familyHandles = await grouped(
    demo.rows.map((_, i) => i),
    async (i) => ({
      size: await aegis.householdSizeOf(i),
      limit: await aegis.limitOf(i),
      total: await aegis.receivedOf(i),
      coverage: await Promise.all([0, 1, 2].map((a) => aegis.coverageOf(i, a))),
    })
  );
  const transferCounts = Array.from({ length: 3 }, () => demo.rows.map(() => 0));
  const paid = demo.rows.map(() => [] as { agency: number; handle: string }[]);
  for (const receipt of receipts) {
    const processed = pe.filter((e) => e.name === 'Processed' && e.receipt.hash === receipt.hash);
    if (!processed.length) continue;
    const transfers = te.filter(
      (e) => e.name === 'ConfidentialTransfer' && e.args.from === state.address && e.receipt.hash === receipt.hash
    );
    if (transfers.length !== processed.length) throw Error('Payment event and transfer count differ');
    for (let j = 0; j < processed.length; j++) {
      const i = Number(processed[j].args.household),
        agency = Number(processed[j].args.agency),
        { to, amount } = transfers[j].args;
      if (i >= demo.rows.length || to !== ctx.card(i).address) throw Error('Unexpected family transfer');
      transferCounts[agency][i]++;
      paid[i].push({ agency, handle: amount });
    }
  }
  // Each card opens its record and all its payments in one request. One request for each payment would take an hour on testnet.
  const payments = Array.from({ length: 3 }, () => demo.rows.map(() => 0n));
  const own = await grouped(
    demo.rows.map((_, i) => i),
    async (i) => {
      const { size, limit, total } = familyHandles[i];
      const [openSize, openLimit, openTotal, ...sent] = await read(ctx.card(i), [
        ...[size, limit, total].map((handle) => ({ handle, contract: state.address })),
        ...paid[i].map(({ handle }) => ({ handle, contract: asset })),
      ]);
      sent.forEach((value, k) => (payments[paid[i][k].agency][i] += value));
      return [openSize, openLimit, openTotal];
    },
    5,
    (done) => log(`Cards read: ${done} of ${demo.rows.length}`)
  );
  put(
    'Card sizes, limits and totals',
    own,
    want.sizes.map((size, i) => [BigInt(Math.min(size, 10)), BigInt(Math.min(size, 10)) * demo.limit, want.families[i]])
  );
  put('Token transfers', payments, want.payments);
  const refunds: bigint[] = [],
    reports: bigint[][] = [],
    counts: bigint[][] = [];
  const reportHandles: any[] = [];
  for (let a = 0; a < 3; a++) {
    const settled = pe.filter((e) => e.name === 'Settled' && Number(e.args.agency) === a);
    if (settled.length !== 1) throw Error('Agency is not settled exactly once');
    const refund = te.filter(
      (e) =>
        e.name === 'ConfidentialTransfer' &&
        e.args.from === state.address &&
        e.args.to === ctx.agencies[a].address &&
        e.receipt.hash === settled[0].receipt.hash
    );
    if (refund.length !== 1) throw Error('Refund transfer missing');
    refunds.push((await read(ctx.agencies[a], [{ handle: refund[0].args.amount, contract: asset }]))[0]);
    const report = await aegis.reportOf(a),
      round = await aegis.roundOf(a);
    reportHandles.push(report);
    reports.push(
      await read(ctx.agencies[a], [
        { handle: report.spent, contract: state.address },
        { handle: report.people, contract: state.address },
      ])
    );
    counts.push(
      await read(ctx.auditor, [
        { handle: round.full, contract: state.address },
        { handle: round.reduced, contract: state.address },
        { handle: round.left, contract: state.address },
      ])
    );
  }
  put(
    'Agency refunds',
    refunds,
    want.agencies.map((a) => a.refund)
  );
  put(
    'Agency reports',
    reports,
    want.agencies.map((a) => (a.full >= demo.minGroup && a.shared >= demo.minGroup ? [a.cost, a.people] : [0n, 0n]))
  );
  put(
    'Auditor groups and held amounts',
    counts,
    want.agencies.map((a) => [BigInt(a.full), BigInt(a.shared), a.deposit - a.cost - a.refund])
  );
  const swept = pe.filter((e) => e.name === 'Swept');
  const treasury = te.filter(
    (e) =>
      e.name === 'ConfidentialTransfer' &&
      e.args.from === state.address &&
      e.args.to === ctx.treasuryAddress &&
      swept.some((s) => s.receipt.hash === e.receipt.hash)
  );
  put(
    'Treasury transfer',
    treasury.length === 1
      ? (await read(ctx.treasury, [{ handle: treasury[0].args.amount, contract: asset }]))[0]
      : -1n,
    want.treasury
  );
  put(
    'Repeat count',
    (await read(ctx.auditor, [{ handle: await en.repeatsHandle(), contract: state.enrolment }]))[0],
    BigInt(want.repeats)
  );

  const forbidden = entries.map((entry, i) => [
    ...[entry.tag, entry.size, entry.cover, entry.repeated].map((handle) => ({ handle, contract: state.enrolment })),
    ...[familyHandles[i].size, familyHandles[i].limit, familyHandles[i].total, ...familyHandles[i].coverage].map(
      (handle) => ({ handle, contract: state.address })
    ),
    ...paid[i].map(({ handle }) => ({ handle, contract: asset })),
  ]);
  // Every desk and every agency is checked, not only the first one.
  const stranger = ctx.derived(strangerIndex);
  const roles: [string, (i: number) => any[]][] = [
    ['Desk', () => ctx.desks],
    ['Agency', () => ctx.agencies],
    ['Other family', (i) => [ctx.card((i + 1) % demo.rows.length)]],
    ['Auditor', () => [ctx.auditor]],
    ['Stranger', () => [stranger]],
  ];
  for (const [label, who] of roles) {
    const rights = await askAcl(
      ctx,
      acl,
      'persistAllowed',
      forbidden.flatMap((items, i) => items.flatMap(({ handle }) => who(i).map(({ address }) => [handle, address])))
    );
    // Silence is not a refusal, so ask again until there is a real answer.
    let probe = await attemptForbidden(() => jointRead(ctx, who(0)[0], forbidden[0]));
    for (let tries = 1; probe === 'unverified' && tries < 5; tries++) {
      await wait((ctx.local ? 50 : 3000) * tries);
      probe = await attemptForbidden(() => jointRead(ctx, who(0)[0], forbidden[0]));
    }
    put(
      `${label} denied private family and entry records`,
      { aclDenied: rights.every((v) => !v), probe },
      { aclDenied: true, probe: 'refused' }
    );
  }
  const publicRights = await askAcl(
    ctx,
    acl,
    'isAllowedForDecryption',
    forbidden.flatMap((items) => items.map(({ handle }) => [handle]))
  );
  put(
    'Family and entry records stay nonpublic',
    publicRights.every((v) => !v),
    true
  );
  const openReports = [];
  for (let a = 0; a < 3; a++) {
    const allowed = await Promise.all(
      [reportHandles[a].spent, reportHandles[a].people].map((h) => acl.isAllowedForDecryption(h))
    );
    const asked = pe.some((e) => e.name === 'ReportOpened' && Number(e.args.agency) === a);
    openReports.push(allowed.every((v) => v === asked));
    if (asked)
      openReports[a] &&= isDeepStrictEqual(
        await steady(() => publicJoint(ctx, [reportHandles[a].spent, reportHandles[a].people], ['uint64', 'uint64'])),
        reports[a]
      );
  }
  const shown = await en.shownHandle(),
    asked = ee.some((e) => e.name === 'RepeatsOpened');
  let repeatsChoice = shown === ZeroHash ? !asked : (await acl.isAllowedForDecryption(shown)) === asked;
  if (asked)
    repeatsChoice &&= (await steady(() => publicJoint(ctx, [shown], ['uint32'])))[0] === BigInt(want.repeats >= 5 ? want.repeats : 0);
  put('Public totals follow authorised choice', [...openReports, repeatsChoice], [true, true, true, true]);
  const steps = demo.rows.map((row, i) => [
    ee.filter(
      (e) =>
        e.name === 'Registered' &&
        Number(e.args.entry) === i &&
        Number(e.args.desk) === row.desk &&
        e.args.wallet === ctx.card(i).address
    ).length,
    pe.filter((e) => e.name === 'Enrolled' && Number(e.args.household) === i && e.args.wallet === ctx.card(i).address)
      .length,
    ...[0, 1, 2].map(
      (a) =>
        pe.filter((e) => e.name === 'Processed' && Number(e.args.household) === i && Number(e.args.agency) === a).length
    ),
    ...transferCounts.map((row) => row[i]),
  ]);
  put(
    'Identical public steps for every card',
    steps,
    demo.rows.map(() => [1, 1, 1, 1, 1, 1, 1, 1])
  );
  put(
    'Completed public progress',
    [
      await en.entryCount(),
      await en.sent(),
      await en.comparing(),
      await aegis.householdCount(),
      await aegis.locked(),
      await aegis.swept(),
    ],
    [BigInt(demo.rows.length), BigInt(demo.rows.length), BigInt(demo.rows.length), BigInt(demo.rows.length), true, true]
  );
  let gasStatus = 'not tested on local mock';
  if (!ctx.local) {
    const processed = pe.filter((e) => e.name === 'Processed'),
      together = new Map<string, number>();
    for (const { receipt } of processed) together.set(receipt.hash, (together.get(receipt.hash) ?? 0) + 1);
    // The first and last card of a round cost a little more or less for everyone, so they are left out.
    const single = processed.filter(
      ({ receipt, args }) =>
        together.get(receipt.hash) === 1 && ![0, demo.rows.length - 1].includes(Number(args.household))
    );
    if (!single.length) gasStatus = 'not measured, because payments were made in groups. Use pay --batch 1 to measure it';
    else {
      const comparisons = [0, 1, 2].map((a) => {
        const gas = [[], []] as bigint[][];
        for (const { receipt, args } of single) {
          const i = Number(args.household);
          if (Number(args.agency) === a) gas[Number(want.sizes[i] > 0 && want.coverage[i][a])].push(receipt.gasUsed);
        }
        return gasVerdict('main', gas[1], gas[0]).ok;
      });
      put('Live single-payment gas privacy', comparisons, [true, true, true]);
      gasStatus = 'checked on testnet';
    }
  }
  const gasTotal = receipts.reduce((n, r) => n + r.gasUsed, 0n),
    maxGas = receipts.reduce((n, r) => (r.gasUsed > n ? r.gasUsed : n), 0n);
  const hcu = ctx.local
    ? await grouped(receipts, async (r) => ctx.computeHcu(r.hash).catch(() => ({ globalHCU: 0, maxHCUDepth: 0 })), 5)
    : [];
  const metrics = {
    transactions: receipts.length,
    totalGas: String(gasTotal),
    maxGas: String(maxGas),
    maxHcu: hcu.reduce((n, r) => Math.max(n, r.globalHCU), 0),
    maxDepthHcu: hcu.reduce((n, r) => Math.max(n, r.maxHCUDepth), 0),
    actualFeesWei: String(receipts.reduce((n, r) => n + r.gasUsed * r.gasPrice, 0n)),
  };
  return { actual, expected, metrics, gasStatus };
}
export function assessJoint(actual: Record<string, unknown>, expected: Record<string, unknown>, log = console.log) {
  let ok = true;
  for (const label of Object.keys(expected)) {
    const same = isDeepStrictEqual(actual[label], expected[label]);
    log(`${label}: ${same ? 'PASS' : 'FAIL'}`);
    ok &&= same;
  }
  return ok;
}
export async function verifyJoint(
  ctx,
  state,
  demo: JointDemo,
  { log = console.log, evidence = undefined as JointEvidence | undefined } = {}
) {
  try {
    const found = evidence ?? (await collectJointEvidence(ctx, state, demo, log));
    const ok = assessJoint(found.actual, found.expected, log);
    log(`Gas of single payments: ${found.gasStatus}.`);
    return { ok, metrics: found.metrics, gasStatus: found.gasStatus };
  } catch (error) {
    log(`The check could not finish. ${describe(error)}`);
    log(`Reason: ${reason(error)}`);
    log('Joint verification complete: FAIL');
    return { ok: false, metrics: undefined, gasStatus: 'unverified' };
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  jointCommand(['verify', ...process.argv.slice(2)])
    .catch(() => {
      console.error('Joint verification complete: FAIL');
      process.exitCode = 1;
    })
    .finally(() => process.stdout.write('', () => process.exit()));
