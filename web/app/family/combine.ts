import { id } from 'ethers';
import type { Send } from './gate';

type Call = { id?: unknown; method: string; params: [{ to?: string; data?: string }, ...unknown[]] };
type Answer = { result?: string; error?: unknown };
type Waiting = { call: Call; resolve: (answer: Answer) => void; reject: (reason: unknown) => void };

/** Facts that stay true while the page is open. One answer serves every later question. */
const lasting = new Set(['token()', 'closesAt()', 'getVersion()', 'getCurrentKmsContextId()', 'persistAllowed(bytes32,address)',
  'getContextSignersAndThresholdFromExtraData(bytes)', 'getCoprocessorSigners()', 'getThreshold()'].map(name => id(name).slice(0, 10)));

function readCall(rpc: string, input: RequestInfo | URL, init?: RequestInit): Call | undefined {
  if (input instanceof Request || new URL(String(input)).href !== new URL(rpc).href || !init?.body) return;
  try {
    const call = JSON.parse(typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body as Uint8Array));
    return typeof call.method === 'string' ? call : undefined;
  } catch { return; }
}

/** Every request takes a second or more over Nym. Questions asked at the same moment travel to the chain's server as one request. */
export function combine(send: Send, rpc: string): Send {
  const known = new Map<string, Promise<Answer>>();
  let waiting: Waiting[] = [];

  async function flush() {
    const batch = waiting;
    waiting = [];
    try {
      const body = JSON.stringify(batch.map(({ call }, index) => ({ jsonrpc: '2.0', id: index, method: call.method, params: call.params })));
      const answers = await (await send(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body })).json() as (Answer & { id: number })[];
      batch.forEach(({ resolve, reject }, index) => {
        const answer = answers.find(({ id }) => id === index);
        if (answer) resolve(answer); else reject(new Error('The server left out an answer'));
      });
    } catch (error) { for (const { reject } of batch) reject(error); }
  }
  const ask = (call: Call) => new Promise<Answer>((resolve, reject) => {
    if (!waiting.length) setTimeout(flush, 10);
    waiting.push({ call, resolve, reject });
  });

  return async (input, init) => {
    const call = readCall(rpc, input, init);
    // A signed transfer travels alone, so a problem with another question can never touch it.
    if (!call || call.method === 'eth_sendRawTransaction') return send(input, init);
    const [{ to = '', data = '' } = {}] = call.params;
    const key = call.method === 'eth_call' && lasting.has(data.slice(0, 10)) ? `${to}${data}`.toLowerCase() : undefined;
    let answer = key === undefined ? undefined : known.get(key);
    if (!answer) {
      answer = ask(call);
      if (key !== undefined) {
        known.set(key, answer);
        // Keep only a real answer. A failure, or access that is not granted yet, must be asked again.
        answer.then(({ result }) => { if (!result || /^0x0*$/.test(result)) known.delete(key); }, () => known.delete(key));
      }
    }
    const { result, error } = await answer;
    return Response.json({ jsonrpc: '2.0', id: call.id, ...(error ? { error } : { result }) });
  };
}
