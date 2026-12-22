import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { getAddress } from 'ethers';
import { BSC_CHAIN, LOCAL_CHAIN, bscLogsRpc, connect, localRpc } from './networks.ts';
import { getAegis, OperatorError } from './runtime.ts';
import { readLogRanges } from './log-ranges.ts';

export async function exportEvents(path: string, output?: string) {
  const record = JSON.parse(await readFile(path, 'utf8'));
  if (![97, 31337].includes(record.chainId) || !['main', 'small'].includes(record.programme)) throw new OperatorError('Unknown programme record');
  const address = getAddress(record.address);
  const provider = record.chainId === 97 ? connect(bscLogsRpc(), BSC_CHAIN, { batchMaxCount: 1 }) : connect(localRpc(), LOCAL_CHAIN);
  try {
    if (Number(BigInt(await provider.send('eth_chainId', []))) !== record.chainId) throw new OperatorError('Log RPC returned the wrong chain');
    const throughBlock = await provider.getBlockNumber();
    if (record.block > throughBlock) throw new OperatorError('The deployment start block is above the log RPC tip');
    const aegis = await getAegis(address, provider);
    const logs = await readLogRanges(record.block, throughBlock, (fromBlock, toBlock) => provider.getLogs({ address, fromBlock, toBlock }));
    const times = new Map<number, number>();
    const blocks = [...new Set(logs.map(log => log.blockNumber))];
    for (let i = 0; i < blocks.length; i += 5) {
      await Promise.all(blocks.slice(i, i + 5).map(async block => { times.set(block, (await provider.getBlock(block))!.timestamp); }));
    }
    const events = logs.flatMap(log => {
      const event = aegis.interface.parseLog(log);
      if (!event) return [];
      const args = Object.fromEntries(event.fragment.inputs.map(({ name }, i) => [name,
        typeof event.args[i] === 'bigint' ? event.args[i].toString() : event.args[i]]));
      return [{ name: event.name, args, block: log.blockNumber, hash: log.transactionHash, time: times.get(log.blockNumber) }];
    });
    // Only testnet activity belongs in the public folder that git tracks.
    const dest = output ?? `../web/public/${record.chainId === 97 ? 'events' : 'test-events'}/${record.programme}.json`;
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, JSON.stringify({ chainId: record.chainId, address, startBlock: record.block, throughBlock, events }, null, 2) + '\n');
    return { eventCount: events.length, file: dest };
  } finally { provider.destroy(); }
}
