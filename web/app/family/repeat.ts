import type { Send } from './gate';
import { note, textOf } from './note';

/** Questions that change nothing, so a second copy does no harm. Never add eth_sendRawTransaction. Anything not listed is sent exactly once. */
const reads = new Set(['eth_call', 'eth_blockNumber', 'eth_chainId', 'eth_estimateGas', 'eth_gasPrice', 'eth_getBalance', 'eth_getBlockByNumber', 'eth_getLogs',
  'eth_getTransactionCount', 'eth_getTransactionReceipt', 'pm_isSponsorable']);
type Call = { method?: unknown; params?: unknown[] };
type Limits = { again: number; giveUp: number };

function callsIn(body: Uint8Array | undefined): Call[] {
  try { return [JSON.parse(new TextDecoder().decode(body))].flat().map(call => call ?? {}); } catch { return []; }
}

/**
 * Nym's library repeats a lost GET but never a lost POST, and it waits for an answer without a time limit. This sends one more copy of a
 * read, through the same tunnel: at once if the first fails, or after 20 seconds of silence. The first good answer wins.
 */
export function repeatReads(send: Send, zama: string, { again, giveUp }: Limits = { again: 20_000, giveUp: 90_000 }): Send {
  const transfers = new Set<unknown>();
  return async (input, init) => {
    const request = new Request(input instanceof URL ? input.href : input, init);
    const { url, method, signal } = request, { origin, pathname, host } = new URL(url), started = performance.now();
    const body = method === 'GET' || method === 'HEAD' ? undefined : new Uint8Array(await request.arrayBuffer());
    const calls = callsIn(body);
    const once = () => send(url, { method, headers: [...request.headers], body, signal });
    const tell = (what: 'repeat' | 'failed', error: string) => note({ what, service: host, seconds: (performance.now() - started) / 1000, error });

    const atZama = origin === new URL(zama).origin;
    const read = method === 'GET' || (method === 'POST' && ((atZama && pathname === '/v2/user-decrypt')
      || (calls.length > 0 && calls.every(call => reads.has(String(call.method))))));
    if (!read) {
      // ethers sends a request again by itself when a server answers "too busy". A signed transfer must leave only once.
      for (const { method: name, params } of calls) {
        if (name !== 'eth_sendRawTransaction') continue;
        if (transfers.has(params?.[0])) throw new Error('already sent');
        transfers.add(params?.[0]);
      }
      return once().catch(error => { tell('failed', textOf(error)); throw error; });
    }

    return new Promise<Response>((resolve, reject) => {
      let copies = 0, unanswered = 0, done = false, bad: Response | undefined;
      const finish = (act: () => void) => { if (done) return; done = true; clearTimeout(repeat); clearTimeout(limit); act(); };
      const fail = (error: unknown) => finish(() => { if (bad) resolve(bad); else { tell('failed', textOf(error));
        // Zama's library would send a lost request twice more by itself. It stops only for this kind of error.
        reject(atZama ? new DOMException(textOf(error), 'AbortError') : error); } });
      const copy = () => { copies++; unanswered++;
        once().then(reply => { if (reply.status < 500) finish(() => resolve(reply)); else { bad = reply; lost(new Error(`HTTP ${reply.status}`)); } }, lost); };
      const second = (why: string) => { if (done || copies === 2) return; clearTimeout(repeat); tell('repeat', why); copy(); };
      const lost = (error: unknown) => { unanswered--; if (copies === 1) second(textOf(error)); else if (!unanswered) fail(error); };
      const repeat = setTimeout(() => second('no answer'), again);
      const limit = setTimeout(() => fail(new Error('no answer')), giveUp);
      signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
      copy();
    });
  };
}
