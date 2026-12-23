import type { Send } from './gate';

let started: Promise<Send> | undefined;
/** Starts the tunnel once per page load. `onFailed` runs if it stops later. A failure is final until the page is loaded again. */
export const startTunnel = (onFailed: () => void) => started ??= start(onFailed);

async function start(onFailed: () => void): Promise<Send> {
  // Next.js replaces this constant at build time, so a hosted build leaves the stand-in out.
  if (process.env.NEXT_PUBLIC_CHAIN_ID === '31337') return (await import('./stand-in')).standIn(process.env.NEXT_PUBLIC_TEST_TUNNEL!, onFailed);
  const { setupMixTunnel, mixFetch, getTunnelState } = await import('@nymproject/mix-fetch');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('tunnel')), 90_000); });
  // Nym saves its client keys in the browser under this name. A new name each time keeps two visits from being linked.
  const clientId = `aegis-${crypto.randomUUID()}`;
  try { await Promise.race([setupMixTunnel({ clientId }), limit]); } finally { clearTimeout(timer); }
  const watch = setInterval(async () => {
    const state = await getTunnelState().then(result => result.state, () => 'failed');
    if (state === 'failed' || state === 'shutdown') { clearInterval(watch); onFailed(); }
  }, 5_000);
  return mixFetch;
}
