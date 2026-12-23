'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { JsonRpcProvider } from 'ethers';
import { loadAgain, takeSecondTry, type Card } from './card';
import { combine } from './combine';
import { closeGate, installGate, openGate, type Send } from './gate';
import { note } from './note';
import { repeatReads } from './repeat';
import { startTunnel } from './tunnel';

export const ZAMA = 'https://relayer.testnet.zama.org';

// Every private page imports this file. The gate must exist before any other code can use fetch, so it is installed here and not in an effect.
const contacted = new Map<string, number>();
let showContacted = () => {};
if (typeof window !== 'undefined') installGate();
/** Counts the requests that really leave through the tunnel. */
const counted = (send: Send): Send => (input, init) => {
  const { host } = new URL(input instanceof Request ? input.url : String(input));
  contacted.set(host, (contacted.get(host) ?? 0) + 1); showContacted();
  return send(input, init);
};
/** True when this page load is the page's own second try. */
export const secondTry = typeof window !== 'undefined' && takeSecondTry();

export type Phase = 'starting' | 'none' | 'refused' | 'connecting' | 'ready' | 'failed';
type Settings = {
  rpc: string; chainId: number; provider: JsonRpcProvider;
  /** Other services this page may reach through Nym. */
  others?: string[];
  /** Other chain servers. Questions asked at the same moment travel to each of them as one request. */
  chains?: string[];
  /** The encrypted family card, which goes back into the link for a second try. */
  card?: Card;
  /** False once the page has shown something, or sent something, that a reload would lose. */
  mayReload: () => boolean;
};

export function usePrivateConnection(settings: Settings) {
  const [phase, setPhase] = useState<Phase>('starting');
  const [newRoute, setNewRoute] = useState(false);
  const given = useRef(settings);
  const connecting = useRef<Promise<boolean>>(undefined);
  useEffect(() => { given.current = settings; });

  /** A connection cannot restart, so the page loads itself again, once. */
  const lost = useCallback(() => {
    closeGate();
    if (secondTry || !given.current.mayReload()) { setPhase('failed'); return; }
    note({ what: 'reload' });
    setNewRoute(true); setPhase('connecting');
    loadAgain(given.current.card, true);
  }, []);
  /** Connects once per page load. Nothing it sends depends on the visitor. */
  const connect = useCallback(() => connecting.current ??= (async () => {
    const { rpc, chainId, provider, others = [], chains = [] } = given.current;
    try {
      const send = await startTunnel(lost);
      openGate([rpc, ZAMA, ...others], [rpc, ...chains].reduce(combine, repeatReads(counted(send), ZAMA)));
    } catch { lost(); return false; }
    setPhase('ready');
    // The first contact with a service is slow over Nym, so meet both servers before they are needed.
    void provider.send('eth_blockNumber', []).catch(() => {});
    if (chainId === 97) void fetch(`${ZAMA}/v2/keyurl`).catch(() => {});
    return true;
  })(), [lost]);
  return { phase, setPhase, newRoute, connect };
}

export function ConnectionStatus({ phase, newRoute, local }: { phase: Phase; newRoute: boolean; local: boolean }) {
  // The phase starts as "starting" on the server and in the browser, so reading `secondTry` here cannot differ between them.
  if (phase === 'connecting') return <p className="connection" role="status">{newRoute || secondTry ? 'Trying another private route.' : 'Connecting privately.'} This can take up to a minute.</p>;
  if (phase === 'ready') return <p className="connection on" role="status">Private connection on{local && ' (local test, not Nym)'}</p>;
  return null;
}

/** Host names and counts only. Never an address, a code or an amount. */
export function Contacted({ local }: { local: boolean }) {
  const [hosts, setHosts] = useState<[string, number][]>([]);
  useEffect(() => {
    showContacted = () => setHosts([...contacted]);
    showContacted();
    return () => { showContacted = () => {}; };
  }, []);
  return <details><summary>What this page contacted</summary>
    <p className="small">Every request below went through the {local ? 'local test tunnel' : 'Nym tunnel'}. The page files came from this website.</p>
    {hosts.length ? <table className="plain"><thead><tr><th scope="col">Service</th><th scope="col">Requests</th></tr></thead>
      <tbody>{hosts.map(([host, count]) => <tr key={host}><th scope="row">{host}</th><td>{count}</td></tr>)}</tbody></table> : <p className="small">Nothing yet.</p>}</details>;
}
