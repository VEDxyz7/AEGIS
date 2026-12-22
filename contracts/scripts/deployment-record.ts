import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getAddress } from 'ethers';
import { OperatorError } from './runtime.ts';

export function publicRecord(path: string, chainId: number, programme: string, batchSize: number, address?: string) {
  const existing = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
  if (existing && (!address || existing.chainId !== chainId || existing.programme !== programme ||
    getAddress(existing.address) !== getAddress(address))) {
    throw new OperatorError('Deployment record already exists or belongs to another programme. Choose a new --record path.');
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
