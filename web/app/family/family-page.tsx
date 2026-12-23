'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Wallet, computeAddress, isHexString } from 'ethers';
import { contract, money, rpcProvider, type Programme } from '../chain';
import { collect, confirm, prepare, type Order } from './cash';
import { clearLink, loadAgain, openCard, takeCard, takeSecondTry } from './card';
import { combine } from './combine';
import { closeGate, installGate, openGate, type Send } from './gate';
import { note } from './note';
import { explain, findPlace, openBalance, openStatement, savedPlaces, type Place, type Statement } from './record';
import { repeatReads } from './repeat';
import { startTunnel } from './tunnel';

const ZAMA = 'https://relayer.testnet.zama.org';
const SHOP = 'Corner Shop (demo)';

// The gate must exist before any other code on this page can use fetch, so it is installed here and not in an effect.
const contacted = new Map<string, number>();
let showContacted = () => {};
if (typeof window !== 'undefined') installGate();
/** Counts the requests that really leave through the tunnel. */
const counted = (send: Send): Send => (input, init) => {
  const { host } = new URL(input instanceof Request ? input.url : String(input));
  contacted.set(host, (contacted.get(host) ?? 0) + 1); showContacted();
  return send(input, init);
};
const secondTry = typeof window !== 'undefined' && takeSecondTry();
const card = typeof window === 'undefined' ? undefined : takeCard();
const PIN_DIGITS = 8;

type Props = { chainId: number; rpc: string; logRpc: string; sponsorRpc: string; programmes: Programme[]; demoKey?: string; agent?: string; example?: string };
type Phase = 'starting' | 'none' | 'refused' | 'connecting' | 'ready' | 'failed';
type Cash = { step: 'start' | 'ask' | 'sending' | 'waiting' | 'done' | 'demo' } | { step: 'error'; text: string };
const cashErrors: Record<string, string> = {
  'never-paid': 'There is no money in this wallet.',
  'not-sponsored': 'The fee sponsor did not accept this request. Nothing was sent.',
  failed: 'The transfer failed. Your money is still in your wallet.',
};
const codeOf = (hash: string) => hash.slice(2, 10);

export default function FamilyPage({ chainId, rpc, logRpc, sponsorRpc, programmes, demoKey, agent, example }: Props) {
  const [phase, setPhase] = useState<Phase>('starting');
  const [newRoute, setNewRoute] = useState(false);
  const [demo, setDemo] = useState(false);
  const [key, setKey] = useState<string>();
  const [pin, setPin] = useState('');
  const [pinState, setPinState] = useState<'asking' | 'checking' | 'wrong'>('asking');
  const [record, setRecord] = useState<Statement>();
  const [problem, setProblem] = useState('');
  const [cash, setCash] = useState<Cash>({ step: 'start' });
  const [hash, setHash] = useState('');
  const [hosts, setHosts] = useState<[string, number][]>([]);
  const place = useRef<Place>(undefined);
  const reading = useRef('');
  const connecting = useRef<Promise<boolean>>(undefined);
  const pinInput = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const maybeSent = useRef(false);
  const opened = useRef(false);
  const chain = useMemo(() => ({ rpc, chainId, provider: rpcProvider(rpc, chainId), logProvider: rpcProvider(logRpc, chainId) }), [rpc, logRpc, chainId]);

  /** A connection cannot restart, so the page loads itself again, once. After the record has opened it only says so, and it never reloads over a transfer. */
  const lost = useCallback(() => {
    closeGate();
    if (secondTry || opened.current || maybeSent.current) { setPhase('failed'); return; }
    note({ what: 'reload' });
    setNewRoute(true); setPhase('connecting');
    loadAgain(card, true);
  }, []);
  /** Connects once per page load. Nothing it sends depends on the family. */
  const connect = useCallback(() => connecting.current ??= (async () => {
    try {
      const send = await startTunnel(lost);
      openGate([rpc, logRpc, ZAMA, sponsorRpc], combine(repeatReads(counted(send), ZAMA), rpc));
    } catch { lost(); return false; }
    setPhase('ready');
    // The first contact with a service is slow over Nym, so meet both servers before the record needs them.
    void chain.provider.send('eth_blockNumber', []).catch(() => {});
    if (chainId === 97) void fetch(`${ZAMA}/v2/keyurl`).catch(() => {});
    return true;
  })(), [chain, chainId, logRpc, lost, rpc, sponsorRpc]);

  useEffect(() => {
    showContacted = () => setHosts([...contacted]);
    showContacted();
    // A second link opened in this tab changes only the part after #. A full load takes the new card and starts a new connection.
    const newLink = () => { if (location.hash.startsWith('#card=')) location.reload(); };
    const start = () => {
      const wantsDemo = !card && new URLSearchParams(location.search).has('demo');
      const chosen = wantsDemo && isHexString(demoKey, 32) ? demoKey : undefined;
      setNewRoute(secondTry); setDemo(!!chosen); setKey(chosen); setPhase(card === 'refused' ? 'refused' : card || chosen ? 'connecting' : 'none');
      // A card's key stays locked until the PIN is entered. Connecting needs no key, so start now.
      if (card && card !== 'refused') void connect();
    };
    start();
    // Next.js is ready only after this effect, so clear the link in the next step.
    const clear = card && setTimeout(clearLink);
    window.addEventListener('hashchange', newLink);
    return () => { clearTimeout(clear); window.removeEventListener('hashchange', newLink); showContacted = () => {}; };
  }, [demoKey, connect]);

  const read = useCallback(async (secret: string, isDemo: boolean) => {
    if (reading.current === secret) return;
    reading.current = secret; setProblem('');
    try {
      const places = await savedPlaces(isDemo ? programmes.slice(0, 1) : programmes, chainId);
      if (!await connect()) return;
      const found = await findPlace(places, secret, chain.logProvider);
      if (!found) { setProblem('This family is not enrolled in these programmes.'); return; }
      place.current = found;
      const statement = await openStatement(chain, found, secret);
      opened.current = true;
      setRecord(statement);
    } catch (error) {
      // Only the error's kind. Its text can hold a wallet address.
      note({ what: 'record', error: `${(error as Error)?.name} ${(error as { code?: unknown })?.code ?? ''}`.trim() });
      reading.current = ''; setProblem('Your record could not be opened. Try again.'); }
  }, [chain, chainId, connect, programmes]);
  useEffect(() => { if (key) void read(key, demo); }, [key, demo, read]);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (!card || card === 'refused' || pinState === 'checking' || pin.length !== PIN_DIGITS) return;
    setPinState('checking');
    const opened = await openCard(card.sealed, pin).catch(() => undefined);
    setPin('');
    if (opened) setKey(opened); else { setPinState('wrong'); pinInput.current?.focus(); }
  }

  async function step(work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    try { await work(); }
    catch (error) {
      const code = error instanceof Error ? error.message : '';
      // These two answers are final: the sponsor refused the transfer, or the chain rejected it.
      if (code === 'failed' || code === 'not-sponsored') { maybeSent.current = false; setHash(''); setCash({ step: 'error', text: cashErrors[code] }); }
      // Once a transfer may have left, any other problem means "not known yet". Only the same hash can answer.
      else if (maybeSent.current) setCash({ step: 'waiting' });
      else setCash({ step: 'error', text: cashErrors[code] ?? 'The request did not finish. Nothing was sent. Try again.' });
    } finally { busy.current = false; }
  }
  async function order(): Promise<Order> {
    const { programme } = place.current!;
    return { chain: chain.provider, asset: await contract(programme.address, chain.provider).token() as string, agent: agent!, family: computeAddress(key!) };
  }
  async function finish(sent: string) {
    await confirm(await order(), sent);
    maybeSent.current = false;
    setCash({ step: 'done' });
    // Read the wallet again. The record keeps its history, and only the wallet's money has moved. Never show the old amount meanwhile.
    setRecord(current => current && { ...current, wallet: undefined });
    const wallet = await openBalance(chain, place.current!, key!).catch(() => undefined);
    setRecord(current => current && { ...current, wallet });
  }
  const give = () => step(async () => {
    setCash({ step: 'sending' });
    const request = await order();
    if (demo) { await prepare(request); setCash({ step: 'demo' }); return; }
    let sent = '';
    // The card's own key signs this one transfer. The public demo key never reaches this line.
    await collect(request, new Wallet(key!), rpcProvider(sponsorRpc, chainId), chainId, value => { sent = value; maybeSent.current = true; setHash(value); });
    await finish(sent);
  });
  const ask = () => {
    setCash({ step: 'ask' });
    // Meet the fee sponsor while the family reads the question.
    if (!demo) void rpcProvider(sponsorRpc, chainId).send('eth_chainId', []).catch(() => {});
  };
  const checkAgain = () => step(async () => { setCash({ step: 'sending' }); await finish(hash); });

  const local = chainId === 31337;
  return <>
    <a className="skip" href="#content">Skip to content</a>
    <header className="mast"><div className="mast-inner"><a className="brand" href="/">AEGIS</a><a className="back" href="/">Back to the main site</a></div></header>
    <main id="content" className="workspace family-page">
      <h1>Your support</h1>
      <p className="labels">{local ? 'Local rehearsal' : 'BSC testnet'}. Made-up families and test money. 1 test token = 1 UAH.</p>
      {phase === 'none' && <div className="empty"><p className="intro">This page opens your own record over a private connection.</p>
        <p>Open the link on your family card. It asks for your PIN. Do not share the link or the PIN, because together they open your key. The key stays in this tab and is never sent to this website.</p>
        <p>The private connection uses Nym. It hides your internet address from the services that look up your record.</p>
        {isHexString(demoKey, 32) && <p><a className="button" href="/family?demo">View as a demo family</a></p>}</div>}
      {phase === 'refused' && <p className="error" role="alert">This card link can’t be used. Ask for a new card with a PIN.</p>}
      {phase === 'connecting' && <p className="connection" role="status">{newRoute ? 'Trying another private route.' : 'Connecting privately.'} This can take up to a minute.</p>}
      {phase === 'ready' && <p className="connection on" role="status">Private connection on{local && ' (local test, not Nym)'}</p>}
      {phase === 'failed' && <p className="error" role="alert">{cash.step === 'done' ? 'The private connection has ended. Your transfer is complete.'
        : hash ? 'The private connection failed after your transfer was sent. It may have gone through, and it cannot be paid twice. Open the link on your card again and check the money in your wallet.'
        : <>The private connection failed. Nothing was sent. <button className="text" onClick={() => loadAgain(card, false)}>Try again</button></>}</p>}
      {demo && phase !== 'failed' && <p className="notice">This is a demo family. It uses a public test key for a synthetic family, so anyone can open this one record.</p>}
      {card && !key && (phase === 'connecting' || phase === 'ready') && <form className="form" onSubmit={event => void unlock(event)}>
        <label>Enter the PIN for your card<input ref={pinInput} inputMode="numeric" autoComplete="off" value={pin.replace(/^(\d{4})(\d)/, '$1 $2')} readOnly={pinState === 'checking'}
          aria-describedby="pin-help" onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, PIN_DIGITS))}/></label>
        <p className="hint" id="pin-help">{secondTry && 'The page changed to another private route, so it needs your PIN again. '}It has 8 digits, in two groups of four.</p>
        {pinState === 'wrong' && <p className="error" role="alert">That PIN isn’t right. Try again.</p>}
        <button disabled={pin.length !== PIN_DIGITS || pinState === 'checking'}>{pinState === 'checking' ? 'Checking' : 'Open my record'}</button></form>}
      {phase === 'ready' && key && !record && !problem && <p className="status" role="status">Opening your record. Over the private connection this can take a minute or two.</p>}
      {problem && phase === 'ready' && <p className="error" role="alert">{problem} {!place.current && problem.startsWith('This') ? null : <button className="text" onClick={() => void read(key!, demo)}>Try again</button>}</p>}

      {record && <>
        <p className="statement">{explain(record)}</p>
        {record.wallet !== undefined && record.wallet > record.total && <p>Your wallet also holds money from another programme.</p>}
        <dl className="family-story"><div><dt>Your family limit</dt><dd>{money(record.limit)}</dd></div><div><dt>Received earlier</dt><dd>{money(record.earlier)}</dd></div>
          <div><dt>This payment</dt><dd>{money(record.now)}</dd></div><div><dt>Left under your limit</dt><dd>{money(record.limit - record.total)}</dd></div>
          <div className="total"><dt>Money in your wallet</dt><dd>{record.wallet === undefined ? 'Checking' : money(record.wallet)}</dd></div></dl>
        <section aria-labelledby="cash"><h2 id="cash">Get my cash</h2>
          {!agent ? <p>Collection is not set up yet.</p>
            : !record.closed ? <><p>Collection opens when the programme closes, so the timing cannot show which agency paid you.</p><button disabled>Get my cash</button></>
            : <>
              {(cash.step === 'start' || cash.step === 'error') && <><p>Give your money to a local shop and receive cash. You pay no fee.</p>
                {cash.step === 'error' && <p className="error" role="alert">{cash.text}</p>}
                <button disabled={phase !== 'ready'} onClick={ask}>Get my cash</button></>}
              {(cash.step === 'ask' || cash.step === 'sending') && <><p>Give all the money in your wallet ({money(record.wallet ?? 0n)}) to {SHOP}? They pay you in cash and will see the amount. Other people can see that this wallet collected, but not how much.</p>
                {cash.step === 'sending' && <p className="status" role="status">{demo ? 'Preparing the transfer.' : 'Sending and waiting for confirmation. Keep this page open.'}</p>}
                <div className="private-actions"><button disabled={cash.step === 'sending' || phase !== 'ready'} onClick={() => void give()}>Yes, give it to {SHOP}</button>
                  <button className="text" disabled={cash.step === 'sending'} onClick={() => setCash({ step: 'start' })}>Not now</button></div></>}
              {cash.step === 'waiting' && <><p className="notice" role="status">Your transfer was sent, and the answer has not arrived yet. Checking again cannot pay twice.</p>
                <button disabled={phase !== 'ready'} onClick={() => void checkAgain()}>Check again</button><p className="hash">{hash}</p></>}
              {cash.step === 'done' && <div role="status"><p>Show this code to {SHOP}</p><p className="code">{codeOf(hash)}</p><p className="hash">{hash}</p></div>}
              {cash.step === 'demo' && <div role="status"><p className="notice">This is a public demo family, so nothing was sent.</p>
                {example && <><p>This is the code from a real collection by another synthetic family.</p><p className="code">{codeOf(example)}</p><p className="hash">{example}</p></>}</div>}
            </>}
        </section>
      </>}
      {phase !== 'starting' && (key || (card && card !== 'refused')) && <details><summary>What this page contacted</summary>
        <p className="small">Every request below went through the {local ? 'local test tunnel' : 'Nym tunnel'}. The page files came from this website.</p>
        {hosts.length ? <table className="plain"><thead><tr><th scope="col">Service</th><th scope="col">Requests</th></tr></thead>
          <tbody>{hosts.map(([host, count]) => <tr key={host}><th scope="row">{host}</th><td>{count}</td></tr>)}</tbody></table> : <p className="small">Nothing yet.</p>}</details>}
    </main>
  </>;
}
