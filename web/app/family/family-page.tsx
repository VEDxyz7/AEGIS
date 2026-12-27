'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Wallet, computeAddress, isHexString } from 'ethers';
import { contract, money, rpcProvider, type Programme } from '../chain';
import { hiddenPayment } from '../shopcode';
import { Route, TornCard, type RouteState } from '../draw';
import { FamilyPile, uah } from '../parts';
import { loadShops, wholeCents, type Shops } from '../shops';
import { Footer, PageHeader } from '../site';
import { confirmCash, confirmPayment, feeOnCard, prepareCash, preparePayment, sendOnce, SMALLEST_PAYMENT_GAS, type Order } from './cash';
import { clearLink, loadAgain, openCard, takeCard } from './card';
import { ConnectionStatus, Contacted, secondTry, usePrivateConnection } from './connection';
import { Hash } from './hash';
import { Steps } from './steps';
import { SEPOLIA, encryptNumber, warmUp } from './encrypt';
import { kindOf, note } from './note';
import { PayShop, type Pay } from './pay-shop';
import { explain, findPlace, openStatement, openWallet, savedPlaces, type Place, type Statement } from './record';

const SHOP = 'Corner Shop (demo)';

const card = typeof window === 'undefined' ? undefined : takeCard();
const PIN_DIGITS = 8;

type Props = { chainId: number; rpc: string; logRpc: string; sponsorRpc: string; programmes: Programme[]; demoKey?: string; agent?: string; example?: string; shopsFile: string };
type Cash = { step: 'start' | 'ask' | 'sending' | 'waiting' | 'demo' } | { step: 'done'; hash: string } | { step: 'error'; text: string; words?: string };
type Kind = 'cash' | 'pay';
const errors: Record<string, string> = {
  'never-paid': 'There is no money in this wallet.',
  'not-sponsored': 'The fee sponsor did not accept this request. Nothing was sent.',
  'not-accepted': 'The network did not accept this payment. Nothing was sent.',
  'no-fee-money': 'There is not enough fee money on this card. Nothing was sent. Ask the agency that gave you the card.',
  failed: 'The transfer failed. Your money is still in your wallet.',
};
const codeOf = (hash: string) => hash.slice(2, 10);

export default function FamilyPage({ chainId, rpc, logRpc, sponsorRpc, programmes, demoKey, agent, example, shopsFile }: Props) {
  const [demo, setDemo] = useState(false);
  const [key, setKey] = useState<string>();
  const [pin, setPin] = useState('');
  const [pinState, setPinState] = useState<'asking' | 'checking' | 'wrong'>('asking');
  const [record, setRecord] = useState<Statement>();
  const [problem, setProblem] = useState('');
  const [cash, setCash] = useState<Cash>({ step: 'start' });
  const [pay, setPay] = useState<Pay>({ step: 'form' });
  const [shops, setShops] = useState<Shops>();
  /** The request that runs now. Cash and payments move the same money, so only one can run. */
  const [working, setWorking] = useState<Kind>();
  /** A transfer that may have left, and whose result is not known yet. */
  const [unknown, setUnknown] = useState<{ kind: Kind; hash: string }>();
  const place = useRef<Place>(undefined);
  const reading = useRef('');
  const pinInput = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const maybeSent = useRef(false);
  const opened = useRef(false);
  const chain = useMemo(() => ({ rpc, chainId, provider: rpcProvider(rpc, chainId), logProvider: rpcProvider(logRpc, chainId) }), [rpc, logRpc, chainId]);

  // After the record has opened a lost connection is only reported, and the page never reloads over a transfer.
  const { phase, setPhase, newRoute, connect } = usePrivateConnection({ rpc, chainId, provider: chain.provider, others: [logRpc, sponsorRpc, ...(chainId === 97 ? [SEPOLIA] : [])], chains: chainId === 97 ? [SEPOLIA] : [], card,
    mayReload: () => !opened.current && !maybeSent.current });

  useEffect(() => {
    // A second link opened in this tab changes only the part after #. A full load takes the new card and starts a new connection.
    const newLink = () => { if (location.hash.startsWith('#card=')) location.reload(); };
    const start = () => {
      const wantsDemo = !card && new URLSearchParams(location.search).has('demo');
      const chosen = wantsDemo && isHexString(demoKey, 32) ? demoKey : undefined;
      setDemo(!!chosen); setKey(chosen); setPhase(card === 'refused' ? 'refused' : card || chosen ? 'connecting' : 'none');
      // A card's key stays locked until the PIN is entered. Connecting needs no key, so start now.
      if (card && card !== 'refused') void connect();
    };
    start();
    // Next.js is ready only after this effect, so clear the link in the next step.
    const clear = card && setTimeout(clearLink);
    window.addEventListener('hashchange', newLink);
    return () => { clearTimeout(clear); window.removeEventListener('hashchange', newLink); };
  }, [demoKey, connect, setPhase]);

  // The same for every visit, whoever it is and whether the family pays or not.
  useEffect(() => { if (phase === 'ready') void warmUp(rpc, chainId).catch(() => {}); }, [phase, rpc, chainId]);

  const read = useCallback(async (secret: string, isDemo: boolean) => {
    if (reading.current === secret) return;
    reading.current = secret; setProblem('');
    try {
      const [places, list] = await Promise.all([savedPlaces(isDemo ? programmes.slice(0, 1) : programmes, chainId), loadShops(shopsFile, chainId)]);
      if (!await connect()) return;
      const found = await findPlace(places, secret, chain.logProvider);
      if (!found) { setProblem('This family is not enrolled in these programmes.'); return; }
      place.current = found;
      const statement = await openStatement(chain, found, list, secret);
      opened.current = true;
      setShops(statement.shops);
      setRecord(statement);
    } catch (error) {
      note({ what: 'record', error: kindOf(error) });
      reading.current = ''; setProblem('Your record could not be opened. Try again.'); }
  }, [chain, chainId, connect, programmes, shopsFile]);
  useEffect(() => { if (key) void read(key, demo); }, [key, demo, read]);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (!card || card === 'refused' || pinState === 'checking' || pin.length !== PIN_DIGITS) return;
    setPinState('checking');
    const opened = await openCard(card.sealed, pin).catch(() => undefined);
    setPin('');
    if (opened) setKey(opened); else { setPinState('wrong'); pinInput.current?.focus(); }
  }

  async function step(kind: Kind, work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true; setWorking(kind);
    const show = kind === 'cash' ? setCash : setPay;
    try { await work(); }
    catch (error) {
      const code = error instanceof Error ? error.message : '';
      // These answers are final: the transfer was refused, the card cannot pay the fee, or the chain rejected it.
      if (['failed', 'not-sponsored', 'not-accepted', 'no-fee-money'].includes(code)) { settled(); show({ step: 'error', text: errors[code], words: (error as { words?: string }).words }); }
      // Once a transfer may have left, any other problem means "not known yet". Only the same hash can answer.
      else if (maybeSent.current) show({ step: 'waiting' });
      else show({ step: 'error', text: errors[code] ?? 'The request did not finish. Nothing was sent. Try again.' });
    } finally { busy.current = false; setWorking(undefined); }
  }
  const settled = () => { maybeSent.current = false; setUnknown(undefined); };
  async function order(to: string): Promise<Order> {
    const { programme } = place.current!;
    return { chain: chain.provider, asset: await contract(programme.address, chain.provider).token() as string, to, family: computeAddress(key!) };
  }
  /** The card's own key signs this one transfer. The sponsor pays the fee for cash, and the card pays it for a shop. The public demo key never reaches this line. */
  async function send(kind: Kind, preparing: ReturnType<typeof prepareCash>) {
    let hash = '';
    await sendOnce(chain.provider, preparing, new Wallet(key!), kind === 'cash' ? rpcProvider(sponsorRpc, chainId) : undefined, chainId, value => { hash = value; maybeSent.current = true; setUnknown({ kind, hash }); });
    return hash;
  }
  /** The block of the last transfer. An answer from before it would show the old amount. */
  const movedIn = useRef(0);
  /** Reads the wallet again. The record keeps its history, and only the wallet's money has moved. Never show the old amount meanwhile. */
  async function reopen() {
    setRecord(current => current && { ...current, wallet: undefined });
    const wallet = await openWallet(chain, place.current!, shops, key!, movedIn.current).catch(() => undefined);
    if (wallet) setRecord(current => current && { ...current, ...wallet });
    return !!wallet;
  }
  /** For a wallet that Zama had not finished. It never sends a transfer, and nothing else runs meanwhile. */
  const tryWallet = () => step('cash', async () => { await reopen(); });
  /** Meets the fee sponsor while the family reads the question. */
  const greet = () => { if (!demo) void rpcProvider(sponsorRpc, chainId).send('eth_chainId', []).catch(() => {}); };

  async function finishCash(hash: string) {
    const { block } = await confirmCash(await order(agent!), hash);
    settled(); movedIn.current = block; setCash({ step: 'done', hash });
    await reopen();
  }
  const giveCash = () => step('cash', async () => {
    setCash({ step: 'sending' });
    const request = await order(agent!);
    if (demo) { await prepareCash(request); setCash({ step: 'demo' }); return; }
    await finishCash(await send('cash', prepareCash(request)));
  });
  async function openReceipt(number: bigint) {
    setPay({ step: 'done', number });
    if (!await reopen()) setPay({ step: 'done', number, unopened: true });
  }
  async function finishPayment(hash: string) {
    const { block, number } = await confirmPayment(await order(shops!.contract), hash);
    settled(); movedIn.current = block;
    await openReceipt(number);
  }
  const payShop = (choice: { amount: bigint; shop: number }) => step('pay', async () => {
    setPay({ step: 'preparing', ...choice });
    // An empty card stops here, before the long wait. The exact fee is checked again before signing.
    const [request] = await Promise.all([order(shops!.contract), demo || feeOnCard(chain.provider, computeAddress(key!), SMALLEST_PAYMENT_GAS)]);
    const prepared = await preparePayment(request, await encryptNumber(rpc, chainId, hiddenPayment(choice.amount, choice.shop), request.asset, request.family));
    if (demo) { setPay({ step: 'demo' }); return; }
    setPay({ step: 'sending', ...choice });
    await finishPayment(await send('pay', Promise.resolve(prepared)));
  });
  const checkCash = () => step('cash', async () => { const { hash } = unknown!; setCash({ step: 'sending' }); await finishCash(hash); });
  const checkPayment = () => step('pay', () => finishPayment(unknown!.hash));
  const free = !working && !unknown;
  /** Money moves only while its amount is on the screen. */
  const hasWallet = record?.wallet !== undefined;
  const cashStep = cash.step === 'ask' && !hasWallet ? 'start' : cash.step;

  const local = chainId === 31337;
  const route: RouteState = phase === 'connecting' ? 'drawing' : phase === 'ready' ? 'on' : phase === 'failed' ? 'broken' : 'waiting';
  return <>
    <PageHeader current="Family"/>
    <main id="content" className="private-page">
      <div className="halves"><div className={phase === 'none' || phase === 'refused' || phase === 'failed' ? 'half' : 'half steady'}>
      <h1>Your support</h1>
      {phase === 'none' && <div className="empty"><p className="lead">This page opens your own record over a private connection.</p>
        <p>Open the link on your family card. It asks for your PIN. Do not share the link or the PIN, because together they open your key. The key stays in this tab and is never sent to this website.</p>
        <p>The private connection uses Nym. It hides your internet address from the services that look up your record.</p>
        {isHexString(demoKey, 32) && <div className="actions"><a className="button" href="/family?demo">View as a demo family</a></div>}</div>}
      {phase === 'refused' && <><p className="error" role="alert">This card link can’t be used. Ask for a new card with a PIN.</p><p>Nothing was sent, and your money is not affected.</p></>}
      {(phase === 'starting' || phase === 'connecting' || phase === 'ready') && <div className="status-place"><ConnectionStatus phase={phase} newRoute={newRoute} local={local}/></div>}
      {phase === 'failed' && <p className="error" role="alert">{unknown?.kind === 'pay' ? 'The private connection failed after your payment was sent. It may have gone through. Open the link on your card again. “Your payments” then shows whether the money arrived.'
        : pay.step === 'done' ? record?.payments?.some(({ number }) => number === pay.number) ? 'The private connection has ended. Your payment is finished.' : 'The private connection has ended. Open the link on your card again. “Your payments” then shows whether the money arrived.'
        : cash.step === 'done' ? 'The private connection has ended. Your transfer is complete.'
        : unknown ? 'The private connection failed after your transfer was sent. It may have gone through, and it cannot be paid twice. Open the link on your card again and check the money in your wallet.'
        : <>The private connection failed. Nothing was sent. <button className="text" onClick={() => loadAgain(card, false)}>Try again</button></>}</p>}
      {phase === 'failed' && !record && !unknown && <p>Nym does not connect on every visit. Trying again builds a new route. Your record and your money are not affected.</p>}
      {demo && phase !== 'failed' && <p className="demo-note">This is a demo family. It uses a public test key for a synthetic family, so anyone can open this one record.</p>}
      {card && !key && (phase === 'connecting' || phase === 'ready') && <form className="form pin" onSubmit={event => void unlock(event)}>
        <label>Enter the PIN for your card<input ref={pinInput} inputMode="numeric" autoComplete="off" value={pin.replace(/^(\d{4})(\d)/, '$1 $2')} readOnly={pinState === 'checking'}
          aria-describedby="pin-help" onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, PIN_DIGITS))}/></label>
        <p className="hint" id="pin-help">{secondTry && 'The page changed to another private route, so it needs your PIN again. '}It has 8 digits, in two groups of four.</p>
        {pinState === 'wrong' && <p className="error" role="alert">That PIN isn’t right. Try again.</p>}
        <button disabled={pin.length !== PIN_DIGITS || pinState === 'checking'}>{pinState === 'checking' ? 'Checking' : 'Open my record'}</button></form>}
      {(phase === 'connecting' || phase === 'ready') && !record && !problem && <Steps at={phase === 'connecting' ? 0 : key ? 1 : undefined}/>}
      <div className="messages">{phase === 'ready' && key && !record && !problem && <p className="status working" role="status">Opening your record. Over the private connection this can take a minute or two.</p>}</div>
      {problem && phase === 'ready' && <p className="error" role="alert">{problem} {!place.current && problem.startsWith('This') ? null : <button className="text" onClick={() => void read(key!, demo)}>Try again</button>}</p>}

      {record && <>
        <p className="statement">{uah(explain(record))}</p>
        <dl className="family-story"><div><dt>Your family limit</dt><dd>{money(record.limit)}</dd></div><div><dt>Received earlier</dt><dd>{money(record.earlier)}</dd></div>
          <div><dt>This payment</dt><dd>{money(record.now)}</dd></div><div><dt>Left under your limit</dt><dd>{money(record.limit - record.total)}</dd></div>
          <div className="total"><dt>Money in your wallet</dt><dd>{record.wallet === undefined ? working ? 'Checking' : 'Not ready yet' : money(wholeCents(record.wallet))}</dd></div></dl>
        {record.wallet !== undefined && record.wallet > record.total && <p>Your wallet also holds money from another programme.</p>}
        {!hasWallet && !working && phase === 'ready' && !(pay.step === 'done' && pay.unopened) && <p className="notice" role="status">Zama is still working on the newest amounts. Your money is safe. Try again in a few minutes. <button className="text" onClick={() => void tryWallet()}>Try again</button></p>}
      </>}
      </div>
      <div className={phase === 'starting' ? 'half on-sand early' : 'half on-sand'}>{record && record.limit > 0n ? <FamilyPile record={record}/> : phase === 'refused' ? <figure className="way single"><TornCard/><figcaption>No connection was started.</figcaption></figure>
        : <figure className="way"><Route state={route}/><figcaption><span>This tab</span><span>Nym</span><span>The servers</span></figcaption></figure>}</div></div>

      {record && <div className="wrap money-actions">
        <section aria-labelledby="cash"><h2 id="cash">Get my cash</h2>
          {!agent ? <p>Collection is not set up yet.</p>
            : !record.closed ? <><p>Collection opens when the programme closes, so the timing cannot show which agency paid you.</p><button disabled>Get my cash</button></>
            : <>
              {(cashStep === 'start' || cashStep === 'error') && <><p>Give your money to a local shop and receive cash. You pay no fee.</p>
                {cash.step === 'error' && <><p className="error" role="alert">{cash.text}</p>{cash.words && <p className="hash">The sponsor’s answer: {cash.words}</p>}</>}
                <button disabled={phase !== 'ready' || !free || !hasWallet} onClick={() => { setCash({ step: 'ask' }); greet(); }}>Get my cash</button>
                {!hasWallet && <p className="hint">This opens as soon as the money in your wallet is shown.</p>}</>}
              {(cashStep === 'ask' || cashStep === 'sending') && <><p>Give all the money in your wallet ({money(wholeCents(record.wallet ?? 0n))}) to {SHOP}? They pay you in cash and will see the amount. Other people can see that this wallet collected, but not how much.</p>
                {cash.step === 'sending' && <p className="status working" role="status">{demo ? 'Preparing the transfer.' : 'Sending and waiting for confirmation. Keep this page open.'}</p>}
                <div className="private-actions"><button disabled={!free || phase !== 'ready'} onClick={() => void giveCash()}>Yes, give it to {SHOP}</button>
                  <button className="text" disabled={cash.step === 'sending'} onClick={() => setCash({ step: 'start' })}>Not now</button></div></>}
              {cash.step === 'waiting' && <><p className="notice" role="status">Your transfer was sent, and the answer has not arrived yet. Checking again cannot pay twice.</p>
                <button disabled={phase !== 'ready' || !!working} onClick={() => void checkCash()}>Check again</button>{unknown && <Hash value={unknown.hash}/>}</>}
              {cash.step === 'done' && <div role="status" className="slip"><p>Show this code to {SHOP}</p><p className="code">{codeOf(cash.hash)}</p><Hash value={cash.hash}/></div>}
              {cash.step === 'demo' && <div role="status"><p className="notice">This is a public demo family, so nothing was sent.</p>
                {example && <div className="slip"><p>This is the code from a real collection by another synthetic family.</p><p className="code">{codeOf(example)}</p><Hash value={example}/></div>}</div>}
            </>}
        </section>
        <section aria-labelledby="pay"><h2 id="pay">Pay a shop</h2>
          {!shops ? <p>Paying a shop is not set up yet.</p>
            : !record.closed ? <><p>Paying a shop opens when the programme closes, so the timing cannot show which agency paid you.</p><button disabled>Pay</button></>
            : <PayShop shops={shops} record={record} pay={pay} demo={demo} free={free} checking={!!working} connected={phase === 'ready'}
              onAsk={choice => setPay({ step: 'ask', ...choice })} onPay={choice => void payShop(choice)} onBack={() => setPay({ step: 'form' })}
              onCheck={() => void checkPayment()} onOpen={() => void step('pay', () => openReceipt((pay as { number: bigint }).number))}/>}
        </section>
      </div>}
      {phase !== 'starting' && (key || (card && card !== 'refused')) && <div className="wrap contacted"><Contacted local={local}/></div>}
    </main>
    <Footer local={local} demo={isHexString(demoKey, 32)} inside/>
  </>;
}
