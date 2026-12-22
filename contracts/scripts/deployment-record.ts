import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getAddress } from 'ethers';
import { OperatorError } from './runtime.ts';

export function publicRecord(path: string, chainId: number, programme: string, batchSize: number, address?: string) {
  const existing = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
  if (existing && (!address || existing.chainId !== chainId || existing.programme !== programme ||
    getAddress(existing.address) !== getAddress(address))) {
    throw new OperatorError('Deployment record already exists or belongs to another programme. ' +
      'Continue it with full --resume, or choose a new --record path.');
  }
  if (!existing && address) throw new OperatorError('Recovery requires the existing public deployment record.');
  const data = existing ?? { chainId, programme, batchSize, address: undefined, block: undefined, transactions: [] };
  mkdirSync(dirname(path), { recursive: true });
  return (stage: string, receipt) => {
    if (stage === 'deploy') {
      data.address = receipt.contractAddress;
      data.block = receipt.blockNumber;
    }
    if (!data.transactions.some(tx => tx.hash === receipt.hash)) {
      data.transactions.push({ stage, hash: receipt.hash, block: receipt.blockNumber });
    }
    if (data.address) {
      const tmp = `${path}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
      renameSync(tmp, path);
    }
  };
}

const pendingPath = (path: string) => `${path}.pending`;

/** Remember a deployment as soon as it is sent, so an interruption cannot lose the contract. */
export function savePending(path: string, hash: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(pendingPath(path), hash + '\n');
}
export const hasPending = (path: string) => existsSync(pendingPath(path));
export const clearPending = (path: string) => rmSync(pendingPath(path), { force: true });

/** Find the programme to resume, adopting a deployment whose receipt was never saved. */
export async function findSaved(path: string, chainId: number, programme: string, batchSize: number, provider) {
  if (!existsSync(path) && hasPending(path)) {
    const hash = readFileSync(pendingPath(path), 'utf8').trim();
    const receipt = await provider.waitForTransaction(hash, 1, 60_000).catch(() => null);
    if (receipt?.status === 0) {
      clearPending(path);
      throw new OperatorError(`Transaction reverted: ${hash}. The programme was never deployed. Run full without --resume.`);
    }
    if (!receipt) throw new OperatorError(`Network timeout: deployment ${hash} is not confirmed yet. Wait a minute and use --resume again.`);
    publicRecord(path, chainId, programme, batchSize)('deploy', receipt);
  }
  if (!existsSync(path)) throw new OperatorError('No saved programme to resume. Run full without --resume first.');
  clearPending(path);
  const saved = JSON.parse(readFileSync(path, 'utf8'));
  if (saved.chainId !== chainId || saved.programme !== programme) throw new OperatorError('The saved record belongs to another programme or network');
  return { address: getAddress(saved.address), sinceBlock: Math.max(saved.block, ...saved.transactions.map(tx => tx.block)) };
}
