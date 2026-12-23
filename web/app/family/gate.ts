export type Send = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const allowed = new Set<string>();
let tunnel: Send | undefined;

/** Call once, before any other code can use fetch. Every outside request goes through the tunnel or is refused. */
export function installGate() {
  const direct = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin === location.origin || url.protocol === 'data:' || url.protocol === 'blob:') return direct(input, init);
    if (!tunnel) throw new Error('tunnel');
    if (!allowed.has(url.origin)) throw new Error('blocked');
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
