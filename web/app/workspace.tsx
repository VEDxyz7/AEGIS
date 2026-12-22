'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { isAddress, parseUnits, type EventLog } from 'ethers';
import { readLogRanges } from '../../contracts/scripts/log-ranges';
import { contract, gas, money, names, rpcProvider, statusLabels, token, wallet, withWallet, zeroRefund,
  type Address, type Encrypted, type Programme } from './chain';

type View = 'Public' | 'Registrar' | 'Agency' | 'Family';
type Round = { status: bigint; next: bigint; covered: Address; funded: Address };
type Settlement = { name: string; agency?: number; hash: string; block: number; timestamp?: number };
type ProgrammeState = { count: number; locked: boolean; swept: boolean; close: bigint; sweep: bigint;
  cancel: bigint; cap: bigint; now: bigint; asset: Address; registrar: string; active: number;
  rounds: Round[]; order: number[]; markers: Set<string>; settlement: Settlement[] };
type FamilyData = { size: bigint; limit: bigint; total: bigint; earlier: bigint; now: bigint; receiptCount: number;
  receipts: { agency: number; value: bigint; timestamp: number }[] };
type Snapshot = { chainId: number; address: string; startBlock: number; throughBlock: number;
  events: { name: string; args: { agency?: string; household?: string }; block: number; hash: string }[] };
const settlementNames = ['Settled', 'RoundCancelled', 'Swept'] as const;
const tabs: View[] = ['Public', 'Registrar', 'Agency', 'Family'];
const formatDate = (stamp: bigint) => new Date(Number(stamp) * 1000).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC';
function message(error: unknown) {
  const e = error as { code?: string | number; message?: string; cause?: { code?: string | number } };
  if ([4001, 'ACTION_REJECTED', 'SIGNING_REJECTED'].includes(e.code ?? '') || e.cause?.code === 4001) return 'You declined the wallet request. You can try again.';
  if (e.message === 'network') return 'Switch your wallet to the programme network and try again.';
  if (e.message === 'reserved') return 'Enter a family wallet that is available for enrolment.';
  if (e.message === 'duplicate') return 'This wallet is already enrolled.';
  if (e.message === 'wallet') return 'The active wallet changed. Connect the right wallet and try again.';
  if (e.message === 'receipt') return 'Refund amount is still loading. Try again.';
  if (e.message === 'unauthorised') return 'This wallet is not authorised to see those amounts.';
  return 'The request could not be completed. Check the current status and try again.';
}

export default function Workspace({ chainId, rpc, logRpc, programmes }: { chainId: number; rpc: string; logRpc: string; programmes: Programme[] }) {
  const [view, setView] = useState<View>('Public');
  const [selection, setSelection] = useState(0);
  const [account, setAccount] = useState('');
  const [network, setNetwork] = useState(0);
  const [state, setState] = useState<ProgrammeState>();
  const [role, setRole] = useState<{ enrolled: boolean; agency: number }>();
  const [problem, setProblem] = useState('');
  const [refreshProblem, setRefreshProblem] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [address, setAddress] = useState('');
  const [size, setSize] = useState('');
  const [coverage, setCoverage] = useState<string[]>(['', '', '']);
  const [locking, setLocking] = useState(false);
  const [offer, setOffer] = useState('');
  const [ack, setAck] = useState(false);
  const [covered, setCovered] = useState<bigint>();
  const [refund, setRefund] = useState<bigint>();
  const [approved, setApproved] = useState<boolean>();
  const [family, setFamily] = useState<FamilyData>();
  const generation = useRef(0);
  const walletRead = useRef(0);
  const loading = useRef(false);
  const request = useRef(false);
  const blockTimes = useRef(new Map<number, number>());
  const snapshots = useRef(new Map<string, Promise<Snapshot | null>>());
  const enrolButton = useRef<HTMLButtonElement>(null);
  const lockButton = useRef<HTMLButtonElement>(null);
  const programme = programmes[selection];
  const provider = useMemo(() => rpcProvider(rpc), [rpc]);
  const logProvider = useMemo(() => rpcProvider(logRpc), [logRpc]);
  const configured = isAddress(programme.address) && Number.isSafeInteger(programme.block) && programme.block >= (chainId === 97 ? 1 : 0);
  const aegis = useMemo(() => configured ? contract(programme.address, provider) : undefined, [configured, programme.address, provider]);
  const logAegis = useMemo(() => configured ? contract(programme.address, logProvider) : undefined, [configured, programme.address, logProvider]);
  const query = useCallback(async (source: NonNullable<typeof logAegis>, filter: ReturnType<NonNullable<typeof logAegis>['filters'][string]>, from = programme.block) => {
    const end = await logProvider.getBlockNumber();
    return readLogRanges(from, end, (first, last) => source.queryFilter(filter, first, last)) as Promise<EventLog[]>;
  }, [logProvider, programme.block]);

  useEffect(() => {
    if (family === undefined && refund === undefined && covered === undefined) return;
    const expiry = setTimeout(() => {
      generation.current++;
      setFamily(undefined); setRefund(undefined); setCovered(undefined); setBusy(''); setNotice('');
    }, 5 * 60_000);
    return () => clearTimeout(expiry);
  }, [family, refund, covered]);

  const clear = useCallback(() => {
    generation.current++;
    setCovered(undefined); setRefund(undefined); setFamily(undefined);
    setRole(undefined); setApproved(undefined);
    setCoverage(['', '', '']); setAddress(''); setSize(''); setLocking(false);
    setOffer(''); setAck(false); setBusy(''); setProblem(''); setNotice(''); setRefreshProblem(false);
  }, []);
  useEffect(() => {
    const source = wallet();
    if (!source) return;
    const change = () => {
      clear(); setAccount(''); setNetwork(0);
      const current = ++walletRead.current;
      void Promise.all([source.request({ method: 'eth_accounts' }), source.request({ method: 'eth_chainId' })])
        .then(([accounts, chain]) => {
          if (current !== walletRead.current) return;
          setAccount((accounts as string[])[0] || ''); setNetwork(Number(BigInt(chain as string)));
        }).catch(() => {});
    };
    const ended = () => { walletRead.current++; clear(); setAccount(''); setNetwork(0); };
    change();
    source.on?.('accountsChanged', change); source.on?.('chainChanged', change); source.on?.('disconnect', ended);
    return () => {
      source.removeListener?.('accountsChanged', change); source.removeListener?.('chainChanged', change);
      source.removeListener?.('disconnect', ended);
    };
  }, [clear]);

  const refresh = useCallback(async () => {
    if (!aegis || !logAegis || loading.current) return;
    loading.current = true;
    const started = generation.current;
    try {
      if (!snapshots.current.has(programme.exported)) snapshots.current.set(programme.exported,
        fetch(programme.exported, { cache: 'no-store' }).then(response => response.ok ? response.json() : null).catch(() => null));
      const exported = await snapshots.current.get(programme.exported);
      const snapshot = exported?.chainId === chainId && typeof exported.address === 'string' && exported.address.toLowerCase() === programme.address.toLowerCase()
        && Array.isArray(exported.events) && Number.isSafeInteger(exported.throughBlock)
        && exported.startBlock === programme.block && exported.throughBlock >= programme.block ? exported : null;
      const [actualChain, logsChain] = await Promise.all([provider.send('eth_chainId', []), logProvider.send('eth_chainId', [])]);
      if ([actualChain, logsChain].some(id => Number(BigInt(id)) !== chainId)) throw new Error('network');
      const from = snapshot ? snapshot.throughBlock + 1 : programme.block;
      const [count, locked, swept, close, sweep, cancel, cap, asset, registrar, currentRound, rounds, block, startedEvents, processed, logSettlement] = await Promise.all([
        aegis.householdCount(), aegis.locked(), aegis.swept(), aegis.closesAt(), aegis.sweepDelay(), aegis.cancelDelay(), aegis.cap(),
        aegis.token(), aegis.registrar(), aegis.processingRound(), Promise.all(names.map((_, i) => aegis.roundOf(i))),
        provider.getBlock('latest'), query(logAegis, logAegis.filters.RoundStarted(), from),
        query(logAegis, logAegis.filters.Processed(), from),
        Promise.all(settlementNames.map(name => query(logAegis, logAegis.filters[name](), from))),
      ]);
      const [enrolled, agent] = account && network === chainId ? await Promise.all([aegis.enrolled(account), aegis.agencyId(account)]) : [false, 0n];
      const approval = account && network === chainId && agent > 0n
        ? await token(asset, provider).isOperator(account, programme.address).catch(() => undefined) : undefined;
      const archived = (snapshot?.events ?? []).filter(e => settlementNames.some(name => name === e.name)).map(event => ({
        name: event.name, agency: event.args.agency === undefined ? undefined : Number(event.args.agency), hash: event.hash, block: event.block,
      }));
      const live = logSettlement.flatMap(events => events.map(event => ({
        name: event.eventName, agency: event.args.length ? Number(event.args.agency) : undefined,
        hash: event.transactionHash, block: event.blockNumber,
      })));
      const settlement = await Promise.all([...archived, ...live].sort((a, b) => a.block - b.block).map(async event => {
        let timestamp = blockTimes.current.get(event.block);
        if (timestamp === undefined) {
          timestamp = (await provider.getBlock(event.block).catch(() => null))?.timestamp;
          if (timestamp !== undefined) blockTimes.current.set(event.block, timestamp);
        }
        return { ...event, timestamp };
      }));
      if (started !== generation.current) return;
      setApproved(approval);
      setRefreshProblem(false);
      setRole({ enrolled, agency: Number(agent) - 1 });
      setState({ count: Number(count), locked, swept, close, sweep, cancel, cap, asset, registrar,
        now: BigInt(block!.timestamp), active: currentRound.ready ? Number(currentRound.agency) : -1, rounds, settlement,
        order: [...(snapshot?.events.filter(e => e.name === 'RoundStarted').map(e => Number(e.args.agency)) ?? []),
          ...startedEvents.map(e => Number(e.args.agency))],
        markers: new Set([...(snapshot?.events.filter(e => e.name === 'Processed').map(e => `${e.args.household}:${e.args.agency}`) ?? []),
          ...processed.map(e => `${e.args.household}:${e.args.agency}`)]),
      });
    } catch {
      if (started === generation.current) setRefreshProblem(true);
    } finally { loading.current = false; }
  }, [aegis, logAegis, account, chainId, network, programme, provider, logProvider, query]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 2500);
    return () => clearInterval(timer);
  }, [refresh]);

  function selectView(next: View) { clear(); setView(next); }
  function selectProgramme(next: number) { clear(); setState(undefined); setSelection(next); }
  async function connect() {
    setProblem('');
    const source = wallet();
    if (!source) { setProblem('A wallet extension is needed for private programme actions.'); return; }
    try {
      const addresses = await source.request({ method: 'eth_requestAccounts' }) as string[];
      const actual = await source.request({ method: 'eth_chainId' }) as string;
      clear(); setAccount(addresses[0] || ''); setNetwork(Number(BigInt(actual)));
    } catch (error) { setProblem(message(error)); }
  }

  async function action<T>(label: string, perform: () => Promise<T>, apply?: (value: T) => void, success = '') {
    if (request.current || !aegis || !account || network !== chainId) return;
    request.current = true;
    const current = generation.current;
    setBusy(label); setProblem(''); setNotice('');
    try {
      const result = await perform();
      if (current !== generation.current) return;
      if (success) setNotice(success);
      apply?.(result); await refresh();
    } catch (error) { if (current === generation.current) setProblem(message(error)); }
    finally { request.current = false; if (current === generation.current) setBusy(''); }
  }
  const scoped = <T,>(work: Parameters<typeof withWallet<T>>[3]) => withWallet(rpc, chainId, account, work);
  const programmeAddress = programme.address as Address;
  const transactionLink = (hash: string) => `https://testnet.bscscan.com/tx/${hash}`;
  const pair = (encryptedValue: Address, contractAddress = programmeAddress) => ({ encryptedValue, contractAddress });
  const agency = role?.agency ?? -1;
  const round = state?.rounds[agency];
  const ownRegistrar = !!state && state.registrar.toLowerCase() === account.toLowerCase();
  const ready = !!state && !!aegis && !!account && network === chainId;
  let offerAmount: bigint | undefined;
  if (/^\d+(\.\d{1,6})?$/.test(offer)) {
    const parsed = parseUnits(offer, 6);
    if (parsed < 2n ** 64n) offerAmount = parsed;
  }
  const above = !!state && offerAmount !== undefined && offerAmount > state.cap;
  const capped = above ? state!.cap : offerAmount;
  const sizeValid = /^\d{1,3}$/.test(size) && Number(size) <= 255;

  function enrol(event: FormEvent) {
    event.preventDefault();
    if (!aegis || !isAddress(address) || !sizeValid || coverage.some(flag => !flag)) return;
    if (address.toLowerCase() === programme.address.toLowerCase() || /^0x0{40}$/i.test(address)) {
      setProblem('Enter a family wallet that is available for enrolment.'); return;
    }
    void action('Encrypting this enrolment. Check your wallet when asked.', () => scoped(async session => {
      if (await aegis.enrolled(address)) throw new Error('duplicate');
      const [asset, auditor, treasury, agencyRole] = await Promise.all([aegis.token(), aegis.auditor(), aegis.treasury(), aegis.agencyId(address)]);
      if (agencyRole !== 0n || [account, asset, auditor, treasury].some(role => role.toLowerCase() === address.toLowerCase())) throw new Error('reserved');
      const values: Encrypted[] = [{ type: 'euint8', value: BigInt(size) }, ...coverage.map(value => ({ type: 'ebool' as const, value: value === 'yes' }))];
      const input = await session.encrypt(values, programme.address);
      const [sizeHandle, ...flags] = input.encryptedValues;
      await (await contract(programme.address, session.signer).enrol(address, sizeHandle, flags, input.inputProof, gas)).wait();
    }), () => { setAddress(''); setSize(''); setCoverage(['', '', '']); enrolButton.current?.focus(); }, 'Family enrolled.');
  }

  function revealFamily() {
    if (!aegis || !logAegis || !state || !role?.enrolled) return;
    setFamily(undefined);
    void action('Loading your private receipts. Check your wallet when asked.', () => scoped(async session => {
      const records = await query(logAegis, logAegis.filters.Enrolled());
      const member = records.find(e => e.args.wallet.toLowerCase() === account.toLowerCase());
      if (!member) throw new Error('unauthorised');
      const i = member.args.household;
      const asset = token(state.asset, logProvider);
      const [s, l, t, transfers, markers] = await Promise.all([
        aegis.householdSizeOf(i), aegis.limitOf(i), aegis.receivedOf(i),
        query(asset, asset.filters.ConfidentialTransfer(programme.address, account)),
        query(logAegis, logAegis.filters.Processed()),
      ]);
      const own = new Map((markers as EventLog[]).filter(log => log.args.household === i).map(log => [log.transactionHash, Number(log.args.agency)]));
      const relevant = (transfers as EventLog[]).filter(log => own.has(log.transactionHash));
      const plain = await session.reveal([pair(s), pair(l), pair(t), ...relevant.map(log => pair(log.args.amount, state.asset))]);
      const receipts = await Promise.all(relevant.map(async log => ({ agency: own.get(log.transactionHash)!,
        value: BigInt(plain[log.args.amount as Address] as bigint), timestamp: (await provider.getBlock(log.blockNumber))!.timestamp })));
      const total = BigInt(plain[t as Address] as bigint);
      const latest = receipts.findLast(log => log.value > 0n)?.value ?? 0n;
      return { size: BigInt(plain[s as Address] as number), limit: BigInt(plain[l as Address] as bigint), total,
        earlier: total - latest, now: latest, receiptCount: receipts.length, receipts };
    }), setFamily);
  }

  function fund(event: FormEvent) {
    event.preventDefault();
    if (!state || !round || offerAmount === undefined || (above && !ack)) return;
    void action('Encrypting your offer. Check your wallet when asked.', () => scoped(async session => {
      const operator = token(state.asset, session.signer);
      if (!(await operator.isOperator(account, programme.address))) {
        await (await operator.setOperator(programme.address, state.close, gas)).wait();
      }
      const input = await session.encrypt([{ type: 'euint64', value: offerAmount }], programme.address);
      await (await contract(programme.address, session.signer).fund(input.encryptedValues[0], input.inputProof, gas)).wait();
    }), undefined, 'Offer submitted. Waiting for the funding proof.');
  }

  function revealRefund() {
    if (!aegis || !logAegis || !state || !round) return;
    void action('Loading your private settlement.', () => scoped(async session => {
      const asset = token(state.asset, logProvider);
      const logs = await query(asset, asset.filters.ConfidentialTransfer(programme.address, account));
      const events = await query(logAegis, round.status === 5n ? logAegis.filters.RoundCancelled() : logAegis.filters.Settled());
      const matched = events.find(e => Number(e.args.agency) === agency);
      const receipt = logs.find(l => l.transactionHash === matched?.transactionHash);
      if (!receipt) throw new Error('receipt');
      const handle = receipt.args.amount as Address;
      const plain = await session.reveal([pair(handle, state.asset)]);
      return BigInt(plain[handle] as bigint);
    }), setRefund);
  }

  return <>
    <a className="skip" href="#content">Skip to programme</a>
    <header className="mast"><div className="mast-inner"><span className="brand">AEGIS</span><nav aria-label="Programme screens">
      {tabs.map(tab => <button key={tab} aria-current={view === tab ? 'page' : undefined} onClick={() => selectView(tab)}>{tab}</button>)}
    </nav><button className="outline connect" onClick={() => { if (account) { clear(); setAccount(''); } else void connect(); }}>
      {account ? 'Hide wallet' : 'Connect wallet'}</button></div></header>
    <main id="content" className="workspace">
      <div className="scope"><label>Programme <select aria-label="Programme" value={selection} onChange={e => selectProgramme(Number(e.target.value))}>
        {programmes.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}</select></label>
        <span>{chainId === 97 ? 'BSC testnet' : 'Local rehearsal'}</span>{account && <span className="wallet">Wallet {account.slice(0, 6)}…{account.slice(-4)}</span>}
      </div>
      <p className="labels">Synthetic households <span>·</span> Test money · 1 test token = 1 UAH <span>·</span> Demo timing · shortened delays{state ? ` · ${Number(state.cancel) / 60} min recovery / ${Number(state.sweep) / 60} min sweep` : ''}</p>
      {problem && <p className="error" role="alert">{problem} <button className="text" onClick={() => { setProblem(''); void refresh(); }}>Retry</button></p>}
      {refreshProblem && <p className="error" role="alert">Updates paused. <button className="text" onClick={() => void refresh()}>Retry</button></p>}
      {busy && <p className="status" role="status">{busy}</p>}{notice && <p className="status" role="status">{notice}</p>}
      {view !== 'Public' && account && network !== chainId && <p className="error" role="alert">Switch your wallet to the programme network to continue.</p>}
      {!aegis && <p className="notice">Set this programme’s contract address and deployment start block to load its activity.</p>}
      {aegis && !state && <p role="status">Loading programme status…</p>}

      {view === 'Public' && <section><h1>Programme activity</h1><p className="intro">Every enrolled wallet goes through each funded round. The public record shows progress and keeps amounts private.</p>
        {state && <>
          <dl className="summary"><div><dt>Enrolled wallets</dt><dd>{state.count}</dd></div><div><dt>Roster</dt><dd>{state.locked ? 'Locked' : 'Open'}</dd></div>
            <div><dt>Closes</dt><dd>{formatDate(state.close)}</dd></div></dl>
          <div className="section-head"><h2>Wallet activity</h2><span><b className="mark solid"/> Processed <b className="mark"/> Pending</span></div>
          {state.count ? <div className="grid-scroll" tabIndex={0} aria-label="Wallet activity grid"><table><thead><tr><th scope="col">Household</th>
            {[...state.order, ...names.map((_, i) => i).filter(i => !state.order.includes(i))].map(i => <th scope="col" key={i}>{names[i]}<small>{state.active === i ? 'Processing' : statusLabels[Number(state.rounds[i].status)]} · {Number(state.rounds[i].next)}/{state.count}</small></th>)}</tr></thead>
            <tbody>{Array.from({ length: state.count }, (_, h) => <tr key={h}><th scope="row">Household {String(h + 1).padStart(2, '0')}</th>
              {[...state.order, ...names.map((_, i) => i).filter(i => !state.order.includes(i))].map(i => {
                const done = state.markers.has(`${h}:${i}`); return <td key={i}><span className={done ? 'mark solid' : 'mark'} aria-label={done ? 'Processed' : 'Pending'} role="img"/></td>;
              })}</tr>)}</tbody></table></div> : <p className="notice">No wallets are enrolled yet.</p>}
          <div className="bottom-line"><span>{state.swept ? 'Treasury transfer complete' : 'Treasury transfer pending'}</span>
            <span>{state.order.length ? `${state.order.length} confirmed rounds` : 'No confirmed rounds yet'}</span>
            {chainId === 97 && <a href={`https://testnet.bscscan.com/address/${programme.address}`} target="_blank" rel="noreferrer">View public contract</a>}</div>
          {state.settlement.length > 0 && <details className="settlement"><summary>Settlement activity</summary><ul>
            {state.settlement.map(event => <li key={`${event.hash}:${event.agency}`}>
              {event.name === 'Swept' ? 'Treasury transfer recorded' : `${names[event.agency!]} · ${event.name === 'Settled' ? 'Settlement recorded' : 'Round cancelled'}`}
              {event.timestamp !== undefined && ` · ${formatDate(BigInt(event.timestamp))}`}
              {chainId === 97 && <> · <a href={transactionLink(event.hash)} target="_blank" rel="noreferrer">View transaction</a></>}
            </li>)}
          </ul></details>}
        </>}
      </section>}

      {view === 'Registrar' && <section><h1>Enrol families</h1><p className="intro">Add the wallets approved for this programme, then lock the roster.</p>
        {!ready ? <p>Connect the registrar wallet.</p> : !ownRegistrar ? <p>This wallet cannot enrol families.</p> :
          <div className="split"><div>{state?.locked ? <p className="notice">The roster is locked. No more wallets can be added.</p> :
            <form onSubmit={enrol} className="form"><label>Family wallet<input value={address} onChange={e => setAddress(e.target.value)} placeholder="Wallet address" required autoComplete="off" /></label>
              <label>Household size<input type="number" min="0" max="255" value={size} onChange={e => setSize(e.target.value)} required aria-describedby="size-help" /></label>
              <p id="size-help" className="hint">The limit uses at most 10 people. A size of zero receives no payment.</p>
              <fieldset><legend>Agency coverage</legend>{names.map((name, i) => <div className="flag" role="group" aria-label={name} key={name}><b>{name}</b>{['yes', 'no'].map(v => <label key={v}><input type="radio" name={`flag-${i}`} value={v} checked={coverage[i] === v} onChange={() => setCoverage(current => current.map((old, j) => j === i ? v : old))} required />{v === 'yes' ? 'Yes' : 'No'}</label>)}</div>)}</fieldset>
              <button ref={enrolButton} disabled={!!busy}>Enrol wallet</button></form>}</div>
            <aside><h2>Roster</h2><p><strong className="big">{state?.count}</strong> enrolled wallets</p><p>{state?.locked ? 'Locked' : 'Open for enrolment'}</p>
              {!state?.locked && (!locking ? <button ref={lockButton} className="outline" disabled={!state?.count || !!busy} onClick={() => setLocking(true)}>Lock roster</button> :
                <div><p>Confirm that enrolment is complete.</p><button disabled={!!busy} onClick={() => action('Approve roster lock in your wallet.', () => scoped(async s => { await (await contract(programme.address, s.signer).lock(gas)).wait(); }), () => setLocking(false), 'Roster locked.')}>Confirm lock</button><button className="text" onClick={() => { setLocking(false); requestAnimationFrame(() => lockButton.current?.focus()); }}>Back</button></div>)}
            </aside></div>}
      </section>}

      {view === 'Agency' && <section><h1>{agency >= 0 ? names[agency] : 'Fund a round'}</h1><p className="intro">Set your offer, follow the round and view your own settlement.</p>
        {!ready ? <p>Connect your agency wallet.</p> : !role ? <p role="status">Checking wallet access…</p> : !round || !state ? <p>This wallet is not an agency in the selected programme.</p> :
          <><dl className="summary"><div><dt>Per-person limit</dt><dd>{money(state.cap)}</dd></div><div><dt>Round status</dt><dd>{statusLabels[Number(round.status)]}</dd></div><div><dt>Wallets processed</dt><dd>{Number(round.next)} / {state.count}</dd></div></dl>
            <p className="agency-context">Closes {formatDate(state.close)}
              {round.status === 0n && state.now < state.close && ` · Token approval ${approved === undefined ? 'unavailable' : approved ? 'active' : 'needed'}`}
              {state.order.includes(agency) && ` · Confirmation order ${state.order.indexOf(agency) + 1} of ${names.length}`}</p>
            <div className="split"><div>{!state.locked ? <p>Waiting for the registrar to lock the roster.</p> : <>
              {round.status === 0n && <form onSubmit={fund} className="form"><label>Offer per person (UAH)<input inputMode="decimal" value={offer} onChange={e => { setOffer(e.target.value); setAck(false); }} required autoComplete="off" /></label>
                {above && <div className="notice" role="alert"><p>Your offer is above the programme limit. Your per-person offer will be capped at {money(state.cap)}. Your deposit will use the capped rate.</p><label className="inline"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} /> Use the capped rate</label></div>}
                {state.now >= state.close && <p>This programme has closed to new offers.</p>}
                {covered !== undefined && capped !== undefined && <p>Required deposit · <b>{money(covered * capped)}</b></p>}
                <button disabled={!!busy || offerAmount === undefined || (above && !ack) || state.now >= state.close}>Submit encrypted offer</button></form>}
              {round.status === 1n && <><p>Waiting for the funding proof. Recovery opens {formatDate(state.close + state.cancel)}.</p><button disabled={!!busy} onClick={() => action('Verifying the funding result.', () => scoped(async s => {
                const proof = await s.proof(round.funded); await (await contract(programme.address, s.signer).confirmFunding(agency, proof.ok, proof.proof, gas)).wait(); return proof.ok;
              }), ok => setNotice(ok ? 'Funding confirmed.' : 'The full deposit was not collected. Check your balance and approval before retrying.'))}>Confirm funding</button>
              {state.now >= state.close + state.cancel && <button className="outline" disabled={!!busy} onClick={() => action('Approve cancellation in your wallet.', () => scoped(async s => { await (await contract(programme.address, s.signer).cancelUnconfirmed(agency, gas)).wait(); }), undefined, 'This round was cancelled.')}>Cancel unconfirmed round</button>}</>}
              {round.status === 2n && <p>{state.active === agency ? 'This round is ready to process.' : 'Earlier confirmed rounds are still processing.'}</p>}
              {round.status === 3n && <p>Payments processed. Waiting for settlement.</p>}
              {round.status >= 4n && <><h2>{round.status === 4n ? 'Settlement' : 'Returned deposit'}</h2><button className="outline" disabled={!!busy} onClick={revealRefund}>{round.status === 4n ? 'Reveal my refund' : 'Reveal returned deposit'}</button>
                {refund !== undefined && <p className="notice">{refund === 0n && round.status === 4n ? zeroRefund : money(refund)}</p>}</>}
            </>}</div><aside><h2>Covered people</h2><p>Only your agency can view this aggregate.</p>
              {covered !== undefined ? <p className="big">{covered.toString()}</p> : <button className="outline" disabled={!state.locked || !!busy} onClick={() => action('Loading your covered-people total.', () => scoped(async s => BigInt((await s.reveal([pair(round.covered)]))[round.covered] as bigint)), setCovered)}>Reveal covered people</button>}
            </aside></div></>}
      </section>}

      {view === 'Family' && <section><h1>Your support</h1><p className="intro">See what this programme has paid your family and how much of your limit remains.</p>
        {!ready ? <p>Connect the wallet you enrolled with.</p> : !role ? <p role="status">Checking wallet access…</p> : !role.enrolled ? <p>This wallet is not enrolled in the selected programme.</p> :
          <>{!family && <button disabled={!!busy} onClick={revealFamily}>View my payments</button>}
            {family && <><dl className="family-story"><div><dt>Received earlier</dt><dd>{money(family.earlier)}</dd></div><div><dt>Received now</dt><dd>{money(family.now)}</dd></div><div className="total"><dt>Total received</dt><dd>{money(family.total)}</dd></div><div><dt>Your family limit</dt><dd>{money(family.limit)}</dd></div></dl>
              <p className="hint">“Received now” is your latest payment that added to your total.</p>
              <p className="bottom-line">Household size {family.size.toString()} <span>Remaining {money(family.limit - family.total)}</span></p>
              {!family.receiptCount ? <p>No payments have been processed yet.</p> : <details><summary>Private receipts</summary><ul>{family.receipts.map((r, i) => <li key={i}>{names[r.agency]} · {money(r.value)} · {formatDate(BigInt(r.timestamp))}</li>)}</ul></details>}
              <div className="private-actions"><button className="outline" onClick={() => setFamily(undefined)}>Hide my payments</button>
                <button className="text" onClick={revealFamily}>Refresh private receipts</button></div></>}
          </>}
      </section>}
    </main>
  </>;
}
