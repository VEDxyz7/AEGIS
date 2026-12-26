'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
// This import installs the gate, so it comes before the code that opens the gift.
import { ConnectionStatus, Contacted, secondTry, usePrivateConnection } from '../../family/connection';
import { loadAgain } from '../../family/card';
import { note } from '../../family/note';
import { rpcProvider } from '../../chain';
import { Logo } from '../../logo';
import { openGift, type Gift } from '../open';
import { cleanCode, receiptWallet } from '../receipt';
import { answerText, loadRound, taz } from '../round';

type Props = { chainId: number; rpc: string; file: string; example?: string };

export default function CheckPage({ chainId, rpc, file, example }: Props) {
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
  return <>
    <a className="skip" href="#content">Skip to content</a>
    <header className="mast"><div className="mast-inner"><a className="brand" href="/"><Logo/>AEGIS</a><a className="back" href="/gifts">Back to private gifts</a></div></header>
    <main id="content" className="workspace family-page">
      <h1>Check my gift</h1>
      <p className="labels">{local ? 'Local rehearsal' : 'BSC testnet'}. Made-up agency and test coins.</p>
      {phase === 'none' && <p className="notice">No gift round is live yet.</p>}
      {unread && <p className="error" role="alert">The gift round could not be loaded. <button className="text" onClick={() => void start()}>Try again</button></p>}
      <ConnectionStatus phase={phase} newRoute={newRoute} local={local}/>
      {phase === 'failed' && <p className="error" role="alert">{gift ? 'The private connection has ended. The result below was already checked.'
        : <>The private connection failed. <button className="text" onClick={() => loadAgain(undefined, false)}>Try again</button></>}</p>}
      {(phase === 'connecting' || phase === 'ready') && <>
        <form className="form" onSubmit={submit}>
          <label>Type your receipt code. It has 16 letters and digits.<input ref={input} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            aria-describedby="code-help" readOnly={checking}/></label>
          <p className="hint" id="code-help">{secondTry && 'The page changed to another private route, so it needs your code again. '}Small letters, spaces and missing dashes are fine. The code stays in this tab.</p>
          <button disabled={checking}>{checking ? 'Checking' : 'Check my gift'}</button></form>
        {example && <p><button className="outline" disabled={checking} onClick={() => void check(example)}>Try an example receipt</button> This code is public on purpose. It opens one test gift.</p>}</>}
      {checking && phase === 'ready' && <p className="status working" role="status">Looking for the gift. Over the private connection this can take a minute or two.</p>}
      {problem === 'code' && <p className="error" role="alert">That receipt code isn’t right. It has 16 letters and digits.</p>}
      {problem === 'open' && phase === 'ready' && <p className="error" role="alert">Your gift could not be opened. Type your code and try again.</p>}
      {gift && <section aria-labelledby="gift"><h2 id="gift">Result</h2>
        {gift.zatoshi === undefined ? <><p className="statement" role="status">This gift has not been counted yet. Gifts are counted in groups, so try again later.</p>
          <p>If you typed the code by hand, also check it for a mistake.</p></> : <p className="statement" role="status">Your gift of {taz(gift.zatoshi)} was counted.</p>}
        <p>{answerText(gift.answer)}</p></section>}
      {(phase === 'connecting' || phase === 'ready' || phase === 'failed') && <Contacted local={local}/>}
    </main>
  </>;
}
