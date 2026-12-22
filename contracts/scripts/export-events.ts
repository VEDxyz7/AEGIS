import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { JsonRpcProvider, getAddress } from 'ethers';
import { bscLogsRpc, localRpc } from './networks.ts';
import { getAegis, OperatorError } from './runtime.ts';
import { readLogRanges } from './log-ranges.ts';

export async function exportEvents(path: string, output?: string) {
  const record = JSON.parse(await readFile(path, 'utf8'));
  if (![97, 31337].includes(record.chainId) || !['main', 'small'].includes(record.programme)) throw new OperatorError('Unknown programme record');
  const address = getAddress(record.address);
  const provider = new JsonRpcProvider(record.chainId === 97 ? bscLogsRpc() : localRpc(), undefined, { batchMaxCount: 1 });
  try {
    if (Number(BigInt(await provider.send('eth_chainId', []))) !== record.chainId) throw new OperatorError('Log RPC returned the wrong chain');
    const throughBlock = await provider.getBlockNumber();
    if (record.block > throughBlock) throw new OperatorError('The deployment start block is above the log RPC tip');
    const aegis = await getAegis(address, provider);
    const logs = await readLogRanges(record.block, throughBlock, (fromBlock, toBlock) => provider.getLogs({ address, fromBlock, toBlock }));
    const events = logs.flatMap(log => {
      const event = aegis.interface.parseLog(log);
      if (!event) return [];
      const args = Object.fromEntries(event.fragment.inputs.map(({ name }, i) => [name,
        typeof event.args[i] === 'bigint' ? event.args[i].toString() : event.args[i]]));
      return [{ name: event.name, args, block: log.blockNumber, hash: log.transactionHash }];
    });
    const dest = output ?? `../web/public/events/${record.programme}.json`;
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, JSON.stringify({ chainId: record.chainId, address, startBlock: record.block, throughBlock, events }, null, 2) + '\n');
    return { eventCount: events.length, file: dest };
  } finally { provider.destroy(); }
}
