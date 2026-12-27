'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
// This import installs the gate, so it comes before the code that opens the gift.
import { ConnectionStatus, Contacted, secondTry, usePrivateConnection } from '../../family/connection';
import { loadAgain } from '../../family/card';
import { note } from '../../family/note';
import { rpcProvider } from '../../chain';
import { Route } from '../../draw';
import { Footer, PageHeader } from '../../site';
import { openGift, type Gift } from '../open';
import { cleanCode, receiptWallet } from '../receipt';
import { answerText, loadRound, taz } from '../round';

type Props = { chainId: number; rpc: string; file: string; example?: string; demo: boolean };

export default function CheckPage({ chainId, rpc, file, example, demo }: Props) {
  const [address, setAddress] = useState('');
  const [checking, setChecking] = useState(false);
  const [gift, setGift] = useState<Gift>();
  const [problem, setProblem] = useState<'code' | 'open'>();
  const [unread, setUnread] = useState(false);
  // React would copy a controlled value into the page's HTML, so the code stays in the input alone.
  const input = useRef<HTMLInputElement>(null);
  const shown = useRef(false);
  const busy = useRef(false);
  const visit = useRef(0);
  const provider = useMemo(() => rpcProvider(rpc, chainId), [rpc, chainId]);
  const { phase, setPhase, newRoute, connect } = usePrivateConnection({ rpc, chainId, provider, mayReload: () => !shown.current });

  const start = useCallback(async () => {
    setUnread(false);
    const round = await loadRound(file, chainId).catch(() => 'failed' as const);
    if (round === 'failed') { setUnread(true); return; }
    if (!round) { setPhase('none'); return; }
    setAddress(round.gifts); setPhase('connecting');
    void connect();
  }, [chainId, connect, file, setPhase]);
  useEffect(() => { void start(); }, [start]);

  useEffect(() => {
    // The browser may keep a page to show it again later. Nothing private may wait in it.
    const leave = () => {
      visit.current++; shown.current = false;
      if (input.current) input.current.value = '';
      flushSync(() => { setGift(undefined); setProblem(undefined); });
    };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  async function check(code: string) {
    if (busy.current) return;
    busy.current = true; shown.current = false;
    const mine = ++visit.current;
    setProblem(undefined); setGift(undefined);
    try {
      try { cleanCode(code); } catch { setProblem('code'); return; }
      setChecking(true);
      if (!await connect()) return;
      const found = await openGift({ rpc, chainId, provider }, address, (await receiptWallet(code)).privateKey);
      if (mine !== visit.current) return;
      shown.current = true; setGift(found);
    } catch (error) {
      // Only the error's kind. Its text can hold the receipt's address.
      note({ what: 'gift', error: `${(error as Error)?.name} ${(error as { code?: unknown })?.code ?? ''}`.trim() });
      if (mine === visit.current) setProblem('open');
    } finally { busy.current = false; setChecking(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const code = input.current!.value;
    input.current!.value = '';
    void check(code);
  }

  const local = chainId === 31337;
  const [question, reply] = gift ? answerText(gift.answer).split(/(?<=:) /) : [];
  return <>
    <PageHeader/>
    <main id="content" className="check-page on-sand">
      <div className="wrap"><div className="check-words"><h1>Check my gift</h1>
        <p className="lead">The check uses a private connection, so the services that look up your gift cannot see your internet address.</p>
        <Route state={phase === 'connecting' ? 'drawing' : phase === 'ready' ? 'on' : phase === 'failed' ? 'broken' : 'waiting'}/>
        <div className="status-place"><ConnectionStatus phase={phase} newRoute={newRoute} local={local}/></div></div>
      <div className={phase === 'failed' || phase === 'none' ? 'paper-slip short' : 'paper-slip'}><p className="slip-head">Gift receipt</p>
      {phase === 'none' && <p className="notice">No gift round is live yet.</p>}
      {unread && <p className="error" role="alert">The gift round could not be loaded. <button className="text" onClick={() => void start()}>Try again</button></p>}
      {phase === 'failed' && <p className="error" role="alert">{gift ? 'The private connection has ended. The result below was already checked.'
        : <>The private connection failed. <button className="text" onClick={() => loadAgain(undefined, false)}>Try again</button></>}</p>}
      {(phase === 'connecting' || phase === 'ready') && <>
        <form className="form" onSubmit={submit}>
          <label>Type your receipt code. It has 16 letters and digits.<input ref={input} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            aria-describedby="code-help" readOnly={checking}/></label>
          <p className="hint" id="code-help">{secondTry && 'The page changed to another private route, so it needs your code again. '}Small letters, spaces and missing dashes are fine. The code stays in this tab.</p>
          <button disabled={checking}>{checking ? 'Checking' : 'Check my gift'}</button></form>
        {example && !gift && !checking && <div className="example-code"><button className="text" disabled={checking} onClick={() => void check(example)}>Try an example receipt</button><p className="small">This code is public on purpose. It opens one test gift.</p></div>}</>}
      {checking && phase === 'ready' && <p className="status working" role="status">Looking for the gift. Over the private connection this can take a minute or two.</p>}
      {problem === 'code' && <p className="error" role="alert">That receipt code isn’t right. It has 16 letters and digits.</p>}
      {problem === 'open' && phase === 'ready' && <p className="error" role="alert">Your gift could not be opened. Type your code and try again.</p>}
      {gift && <section aria-labelledby="gift" className="slip-answer"><h2 id="gift">Result</h2>
        {gift.zatoshi === undefined ? <><p className="statement" role="status">This gift has not been counted yet. Gifts are counted in groups, so try again later.</p>
          <p>If you typed the code by hand, also check it for a mistake.</p></> : <p className="statement counted" role="status">Your gift of <b>{taz(gift.zatoshi)}</b> was counted.</p>}
        <p className="answer-small"><span>{question}</span> <b>{reply}</b></p></section>}
      </div></div>
      {(phase === 'connecting' || phase === 'ready' || phase === 'failed') && <div className="wrap contacted"><Contacted local={local}/></div>}
    </main>
    <Footer local={local} demo={demo} inside/>
  </>;
}
