'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { JsonRpcProvider, ZeroHash } from 'ethers';
import { money, wallet, withDemoFamily, withWallet, type Address, type WalletSession } from '../chain';
import { isNotReady } from '../family';
import { pause } from '../family/cash';
import { formatDate, uah } from '../parts';
import { readPayment } from '../shopcode';
import { switchNetwork } from '../network';
import { Footer, PageHeader } from '../site';
import { CENT, loadShops, shopName, shopsContract, wholeCents, type Shops } from '../shops';

type Props = { chainId: number; rpc: string; file: string; demoShops: { key: string; number: number }[]; /** There is a demo family, for the footer. */ demo: boolean };
type Who = { number: number; address?: string; key?: string };
type Row = { number: number; amount: bigint; time: bigint };
const TOGETHER = 20;
const problems: Record<string, string> = {
  none: 'A wallet extension is needed to open a shop’s till.',
  network: 'Switch your wallet to the shops’ network and try again.',
  stranger: 'This wallet is not one of the shops. Connect the shop’s own wallet.',
  late: 'Zama is still working on the newest amounts. The payments are safe. Try again in a few minutes.',
  wallet: 'The active wallet changed. Connect the shop’s wallet again.',
};

export default function Till({ chainId, rpc, file, demoShops, demo }: Props) {
  const [shops, setShops] = useState<Shops | 'none' | 'failed'>();
  const [who, setWho] = useState<Who>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [answer, setAnswer] = useState('');
  const [latest, setLatest] = useState<{ rows: Row[]; waiting: bigint }>();
  /** Goes up when the shop changes, so a late answer for another shop is dropped. */
  const visit = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  // This provider sends questions asked at the same moment as one request, so one server answers them all.
  const provider = useMemo(() => new JsonRpcProvider(rpc, chainId, { staticNetwork: true }), [rpc, chainId]);

  const start = useCallback(async () => { setShops(await loadShops(file, chainId).then(found => found ?? 'none' as const, () => 'failed' as const)); }, [file, chainId]);
  useEffect(() => { void start(); }, [start]);
  const leave = useCallback((next?: Who) => {
    visit.current++; setWho(next); setBusy(false); setProblem(''); setAnswer(''); setLatest(undefined);
    if (input.current) input.current.value = '';
  }, []);
  useEffect(() => {
    const source = wallet(), changed = () => leave(), events = ['accountsChanged', 'chainChanged', 'disconnect'];
    for (const event of events) source?.on?.(event, changed);
    return () => { for (const event of events) source?.removeListener?.(event, changed); };
  }, [leave]);

  if (typeof shops !== 'object') return <Frame chainId={chainId} demo={demo} display={<>
    {shops === undefined && <p className="screen" role="status">Loading the shops.</p>}
    {shops === 'none' && <p className="screen">No shops are set up yet.</p>}
    {shops === 'failed' && <p className="error" role="alert">The shops could not be loaded. <button className="text" onClick={() => void start()}>Try again</button></p>}</>}/>;
  const contract = shopsContract(shops.contract, provider), at = shops.contract as Address;

  /** Runs one request at a time, and drops its result if the shop changed meanwhile. */
  async function run<T>(work: () => Promise<T>, apply: (value: T) => void) {
    if (busy) return;
    const mine = visit.current;
    setBusy(true); setProblem('');
    try { const value = await work(); if (mine === visit.current) apply(value); }
    catch (error) { if (mine === visit.current) setProblem(problems[isNotReady(error) ? 'late' : (error as Error).message] ?? 'The request could not be completed. Try again.'); }
    finally { if (mine === visit.current) setBusy(false); }
  }
  const connect = () => run(async () => {
    const source = wallet();
    if (!source) throw new Error('none');
    const [address] = await source.request({ method: 'eth_requestAccounts' }) as string[];
    if (Number(BigInt(await source.request({ method: 'eth_chainId' }) as string)) !== chainId) throw new Error('network');
    const number = Number(await contract.shopNumber(address));
    if (!number) throw new Error('stranger');
    return { number, address };
  }, leave);
  /** The wallet then reports its new network, and the till starts again. */
  async function changeNetwork() {
    const source = wallet();
    if (!source) return;
    try { await switchNetwork(source, chainId, rpc); setProblem(''); }
    catch (error) { setProblem((error as { code?: unknown }).code === 4001 ? 'You declined the wallet request. You can try again.' : 'The request could not be completed. Try again.'); }
  }
  const session = <T,>(work: (session: WalletSession) => Promise<T>) => who!.key ? withDemoFamily({ rpc, chainId }, who!.key, work) : withWallet({ rpc, chainId }, who!.address!, work);
  /**
   * Opens this shop's part of 20 payments in a row: the latest 20, or an older group such as 21 to 40. The servers that answer can see
   * which 20 a shop looked at. A question about one single payment would tell them that it was probably for this shop.
   */
  async function openGroup(last: number, wanted = last) {
    const end = wanted > last - TOGETHER ? last : Math.ceil(wanted / TOGETHER) * TOGETHER, mine = who!.number;
    const numbers = Array.from({ length: Math.min(end, TOGETHER) }, (_, i) => end - i);
    for (let i = 0; i < 6; i++) {
      if (i) await pause(2_000);
      const [total, parts, records] = await Promise.all([contract.totalOf(mine) as Promise<Address>, Promise.all(numbers.map(number => contract.partOf(number, mine) as Promise<Address>)),
        Promise.all(numbers.map(number => contract.paymentOf(number)))]);
      // A public server can be a block behind. It would then give an empty reference, which opens as zero: "not for your shop".
      if (parts.includes(ZeroHash as Address)) continue;
      const handles = [total, ...parts];
      const plain = await session(({ reveal }) => reveal(handles.map(encryptedValue => ({ encryptedValue, contractAddress: at }))));
      const [waiting, ...amounts] = handles.map(handle => BigInt(plain[handle] as bigint));
      return { waiting, rows: numbers.map((number, n): Row => ({ number, amount: readPayment(amounts[n]).amount, time: records[n].time })) };
    }
    throw new Error('behind');
  }
  const lastPayment = async () => Number(await contract.payments());

  function check(event: FormEvent) {
    event.preventDefault();
    const text = input.current!.value.trim();
    setAnswer('');
    if (!/^[1-9]\d{0,14}$/.test(text)) { setProblem('Type the payment number that the customer tells you.'); return; }
    void run(async () => {
      const number = Number(text), last = await lastPayment();
      if (number > last) return 'There is no payment with this number yet.';
      const { amount } = (await openGroup(last, number)).rows.find(row => row.number === number)!;
      return amount ? `Payment ${number}: ${money(amount)} for your shop.` : 'This payment was not for your shop.';
    }, setAnswer);
  }
  const showLatest = () => run(async () => {
    const { waiting, rows } = await openGroup(await lastPayment());
    // Each payment is a few millionths below its amount, so the total is rounded up to whole cents.
    return { rows: rows.filter(({ amount }) => amount > 0n), waiting: wholeCents(waiting + CENT - 1n) };
  }, setLatest);

  /** The amount is the largest thing on the display. The sentence stays whole for everyone who hears it read out. */
  const [, before, amount, after] = /^(Payment \d+: )(.+?)( for your shop\.)$/.exec(answer) ?? [];
  const contractUrl = chainId === 97 ? `https://testnet.bscscan.com/address/${shops.contract}` : undefined;
  return <Frame chainId={chainId} demo={demo} contractUrl={contractUrl} display={<>
    {who && <h2>{shopName(shops, who.number)}</h2>}
    {busy ? who && <p className="status working" role="status">Checking access and decrypting. Approve the request if your wallet asks.</p>
      : answer ? <p className={`answer ${amount ? 'yes' : ''}`} role="status">{amount ? <><span>{before}</span><strong style={{ '--letters': amount.length } as React.CSSProperties}>{amount}</strong><span>{after}</span></> : answer}</p>
      : <p className="screen">{who ? 'Type the payment number.' : 'Which shop is this?'}</p>}</>}>
    {!who && <>
      <p className="lead">Connect the shop’s wallet to open its payments.</p>
      <div className="stacked"><button disabled={busy} onClick={() => void connect()}>Connect the shop’s wallet</button></div>
      {demoShops.length > 0 && <div className="stacked"><p className="small">Or open a demo shop, without a wallet.</p>{demoShops.map(shop => <button key={shop.number} className="outline" onClick={() => leave(shop)}>View as {shopName(shops, shop.number)}</button>)}</div>}</>}
    {who && <>
      <form className="form" onSubmit={check}><label>Payment number<input ref={input} inputMode="numeric" autoComplete="off"/></label>
        <button disabled={busy}>Check this payment</button></form></>}
    {problem && <p className="error" role="alert">{problem}{problem === problems.network && <> <button className="outline" onClick={() => void changeNetwork()}>Switch network</button></>}</p>}
    {who && <><div className="latest"><h3>Latest payments</h3>
      <p>Opens this shop’s part of the latest {TOGETHER} payments to all shops.</p>
      <button className="outline" disabled={busy} onClick={() => void showLatest()}>Show my payments</button>
      {latest && <><p className="waiting-sum">Waiting for the next pay-out: <b>{uah(money(latest.waiting))}</b></p>
        {latest.rows.length ? <table className="plain"><thead><tr><th scope="col">Payment</th><th scope="col">Amount</th><th scope="col">Time</th></tr></thead>
          <tbody>{latest.rows.map(({ number, amount, time }) => <tr key={number}><th scope="row">{number}</th><td className="uah">{money(amount)}</td><td>{formatDate(time)}</td></tr>)}</tbody></table>
          : <p>None of these payments was for your shop.</p>}</>}</div>
      {who.key && <p className="small">This is a demo shop. It uses a public test key that can only open this shop’s own numbers.</p>}
      <p><button className="text" onClick={() => leave()}>Leave this till</button></p></>}
  </Frame>;
}

function Frame({ chainId, demo, contractUrl, display, children }: { chainId: number; demo: boolean; contractUrl?: string; display: React.ReactNode; children?: React.ReactNode }) {
  return <>
    <PageHeader/>
    <main id="content" className="till-page">
      <div className="till"><div className="display on-ink"><div className="display-top"><h1>Shop till</h1><p className="connection">Normal connection</p></div>{display}</div>
        <div className="keys">{children ?? <p>A family pays one of the made-up shops and tells it a number. The shop checks that number here.</p>}</div></div>
    </main>
    <Footer local={chainId === 31337} contractUrl={contractUrl} demo={demo}/>
  </>;
}
