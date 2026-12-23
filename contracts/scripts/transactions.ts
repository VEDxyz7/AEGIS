import { basename } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { formatEther, formatUnits } from 'ethers';
import { GAS_LIMIT } from './keeper.ts';
import { OperatorError } from './runtime.ts';

export const CONFIRM_MS = 180_000;
const RESUME = 'To continue safely, run the same command again. If it was full, add --resume.';
type Kind = 'funds' | 'nonce' | 'reverted' | 'relayer' | 'network' | 'refused' | 'file' | 'unknown';
type Context = { role?: string; balance?: bigint; needed?: bigint; hash?: string; closed?: boolean };

/** Marks a failure from Zama's encryption or decryption service. */
class RelayerFailure extends Error {}

export async function relayer<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (error) { throw error instanceof OperatorError ? error : new RelayerFailure('relayer', { cause: error }); }
}

/** Text used only to classify an error. It can hold request data, so it must never be printed. */
function clues(error, depth = 0): string {
  if (!error || depth > 4) return '';
  return [error.name, error.code, error.shortMessage, error.message, error.info?.error?.message, error.error?.message,
    clues(error.cause, depth + 1)].filter(Boolean).join(' ');
}

export function errorKind(error): Kind {
  if (error instanceof RelayerFailure) return 'relayer';
  const text = clues(error);
  if (/INSUFFICIENT_FUNDS|insufficient funds|enough funds/i.test(text)) return 'funds';
  if (/NONCE_EXPIRED|REPLACEMENT_UNDERPRICED|TRANSACTION_REPLACED|nonce (?:has already|too)|replacement transaction|already known/i.test(text)) return 'nonce';
  if (/CALL_EXCEPTION|revert/i.test(text)) return 'reverted';
  if (/TIMEOUT|NETWORK_ERROR|SERVER_ERROR|timed? ?out|ECONN|ENOTFOUND|EAI_AGAIN|fetch failed|socket|\b(?:429|50[234])\b/i.test(text)) return 'network';
  if (/UNKNOWN_ERROR/.test(text)) return 'refused';
  if (/ENOENT/.test(text)) return 'file';
  return 'unknown';
}

export function describe(error, context: Context = {}): string {
  if (error instanceof OperatorError) return error.message;
  if (/ERR_PARSE_ARGS/.test(String(error?.code))) return 'A command option is not recognised. Copy the command from docs/TESTNET_RUNBOOK.md.';
  const { role = 'The sending wallet', balance, needed, closed } = context;
  const hash = context.hash ?? error?.receipt?.hash ?? error?.transactionHash;
  if (closed) return 'Programme closed: its funding deadline has passed. Start a new programme.';
  switch (errorKind(error)) {
    case 'funds': return `Not enough tBNB: ${role} ${balance === undefined ? 'is short' : `has ${formatEther(balance)} tBNB`}` +
      `${needed === undefined ? '' : ` and needs at least ${formatEther(needed)} tBNB`}. Add test BNB with wallets share. ${RESUME}`;
    case 'nonce': return `Nonce conflict: another transaction from ${role} used the same slot. Close any other AEGIS command. ${RESUME}`;
    case 'reverted': return `Transaction reverted${hash ? `: ${hash}` : ' before it was mined'}. No state changed in that transaction. ${RESUME}`;
    case 'relayer': return `Zama relayer failure: encryption or decryption did not finish. Wait a minute. ${RESUME}`;
    case 'network': return `Network timeout: the BSC connection did not answer in time.${hash ? ` Transaction ${hash} may still confirm.` : ''} ${RESUME}`;
    case 'refused': return `The BNB server refused a request. Wait a minute. ${RESUME}`;
    case 'file': return `Missing file: ${basename(String(error.path))}. ${/\bartifacts\b/.test(error.path) ? 'Run npm run build, then try again.' : 'Check the path you gave.'}`;
    default: return `Unexpected failure${hash ? ` at ${hash}` : ''}. Details are hidden because they may contain private data. ${RESUME}`;
  }
}

async function until(check: () => Promise<boolean>, step = 500, limit = 120_000) {
  for (const end = Date.now() + limit; ;) {
    if (await check().catch(error => { if (errorKind(error) === 'network') return false; throw error; })) return;
    if (Date.now() > end) throw new OperatorError(`Network timeout: the node has not caught up with a confirmed transaction. ${RESUME}`);
    await wait(step);
  }
}

/** Wait until reads include this block and, when given, the state change the write should have caused. */
export async function reflected(provider, block: number, landed?: () => Promise<boolean>) {
  await until(async () => Number(BigInt(await provider.send('eth_blockNumber', []))) >= block);
  if (landed) await until(landed);
}

/** Wait until none of these wallets has a transaction in flight from an interrupted run. */
export async function quiet(provider, addresses: string[]) {
  for (const address of addresses) {
    await until(async () => {
      const [mined, pending] = await Promise.all(['latest', 'pending'].map(tag => provider.send('eth_getTransactionCount', [address, tag])));
      return BigInt(pending) <= BigInt(mined);
    }, 2000);
  }
}

export async function describeWrite(error, role: string, signer, hash?: string, closesAt?: bigint) {
  if (error instanceof OperatorError) return error;
  const context: Context = { role, hash };
  const kind = errorKind(error);
  const provider = signer.provider;
  if (kind === 'funds') {
    context.balance = await provider.getBalance(await signer.getAddress()).catch(() => undefined);
    context.needed = await provider.send('eth_gasPrice', []).then(price => BigInt(price) * BigInt(GAS_LIMIT), () => undefined);
  } else if (kind === 'reverted' && closesAt !== undefined) {
    context.closed = await provider.send('eth_getBlockByNumber', ['latest', false]).then(block => BigInt(block.timestamp) >= closesAt, () => false);
  }
  // The cause helps tests and debuggers. The command line prints only the message.
  return new OperatorError(describe(error, context), { cause: error });
}

type Write = { role: string; stage: string; signer; send: () => Promise<any>; record; landed?: () => Promise<boolean>;
  closesAt?: bigint; onSent?: (hash: string) => void };

export async function write({ role, stage, signer, send, record, landed, closesAt, onSent }: Write) {
  let hash: string | undefined, receipt;
  try {
    let sent;
    for (let tries = 0; !sent; tries++) {
      try { sent = await send(); }
      catch (error) {
        // A node that lags behind the last receipt rejects the next nonce. Nothing was accepted, so retrying is safe.
        if (tries >= 3 || !/NONCE_EXPIRED|nonce too low/i.test(clues(error))) throw error;
        await wait(2000);
      }
    }
    const transaction = typeof sent.deploymentTransaction === 'function' ? sent.deploymentTransaction() : sent;
    hash = transaction.hash;
    onSent?.(hash!);
    receipt = await transaction.wait(1, CONFIRM_MS);
  } catch (error) { throw await describeWrite(error, role, signer, hash, closesAt); }
  record(stage, receipt);
  await reflected(signer.provider, receipt.blockNumber, landed);
  return receipt;
}

export const gwei = (price: bigint) => formatUnits(price, 9);
