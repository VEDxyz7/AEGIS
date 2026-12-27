'use client';

import { useCallback, useEffect, useState } from 'react';
import { rpcProvider } from '../chain';
import { Slips } from '../draw';
import { Later } from '../parts';
import { Footer, PageHeader } from '../site';
import { answerText, giftsContract, loadRound, rateText, taz } from './round';

type Result = { address: string; count: bigint; closed: boolean; rate: bigint; opened: boolean; total: bigint; answer: bigint };
type State = 'loading' | 'none' | 'failed' | Result;

async function readResult(file: string, chainId: number, rpc: string): Promise<State> {
  const round = await loadRound(file, chainId);
  if (!round) return 'none';
  const provider = rpcProvider(rpc, chainId);
  try {
    const gifts = giftsContract(round.gifts, provider);
    const [count, closed, rate, opened, total, answer] = await Promise.all([gifts.count(), gifts.closed(), gifts.rate(), gifts.totalConfirmed(), gifts.openedTotal(), gifts.answer()]);
    return { address: round.gifts, count, closed, rate, opened, total, answer };
  } finally { provider.destroy(); }
}

/** Public facts only, over a normal connection. Checking one gift happens on /gifts/check, which uses Nym. */
export default function GiftsPage({ chainId, rpc, file, demo }: { chainId: number; rpc: string; file: string; demo: boolean }) {
  const [state, setState] = useState<State>('loading');
  const load = useCallback(() => { setState('loading'); void readResult(file, chainId, rpc).catch(() => 'failed' as const).then(setState); }, [chainId, file, rpc]);
  useEffect(load, [load]);

  // The question and the four lines have their place from the start. While a value is unknown, the page says so.
  const round = typeof state === 'object' ? state : undefined, unknown = state === 'none' ? 'No round yet' : <Later failed={state === 'failed'}/>;
  const [question, reply] = answerText(round?.answer ?? 0n).split(/(?<=:) /), answer = round && reply;
  const contractUrl = chainId === 97 && typeof state === 'object' ? `https://testnet.bscscan.com/address/${state.address}` : undefined;
  return <>
    <PageHeader/>
    <main id="content" className="gifts-page">
      <div className="gifts-top on-sand"><div className="wrap"><h1>Private gifts</h1>
        <p className="lead">Donors give in Zcash, so nobody can see who gave. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value of the gifts.</p></div>
        <Slips count={typeof state === 'object' ? Number(state.count) : 0}/>
        <div className="total-line"><div className="wrap">
          {state === 'loading' && <p className="loading" role="status">Loading the gift round.</p>}
          {state === 'none' && <p>No gift round is live yet.</p>}
          {state === 'failed' && <p className="error" role="alert">The gift round could not be loaded. <button className="text" onClick={load}>Try again</button></p>}
          {typeof state === 'object' && <p><span>{state.opened ? 'One public total' : 'The total is still closed'}</span> <b>{state.opened ? taz(state.total) : 'Sealed'}</b></p>}</div></div></div>
      <section aria-labelledby="result" className="wrap gifts-result"><h2 id="result" className="sr-only">Public result</h2>
        <p className="statement answer-line"><span>{question}</span> <strong className={answer?.length === 4 || answer?.length === 3 ? undefined : 'long'}>{answer ?? unknown}</strong></p>
        <div><table className="plain"><tbody>
          <tr><th scope="row">Gifts counted</th><td>{round ? String(round.count) : unknown}</td></tr>
          <tr><th scope="row">Counting</th><td>{round ? round.closed ? 'Closed' : 'Still open' : unknown}</td></tr>
          <tr><th scope="row">Made-up exchange rate</th><td>{round ? round.closed ? rateText(round.rate) : 'Set when counting closes' : unknown}</td></tr>
          <tr><th scope="row">Total of all gifts</th><td>{round ? round.opened ? taz(round.total) : 'Not opened by the agency' : unknown}</td></tr>
        </tbody></table>
        {chainId === 97 && <p className="contract-line">{contractUrl && <a href={contractUrl} target="_blank" rel="noreferrer">See the contract on BscScan</a>}</p>}</div>
      </section>
      <section aria-labelledby="giving" className="giving on-ink"><div className="wrap"><h2 id="giving">How giving works</h2>
        <ol className="steps">
          <li><span>The donor gets a receipt code and writes it down.</span></li>
          <li><span>The donor sends Zcash to the agency. The receipt travels in the hidden memo.</span></li>
          <li><span>The programme’s auditor counts gifts in groups, in a mixed order. Each amount stays encrypted.</span></li>
          <li><span>The donor types the code to check that the gift was counted.</span></li>
        </ol></div></section>
      <section aria-labelledby="check" className="wrap gifts-check"><h2 id="check">Check your gift</h2><div>
        <p className="lead">The check uses a private connection, so the services that look up your gift cannot see your internet address.</p>
        <p><a className="button" href="/gifts/check">Check my gift</a></p>
        <p className="small">You cannot give on this website. The agency is made up, the coins are test coins and the exchange rate is made up.</p></div></section>
    </main>
    <Footer local={chainId !== 97} contractUrl={contractUrl} demo={demo}/>
  </>;
}
