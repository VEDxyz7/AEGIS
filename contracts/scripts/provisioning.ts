import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Transaction, type TransactionRequest } from 'ethers';
import { GAS_LIMIT } from './keeper.ts';
import { OperatorError } from './runtime.ts';

type Intent = { nonce: number; gasPrice: string; hash: string };
type Step = { stage: string; transaction: TransactionRequest };

function claim(path: string) {
  try { writeFileSync(path, String(process.pid), { flag: 'wx' }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const pid = Number(readFileSync(path, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new OperatorError('Unable to identify the provisioning lock owner');
    try { process.kill(pid, 0); }
    catch (failure) {
      if ((failure as NodeJS.ErrnoException).code !== 'ESRCH') throw failure;
      unlinkSync(path);
      writeFileSync(path, String(process.pid), { flag: 'wx' });
      return;
    }
    throw new OperatorError('This agency is already provisioning this programme');
  }
}

export async function resumeProvisioning(path: string, chainId: bigint, signer, provider, steps: Step[], record) {
  mkdirSync(dirname(path), { recursive: true });
  const lock = path + '.lock';
  claim(lock);
  try {
    const state: Record<number, Intent> = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
    const persist = () => {
      const tmp = path + '.' + process.pid + '.tmp';
      writeFileSync(tmp, JSON.stringify(state, null, 2));
      renameSync(tmp, path);
    };
    const account = await signer.getAddress();
    for (let i = 0; i < steps.length; i++) {
      const { stage, transaction } = steps[i];
      let intent = state[i];
      let receipt = intent ? await provider.getTransactionReceipt(intent.hash) : undefined;
      if (receipt?.status === 1) { record(stage, receipt); continue; }
      if (!intent || receipt?.status === 0) {
        intent = { nonce: await provider.getTransactionCount(account, 'pending'),
          gasPrice: BigInt(await provider.send('eth_gasPrice', [])).toString(), hash: '' };
      }
      const signed = await signer.signTransaction({ ...transaction, type: 0, chainId, nonce: intent.nonce,
        gasLimit: GAS_LIMIT, gasPrice: BigInt(intent.gasPrice) });
      const hash = Transaction.from(signed).hash!;
      if (intent.hash && intent.hash !== hash) throw new OperatorError('The saved provisioning step differs from this command');
      if (!intent.hash) { state[i] = { ...intent, hash }; persist(); }
      if (await provider.getTransactionCount(account, 'latest') > intent.nonce) {
        throw new OperatorError(`Provisioning nonce already consumed. Check receipt ${hash} before retrying.`);
      }
      if (!await provider.getTransaction(hash)) {
        try { await provider.broadcastTransaction(signed); }
        catch { throw new OperatorError(`Provisioning acceptance uncertain. Retry prepare to reconcile ${hash}.`); }
      }
      receipt = await provider.waitForTransaction(hash, 1, 120_000);
      if (receipt?.status !== 1) throw new OperatorError(`Provisioning incomplete at ${hash}. Check the receipt and retry prepare.`);
      record(stage, receipt);
    }
  } finally { unlinkSync(lock); }
}
