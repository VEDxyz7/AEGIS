import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Contract, ZeroHash, getAddress } from 'ethers';
import { blockTimes, eventsOf, programmeReceipts, readReceipts } from './history.ts';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, connect, historyServers, localRpc, protocol } from './networks.ts';
import { getAegis, OperatorError } from './runtime.ts';
import { getEnrolment, LOCAL_ACL, publicJoint } from './joint.ts';
import { jointReceipts } from './verify-joint.ts';
import { reflected } from './transactions.ts';

const tokenAbi = ['event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)'];
const aclAbi = ['function isAllowedForDecryption(bytes32) view returns(bool)'];
const zero = (handle: string) => handle === ZeroHash;

/** Optional openings may have been sent from the website, outside the operator's saved record. */
async function includeOpenings(ctx, record, aegis, en, receipts, servers, throughBlock: number) {
  const programme = await eventsOf(aegis, receipts),
    enrolment = await eventsOf(en, receipts);
  const acl = new Contract(ctx.local ? LOCAL_ACL : protocol.acl, aclAbi, ctx.provider);
  let missing = !zero(await en.shownHandle()) && !enrolment.some((e) => e.name === 'RepeatsOpened');
  for (let a = 0; a < 3; a++) {
    const report = await aegis.reportOf(a);
    if (
      !zero(report.spent) &&
      (await acl.isAllowedForDecryption(report.spent)) &&
      !programme.some((e) => e.name === 'ReportOpened' && e.args.agency === BigInt(a))
    )
      missing = true;
  }
  if (!missing) return receipts;
  const hashes = new Set<string>(receipts.map((r) => r.hash));
  const topics = [
    [aegis.interface.getEvent('ReportOpened').topicHash, en.interface.getEvent('RepeatsOpened').topicHash],
  ];
  for (let from = record.startBlock; from <= throughBlock; from += 5000) {
    const filter = {
      address: [record.address, record.enrolment],
      topics,
      fromBlock: from,
      toBlock: Math.min(throughBlock, from + 4999),
    };
    const lists = await Promise.all(servers.map((server) => server.getLogs(filter).catch(() => [])));
    for (const log of lists.flat()) hashes.add(log.transactionHash);
  }
  return readReceipts(servers, hashes);
}

/** Only approved public decryptions enter this object. Never open the underlying repeat count or any family record. */
async function jointFields(ctx, record, aegis, en, receipts) {
  const programme = await eventsOf(aegis, receipts),
    enrolment = await eventsOf(en, receipts);
  const registered = enrolment
    .filter((e) => e.name === 'Registered')
    .sort((a, b) => Number(a.args.entry - b.args.entry));
  const cards = Number(await en.entryCount());
  if (registered.length !== cards || registered.some((e, i) => e.args.entry !== BigInt(i)))
    throw new OperatorError('Incomplete public enrolment history. Nothing was saved.');
  let desks = 0;
  for (; desks < 255; desks++) {
    try {
      await en.desks(desks);
    } catch (error) {
      // Solidity's generated array getter can use an empty revert at its end. A network error is never an end marker.
      if (error.code === 'CALL_EXCEPTION' && (error.data === '0x' || error.data === '0x4e487b71' + '0'.repeat(62) + '32')) break;
      throw error;
    }
  }
  if (desks < 2) throw new OperatorError('Invalid public desk list');
  const cursor = enrolment.filter((e) => e.name === 'Compared').at(-1)?.args;
  const comparing = Number(cursor?.comparing ?? 0),
    against = Number(cursor?.against ?? 0);
  const comparisons = registered.reduce(
    (n, row, i) =>
      i > comparing
        ? n
        : n +
          registered.slice(0, i === comparing ? against : i).filter((earlier) => earlier.args.desk !== row.args.desk)
            .length,
    0
  );
  const acl = new Contract(ctx.local ? LOCAL_ACL : protocol.acl, aclAbi, ctx.provider);
  let repeats: number | null = null;
  const asked = enrolment.findLast((e) => e.name === 'RepeatsOpened');
  let shown = await en.shownHandle();
  if (asked) {
    await reflected(ctx.provider, asked.receipt.blockNumber, async () => {
      shown = await en.shownHandle();
      return !zero(shown) && (await acl.isAllowedForDecryption(shown));
    });
    repeats = Number((await publicJoint(ctx, [shown], ['uint32']))[0]);
  } else if (!zero(shown)) throw new OperatorError('The repeat opening event is unavailable. Nothing was saved.');
  const reports: any[] = [];
  for (let a = 0; a < 3; a++) {
    const opened = programme.findLast((e) => e.name === 'ReportOpened' && e.args.agency === BigInt(a));
    const report = await aegis.reportOf(a);
    if (!opened) {
      if (!zero(report.spent) && (await acl.isAllowedForDecryption(report.spent)))
        throw new OperatorError('A report opening event is unavailable. Nothing was saved.');
      reports.push(null);
      continue;
    }
    await reflected(
      ctx.provider,
      opened.receipt.blockNumber,
      async () => (await acl.isAllowedForDecryption(report.spent)) && (await acl.isAllowedForDecryption(report.people))
    );
    const [spent, people] = await publicJoint(ctx, [report.spent, report.people], ['uint64', 'uint64']);
    reports.push({ agency: a, spent: String(spent), people: String(people), transaction: opened.receipt.hash });
  }
  return { enrolment: { address: record.enrolment, desks, cards, comparisons, repeats }, reports };
}

export async function exportEvents(path: string, output?: string) {
  const record = JSON.parse(await readFile(path, 'utf8'));
  const name = record.programme ?? record.programmeName,
    joint = ['joint-small', 'joint'].includes(name);
  if (![97, 31337].includes(record.chainId) || !['main', 'small', 'joint-small', 'joint'].includes(name))
    throw new OperatorError('Unknown programme record');
  const startBlock = record.block ?? record.startBlock;
  if (!Number.isSafeInteger(startBlock) || startBlock < 0) throw new OperatorError('Missing programme start block');
  const address = getAddress(record.address),
    live = record.chainId === 97;
  const provider = live ? connect(bscRpc(), BSC_CHAIN) : connect(localRpc(), LOCAL_CHAIN);
  const servers = live ? historyServers() : [provider];
  let connection;
  try {
    if (Number(BigInt(await provider.send('eth_chainId', []))) !== record.chainId)
      throw new OperatorError('RPC returned the wrong chain');
    await reflected(provider, Math.max(startBlock, ...record.transactions.map((tx) => tx.block)));
    let throughBlock = await provider.getBlockNumber();
    const aegis = await getAegis(address, provider, joint ? 'AegisFair' : 'Aegis');
    const ctx: any = { local: !live, provider };
    const en = joint ? await getEnrolment(getAddress(record.enrolment), provider) : undefined;
    let receipts = joint
      ? await jointReceipts(ctx, record, aegis, en)
      : await programmeReceipts(record, aegis, servers);
    throughBlock = Math.max(throughBlock, ...receipts.map((r) => r.blockNumber));
    if (joint) {
      receipts = await includeOpenings(ctx, record, aegis, en, receipts, servers, throughBlock);
      if (!live) {
        const { network } = await import('hardhat');
        connection = await network.create({ network: 'localhost', override: { url: localRpc() } });
        ctx.helpers = connection.fhevm.helpers;
      }
    }
    receipts.sort((a, b) => a.blockNumber - b.blockNumber || a.index - b.index);
    const extra = joint ? await jointFields(ctx, record, aegis, en, receipts) : {};
    const programme = await eventsOf(aegis, receipts);
    const times = await blockTimes(
      servers,
      programme.map((event) => event.receipt)
    );
    const events = programme.map(({ name, args, inputs, receipt }) => ({
      name,
      args: Object.fromEntries(
        inputs.map((input, i) => [input.name, typeof args[i] === 'bigint' ? args[i].toString() : args[i]])
      ),
      block: receipt.blockNumber,
      hash: receipt.hash,
      time: times.get(receipt.blockNumber),
    }));
    // Public ciphertext references only. The export never requests family decryption.
    const token = await aegis.token();
    const families = new Map(
      events.filter((event) => event.name === 'Enrolled').map(({ args }) => [args.wallet, args.household])
    );
    const payments = (await eventsOf(new Contract(token, tokenAbi, provider), receipts))
      .filter(({ args }) => args.from === address && families.has(args.to))
      .map(({ args, receipt }) => ({ household: families.get(args.to), hash: receipt.hash, amount: args.amount }));
    if (payments.length !== events.filter((event) => event.name === 'Processed').length)
      throw new OperatorError('The payments do not match the programme events. Nothing was saved.');
    const dest = output ?? `../web/public/${live ? 'events' : 'test-events'}/${name}.json`;
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(
      dest,
      JSON.stringify(
        { chainId: record.chainId, address, token, startBlock, throughBlock, events, payments, ...extra },
        null,
        2
      ) + '\n'
    );
    return { eventCount: events.length, file: dest };
  } finally {
    await connection?.close();
    for (const server of new Set([provider, ...servers])) server.destroy();
  }
}
