import { setTimeout as wait } from 'node:timers/promises';

export const GAS_LIMIT = 16_777_216;
export const DEFAULT_BATCH = 6;

function retryType(error: unknown): 'capacity' | 'temporary' | undefined {
  const e = error as { code?: string; data?: unknown; message?: string; info?: { error?: { data?: unknown } } };
  const message = [e.code, JSON.stringify(e.data), JSON.stringify(e.info?.error?.data), e.message].join(' ');
  if (/0x77e3c293|HCU|out of gas|gas (?:limit|required) exceeds|transaction gas limit/i.test(message)) return 'capacity';
  if (/timeout|TIMEOUT|NETWORK_ERROR|SERVER_ERROR|socket|ECONNRESET|rate limit|429|503|ETIMEDOUT|nonce|already known/i.test(message)) return 'temporary';
}

export async function runKeeper(aegis, agency: number | undefined, requested = DEFAULT_BATCH, onBatch = async (_receipt, _next) => {}) {
  if (!Number.isSafeInteger(requested) || requested < 1) throw new Error('Batch size must be a positive integer');
  let batchSize = requested;
  let retries = 0;
  while (true) {
    let state;
    let selected: number;
    try {
      const [ready, current] = await aegis.processingRound();
      if (agency !== undefined) {
        state = await aegis.roundOf(agency);
        if (state.status !== 2n) return state;
        if (!ready || current !== BigInt(agency)) throw new Error('Waiting for the earlier confirmed round');
        selected = agency;
      } else {
        if (!ready) return;
        selected = Number(current);
        state = await aegis.roundOf(selected);
        if (state.status !== 2n) continue;
      }
    } catch (error) {
      if (retryType(error) !== 'temporary' || ++retries > 3) throw error;
      await wait(200 * retries);
      continue;
    }
    let receipt;
    try {
      receipt = await (await aegis.process(selected, state.next, batchSize, { gasLimit: GAS_LIMIT })).wait();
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
  }
}
