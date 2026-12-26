'use client';

import { useCallback, useEffect, useState } from 'react';
import { rpcProvider } from '../chain';
import { Logo } from '../logo';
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
export default function GiftsPage({ chainId, rpc, file }: { chainId: number; rpc: string; file: string }) {
  const [state, setState] = useState<State>('loading');
  const load = useCallback(() => { setState('loading'); void readResult(file, chainId, rpc).catch(() => 'failed' as const).then(setState); }, [chainId, file, rpc]);
  useEffect(load, [load]);

  return <>
    <a className="skip" href="#content">Skip to content</a>
    <header className="mast"><div className="mast-inner"><a className="brand" href="/"><Logo/>AEGIS</a><a className="back" href="/">Back to the main site</a></div></header>
    <main id="content" className="workspace family-page">
      <h1>Private gifts</h1>
      <p className="intro">Donors give in Zcash, so nobody can see who gave. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value of the gifts.</p>
      <p className="labels">{chainId === 31337 ? 'Local rehearsal' : 'BSC testnet'}. The agency is made up, the coins are test coins and the exchange rate is made up.</p>
      {state === 'loading' && <p className="loading" role="status">Loading the gift round.</p>}
      {state === 'none' && <p className="notice">No gift round is live yet.</p>}
      {state === 'failed' && <p className="error" role="alert">The gift round could not be loaded. <button className="text" onClick={load}>Try again</button></p>}
      {typeof state === 'object' && <section aria-labelledby="result"><h2 id="result">Public result</h2>
        <p className="statement spoken">{answerText(state.answer)}</p>
        <table className="plain"><tbody>
          <tr><th scope="row">Gifts counted</th><td>{String(state.count)}</td></tr>
          <tr><th scope="row">Counting</th><td>{state.closed ? 'Closed' : 'Still open'}</td></tr>
          <tr><th scope="row">Made-up exchange rate</th><td>{state.closed ? rateText(state.rate) : 'Set when counting closes'}</td></tr>
          <tr><th scope="row">Total of all gifts</th><td>{state.opened ? taz(state.total) : 'Not opened by the agency'}</td></tr>
        </tbody></table>
        {chainId === 97 && <p><a href={`https://testnet.bscscan.com/address/${state.address}`} target="_blank" rel="noreferrer">See the contract on BscScan</a></p>}
      </section>}
      <section aria-labelledby="giving"><h2 id="giving">How giving works</h2>
        <ol>
          <li>The donor gets a receipt code and writes it down.</li>
          <li>The donor sends Zcash to the agency. The receipt travels in the hidden memo.</li>
          <li>The programme’s auditor counts gifts in groups, in a mixed order. Each amount stays encrypted.</li>
          <li>The donor types the code to check that the gift was counted.</li>
        </ol>
        <p>You cannot give on this website.</p></section>
      <section aria-labelledby="check"><h2 id="check">Check your gift</h2>
        <p>The check uses a private connection, so the services that look up your gift cannot see your internet address.</p>
        <p><a className="button" href="/gifts/check">Check my gift</a></p></section>
    </main>
  </>;
}
