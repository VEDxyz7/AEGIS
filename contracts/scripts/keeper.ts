import { setTimeout as wait } from 'node:timers/promises';
import { OperatorError } from './runtime.ts';

export const GAS_LIMIT = 16_777_216;
export const DEFAULT_BATCH = 6;

function retryType(error: unknown): 'capacity' | 'temporary' | undefined {
  const e = error as { code?: string; data?: unknown; message?: string; info?: { error?: { data?: unknown } } };
  const message = [e.code, JSON.stringify(e.data), JSON.stringify(e.info?.error?.data), e.message].join(' ');
  if (/0x77e3c293|HCU|out of gas|gas (?:limit|required) exceeds|transaction gas limit/i.test(message)) return 'capacity';
  if (/timeout|TIMEOUT|NETWORK_ERROR|SERVER_ERROR|socket|ECONNRESET|rate limit|429|503|ETIMEDOUT|nonce|already known/i.test(message)) return 'temporary';
}

export async function runKeeper(aegis, agency: number | undefined, requested: number | number[] = DEFAULT_BATCH, onBatch = async (_receipt, _next) => {}) {
  const requestedFor = (id: number) => Array.isArray(requested) ? requested[id] ?? requested.at(-1)! : requested;
  if ([requested].flat().some(size => !Number.isSafeInteger(size) || size < 1)) throw new Error('Batch size must be a positive integer');
  let batchSize = 0;
  let batchAgency: number | undefined;
  let retries = 0;
  /** The newest state seen after our own last batch. An older answer comes from a server that lags behind, or after a minute from a reorganised chain. */
  let seen: { agency: number; next: bigint; status: bigint; until: number } | undefined;
  const behind = async (agency: number, state) => {
    if (!seen || seen.agency !== agency || (state.next >= seen.next && state.status >= seen.status) || Date.now() > seen.until) return false;
    await wait(500);
    return true;
  };
  while (true) {
    let state;
    let selected: number;
    try {
      const [ready, current] = await aegis.processingRound();
      if (agency !== undefined) {
        state = await aegis.roundOf(agency);
        if (await behind(agency, state)) continue;
        if (state.status !== 2n) return state;
        if (!ready || current !== BigInt(agency)) throw new OperatorError('Waiting for the earlier confirmed round');
        selected = agency;
      } else {
        if (!ready) return;
        selected = Number(current);
        state = await aegis.roundOf(selected);
        if (await behind(selected, state) || state.status !== 2n) continue;
      }
    } catch (error) {
      if (retryType(error) !== 'temporary' || ++retries > 3) throw error;
      await wait(200 * retries);
      continue;
    }
    if (batchAgency !== selected) {
      batchAgency = selected;
      batchSize = requestedFor(selected);
    }
    let receipt;
    try {
      receipt = await (await aegis.process(selected, state.next, batchSize, { gasLimit: GAS_LIMIT })).wait(1, 180_000);
    } catch (error) {
      const type = retryType(error);
      const current = await aegis.roundOf(selected).catch(() => undefined);
      if (current && (current.next !== state.next || current.status !== 2n)) {
        retries = 0;
        continue;
      }
      if (type === 'capacity' && batchSize > 1) {
        batchSize = Math.max(1, Math.floor(batchSize / 2));
        continue;
      }
      if (type !== 'temporary' || ++retries > 3) throw error;
      await wait(200 * retries);
      continue;
    }
    retries = 0;
    await onBatch(receipt, Number(state.next));
    // A lagging node could still show the old cursor. Move on only after it shows this batch.
    for (const end = Date.now() + 120_000; ; await wait(500)) {
      const now = await aegis.roundOf(selected).catch(() => undefined);
      if (now && (now.next !== state.next || now.status !== 2n)) { seen = { agency: selected, next: now.next, status: now.status, until: Date.now() + 60_000 }; break; }
      if (Date.now() > end) throw new OperatorError('Network timeout: the node has not caught up with the last batch. Resume to continue.');
    }
  }
}
