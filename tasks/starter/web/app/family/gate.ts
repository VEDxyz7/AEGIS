export type Send = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
export type Flow = { host: string; action: string };

const allowed = new Set<string>();
let tunnel: Send | undefined;

/** A label for the routing report. It never contains an address, a key or a request body. */
function describe(init?: RequestInit) {
  try {
    const text = typeof init?.body === 'string' ? init.body : init?.body instanceof Uint8Array ? new TextDecoder().decode(init.body) : '';
    const call = JSON.parse(text).method;
    if (typeof call === 'string' && /^[a-zA-Z_]{1,40}$/.test(call)) return call;
  } catch { /* Not a JSON-RPC request. */ }
  return init?.method ?? 'GET';
}

/** Call once, before any other code can use fetch. Every outside request goes through the tunnel or is refused. */
export function installGate(onFlow?: (flow: Flow) => void) {
  const direct = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin === location.origin || url.protocol === 'data:' || url.protocol === 'blob:') return direct(input, init);
    if (!tunnel) throw new Error('tunnel');
    if (!allowed.has(url.origin)) throw new Error('blocked');
    onFlow?.({ host: url.host, action: describe(init) });
    return tunnel(input, init);
  };
}

/** Call when the tunnel is ready. Only these origins become reachable. There is no direct fallback. */
export function openGate(origins: readonly string[], send: Send) {
  for (const origin of origins) allowed.add(new URL(origin).origin);
  tunnel = send;
}
/** Call when the tunnel fails. Nothing can leave until the page is loaded again. */
export function closeGate() { tunnel = undefined; }
