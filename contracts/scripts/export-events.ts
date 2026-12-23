import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Contract, getAddress } from 'ethers';
import { blockTimes, eventsOf, programmeReceipts } from './history.ts';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, connect, historyServers, localRpc } from './networks.ts';
import { getAegis, OperatorError } from './runtime.ts';

const tokenAbi = ['event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)'];

export async function exportEvents(path: string, output?: string) {
  const record = JSON.parse(await readFile(path, 'utf8'));
  if (![97, 31337].includes(record.chainId) || !['main', 'small'].includes(record.programme)) throw new OperatorError('Unknown programme record');
  const address = getAddress(record.address);
  const live = record.chainId === 97;
  const provider = live ? connect(bscRpc(), BSC_CHAIN) : connect(localRpc(), LOCAL_CHAIN);
  const servers = live ? historyServers() : [provider];
  try {
    if (Number(BigInt(await provider.send('eth_chainId', []))) !== record.chainId) throw new OperatorError('RPC returned the wrong chain');
    const throughBlock = await provider.getBlockNumber();
    if (record.block > throughBlock) throw new OperatorError('The deployment start block is above the RPC tip');
    const aegis = await getAegis(address, provider);
    const receipts = await programmeReceipts(record, aegis, servers);
    const programme = await eventsOf(aegis, receipts);
    const times = await blockTimes(servers, programme.map(event => event.receipt));
    const events = programme.map(({ name, args, inputs, receipt }) => ({ name,
      args: Object.fromEntries(inputs.map((input, i) => [input.name, typeof args[i] === 'bigint' ? args[i].toString() : args[i]])),
      block: receipt.blockNumber, hash: receipt.hash, time: times.get(receipt.blockNumber) }));
    // The public, encrypted reference of every payment, so the site never needs an old receipt. Only the family can open the amount.
    const token = await aegis.token();
    const families = new Map(events.filter(event => event.name === 'Enrolled').map(({ args }) => [args.wallet, args.household]));
    const payments = (await eventsOf(new Contract(token, tokenAbi, provider), receipts)).filter(({ args }) => args.from === address && families.has(args.to))
      .map(({ args, receipt }) => ({ household: families.get(args.to), hash: receipt.hash, amount: args.amount }));
    if (payments.length !== events.filter(event => event.name === 'Processed').length) throw new OperatorError('The payments do not match the programme events. Nothing was saved.');
    // Only testnet activity belongs in the public folder that git tracks.
    const dest = output ?? `../web/public/${live ? 'events' : 'test-events'}/${record.programme}.json`;
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, JSON.stringify({ chainId: record.chainId, address, token, startBlock: record.block, throughBlock, events, payments }, null, 2) + '\n');
    return { eventCount: events.length, file: dest };
  } finally { for (const server of new Set([provider, ...servers])) server.destroy(); }
}
