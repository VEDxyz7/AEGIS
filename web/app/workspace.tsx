'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Contract, isAddress, isHexString, parseUnits } from 'ethers';
import { ActivityLog, summarise, transfersTo, type SavedActivity, type Summary } from './activity';
import { contract, gas, money, names, rpcProvider, statusLabels, token, wallet, withDemoFamily, withWallet, zeroRefund,
  type Address, type Encrypted, type Programme, type Step, type WalletSession } from './chain';
import { readFamily, tryAnotherFamily, type Attempt, type FamilyData } from './family';
import { LIMIT_SHEETS, SealedList, Stack, Tape, sheetsFor } from './draw';
import type { PublicPayment } from './facts';
import { Home } from './home';
import { jointAbi, readOpened, reportText, type JointData, type Report } from './joint';
import { JointPanel } from './joint-panel';
import { HOME_TITLE } from './metadata';
import { MoreRows } from './more-rows';
import { switchNetwork } from './network';
import { summaryOf, type Outline } from './outline';
import { FamilyPile, Fact, Later, RoundLine, formatDate, uah } from './parts';
import { Footer, Logo, views, type View } from './site';

type Round = { status: bigint; next: bigint; covered: Address; funded: Address };
type Fixed = { close: bigint; sweep: bigint; cancel: bigint; cap: bigint; asset: Address; registrar: string };
type ProgrammeState = Fixed & { count: number; locked: boolean; now: bigint; active: number; rounds: Round[] };
const REFRESH_MS = 10_000;
const DEMO_PROGRAMME = 0;
const stepText: Record<Step, string> = {
  wallet: 'Check your wallet and approve the transaction.',
  encrypting: 'Encrypting on this device. This usually takes 10 to 20 seconds.',
  opening: 'Checking access and decrypting. Approve the request if your wallet asks. This can take up to 90 seconds.',
  confirming: 'Sent. Waiting for the network to confirm it.',
};
const attemptText: Record<Attempt, string> = {
  refused: 'Refused. Only the family that received a payment can open it, so the access rules turned this request down.',
  opened: 'This request was not refused. That should never happen, so please report it. No amount is shown.',
  unfinished: 'The request did not finish, so it proves nothing either way. Try again.',
};
function message(error: unknown) {
  const e = error as { code?: string | number; message?: string; cause?: { code?: string | number } };
  if ([4001, 'ACTION_REJECTED', 'SIGNING_REJECTED'].includes(e.code ?? '') || e.cause?.code === 4001) return 'You declined the wallet request. You can try again.';
  if (e.message === 'busy') return 'An earlier request is still finishing. Wait a moment, then try again.';
  if (e.message === 'network') return 'Switch your wallet to the programme network and try again.';
  if (e.message === 'reserved') return 'Enter a family wallet that is available for enrolment.';
  if (e.message === 'duplicate') return 'This wallet is already enrolled.';
  if (e.message === 'wallet') return 'The active wallet changed. Connect the right wallet and try again.';
  if (e.message === 'receipt') return 'Refund amount is still loading. Try again.';
  if (e.message === 'unauthorised') return 'This wallet is not authorised to see those amounts.';
  return 'The request could not be completed. Check the current status and try again.';
}

const Heading = ({ children }: { children: React.ReactNode }) => <h1>{children}</h1>;
const EarlyHeading = ({ children }: { children: React.ReactNode }) => <p className="early-heading" role="heading" aria-level={1}>{children}</p>;
function Waiting({ text }: { text: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(value => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return <p className="status working"><span role="status">{text}</span> <span className="elapsed" aria-hidden="true">{seconds} s</span></p>;
}

type Props = { chainId: number; rpc: string; logRpc: string; programmes: Programme[]; /** What the saved files say, so the page is complete from the start. */ outlines: (Outline | null)[]; demoKey?: string; example?: PublicPayment };
export default function Workspace({ chainId, rpc, logRpc, programmes, outlines, demoKey, example }: Props) {
  const known = (index: number) => { const outline = outlines[index]; return outline ? summaryOf(outline) : undefined; };
  const [view, setView] = useState<View>('Home');
  /** False only in the page that the server sends. That page holds every view, and the address decides which one is seen. */
  const [arrived, setArrived] = useState(false);
  const [selection, setSelection] = useState(0);
  const [account, setAccount] = useState('');
  const [network, setNetwork] = useState(0);
  const [state, setState] = useState<ProgrammeState>();
  const [summary, setSummary] = useState<Summary | undefined>(() => known(0));
  const [session, setSession] = useState(0);
  const [demo, setDemo] = useState(false);
  const [attempt, setAttempt] = useState<Attempt>();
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
  const [joint, setJoint] = useState<JointData | undefined>(outlines[0]?.joint);
  const [report, setReport] = useState<Report & { open: boolean }>();
  const [publishing, setPublishing] = useState(false);
  const [family, setFamily] = useState<FamilyData>();
  const generation = useRef(1);
  const walletRead = useRef(0);
  const loading = useRef('');
  const again = useRef(false);
  const selected = useRef(programmes[0].address);
  const shown = useRef('');
  const request = useRef(0);
  const activity = useRef(new Map<string, Promise<ActivityLog>>());
  const fixed = useRef(new Map<string, Fixed>());
  const complete = useRef(new Set<string>());
  const enrolButton = useRef<HTMLButtonElement>(null);
  const lockButton = useRef<HTMLButtonElement>(null);
  const programme = programmes[selection];
  const provider = useMemo(() => rpcProvider(rpc, chainId), [rpc, chainId]);
  const logProvider = useMemo(() => rpcProvider(logRpc, chainId), [logRpc, chainId]);
  const usable = useCallback((p: Programme) => isAddress(p.address) && Number.isSafeInteger(p.block) && p.block >= (chainId === 97 ? 1 : 0), [chainId]);
  const configured = usable(programme);
  const demoReady = isHexString(demoKey, 32) && !!programmes[DEMO_PROGRAMME] && usable(programmes[DEMO_PROGRAMME]);
  const aegis = useMemo(() => configured ? contract(programme.address, provider) : undefined, [configured, programme.address, provider]);
  /** The saved file loads from this site first, so the page has content before any network call. */
  const activityFor = useCallback((p: Programme) => {
    let log = activity.current.get(p.address);
    if (!log) {
      log = fetch(p.exported, { cache: 'no-cache' }).then(response => response.ok ? response.json() as Promise<SavedActivity> : null).catch(() => null)
        .then(saved => { const fresh = new ActivityLog(p, chainId); fresh.adopt(saved); return fresh; });
      activity.current.set(p.address, log);
    }
    return log;
  }, [chainId]);

  useEffect(() => {
    if (family === undefined && refund === undefined && covered === undefined && report === undefined) return;
    const expiry = setTimeout(() => {
      generation.current++;
      setFamily(undefined); setRefund(undefined); setCovered(undefined); setReport(undefined); setPublishing(false); setBusy(''); setNotice('');
    }, 5 * 60_000);
    return () => clearTimeout(expiry);
  }, [family, refund, covered, report]);

  const clear = useCallback(() => {
    generation.current++; setSession(value => value + 1);
    setCovered(undefined); setRefund(undefined); setFamily(undefined); setReport(undefined); setPublishing(false);
    setRole(undefined); setApproved(undefined); setDemo(false); setAttempt(undefined);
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

  const refresh = useCallback(async (force = false) => {
    if (!aegis || (document.hidden && !force)) return;
    // Public activity belongs to the programme, not the private session, so changing tabs never discards it.
    const id = programme.address;
    if (loading.current === id) { again.current ||= force; return; }
    loading.current = id;
    const current = () => selected.current === id;
    try {
      const log = await activityFor(programme);
      if (!current()) return;
      setJoint(log.joint);
      if (log.events.length) setSummary(summarise(log.events));
      if (complete.current.has(id) && shown.current === id && !force) { setRefreshProblem(false); return; }
      if (!fixed.current.has(programme.address)) {
        const ids = await Promise.all((provider === logProvider ? [provider] : [provider, logProvider]).map(source => source.send('eth_chainId', [])));
        if (ids.some(value => Number(BigInt(value)) !== chainId)) throw new Error('network');
        const [close, sweep, cancel, cap, asset, registrar] = await Promise.all([aegis.closesAt(), aegis.sweepDelay(), aegis.cancelDelay(),
          aegis.cap(), aegis.token(), aegis.registrar()]);
        fixed.current.set(programme.address, { close, sweep, cancel, cap, asset, registrar });
      }
      const [, count, locked, active, rounds, block] = await Promise.all([log.update(logProvider), aegis.householdCount(), aegis.locked(),
        aegis.processingRound(), Promise.all(names.map((_, i) => aegis.roundOf(i))), provider.getBlock('latest')]);
      if (!current()) return;
      setSummary(summarise(log.events));
      setState({ ...fixed.current.get(programme.address)!, count: Number(count), locked, rounds, now: BigInt(block!.timestamp),
        active: active.ready ? Number(active.agency) : -1 });
      shown.current = id;
      if (log.finished) complete.current.add(id);
      setRefreshProblem(false);
    } catch { if (current()) setRefreshProblem(true); }
    finally {
      if (loading.current === id) {
        loading.current = '';
        if (again.current) { again.current = false; void refresh(true); }
      }
    }
  }, [aegis, activityFor, chainId, programme, provider, logProvider]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const asset = state?.asset;
  const readRole = useCallback(async () => {
    if (!aegis || !asset || !account || network !== chainId) return;
    const started = generation.current;
    try {
      const [enrolled, id] = await Promise.all([aegis.enrolled(account), aegis.agencyId(account)]);
      const approval = id > 0n ? await token(asset, provider).isOperator(account, programme.address).catch(() => undefined) : undefined;
      if (started !== generation.current) return;
      setRole({ enrolled, agency: Number(id) - 1 }); setApproved(approval);
    } catch { if (started === generation.current) setRefreshProblem(true); }
  }, [aegis, asset, account, network, chainId, provider, programme.address]);
  useEffect(() => { if (view === 'Agency' || view === 'Family') void readRole(); }, [readRole, view, session]);

  // Before the browser paints, so nobody sees Home on the way to another page.
  useLayoutEffect(() => {
    const open = () => {
      const wanted = views.find(tab => tab.toLowerCase() === location.hash.slice(1));
      if (wanted) { clear(); setView(wanted); }
    };
    open(); setArrived(true);
    delete document.documentElement.dataset.view;
    // A button that was clicked too early. Sometimes React repeats that click itself, so it is done here only if nothing has happened shortly after.
    const early = (window as { earlyClick?: () => HTMLElement | undefined }).earlyClick?.();
    if (early && window.event?.type !== 'click') {
      let done = false;
      early.addEventListener('click', () => { done = true; }, { once: true, capture: true });
      setTimeout(() => { if (!done) early.click(); }, 120);
    }
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [clear]);

  // Next.js can write its own title once more while it starts, so this one is kept.
  useEffect(() => {
    const title = view === 'Home' ? HOME_TITLE : `AEGIS | ${view}`, keep = () => { if (document.title !== title) document.title = title; };
    keep();
    const watch = new MutationObserver(keep);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [view]);

  function selectView(next: View) {
    clear(); setView(next); window.scrollTo(0, 0);
    // The browser's own function. Next.js wraps it, and would then read the new title out as an alert.
    History.prototype.replaceState.call(history, history.state, '', next === 'Home' ? location.pathname : `#${next.toLowerCase()}`);
  }
  function selectProgramme(next: number) {
    clear();
    if (next !== selection) { selected.current = programmes[next].address; shown.current = ''; setState(undefined); setSummary(known(next)); setJoint(outlines[next]?.joint); setSelection(next); }
  }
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

  /** The wallet then reports its new network, and the page starts again from there. */
  async function changeNetwork() {
    const source = wallet();
    if (!source) return;
    setProblem('');
    try { await switchNetwork(source, chainId, rpc); } catch (error) { setProblem(message(error)); }
  }

  async function run<T>(perform: (progress: (step: Step) => void) => Promise<T>, apply?: (value: T) => void, success = '', update = true) {
    const current = generation.current;
    if (request.current) {
      // A double click needs no message. After changing tabs, the earlier request is out of sight, so say why nothing happens.
      if (request.current !== current) setProblem(message(new Error('busy')));
      return;
    }
    request.current = current;
    setBusy('Preparing the request.'); setProblem(''); setNotice('');
    try {
      const result = await perform(step => { if (current === generation.current) setBusy(stepText[step]); });
      if (current !== generation.current) return;
      if (success) setNotice(success);
      apply?.(result);
      if (update) await Promise.all([refresh(true), readRole()]);
    } catch (error) { if (current === generation.current) setProblem(message(error)); }
    finally { request.current = 0; if (current === generation.current) setBusy(''); }
  }
  async function action<T>(perform: (session: WalletSession) => Promise<T>, apply?: (value: T) => void, success = '') {
    if (!aegis || !account || network !== chainId) return;
    await run(progress => withWallet({ rpc, chainId, progress }, account, perform), apply, success);
  }
  async function openDemo<T>(work: (source: Parameters<typeof readFamily>[0], session: WalletSession, address: string) => Promise<T>, apply: (value: T) => void) {
    const target = programmes[DEMO_PROGRAMME];
    await run(progress => withDemoFamily({ rpc, chainId, progress }, demoKey!, async session => {
      const log = await activityFor(target);
      return work({ programme: target, log, provider, logProvider }, session, await session.signer.getAddress());
    }), apply, '', false);
  }
  function viewDemo() {
    selectProgramme(DEMO_PROGRAMME); selectView('Family'); setDemo(true);
    void openDemo((source, session, address) => readFamily(source, address, session), setFamily);
  }
  function tryDemo() {
    setAttempt(undefined);
    void openDemo((source, session, address) => tryAnotherFamily(source, address, session), setAttempt);
  }
  const programmeAddress = programme.address as Address;
  const transactionLink = (hash: string) => `https://testnet.bscscan.com/tx/${hash}`;
  const pair = (encryptedValue: Address, contractAddress = programmeAddress) => ({ encryptedValue, contractAddress });
  const agency = role?.agency ?? -1;
  const round = state?.rounds[agency];
  const ownRegistrar = !!state && state.registrar.toLowerCase() === account.toLowerCase();
  const connected = !!account && network === chainId;
  const ready = !!state && !!aegis && connected;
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
    void action(async session => {
      if (await aegis.enrolled(address)) throw new Error('duplicate');
      const [asset, auditor, treasury, agencyRole] = await Promise.all([aegis.token(), aegis.auditor(), aegis.treasury(), aegis.agencyId(address)]);
      if (agencyRole !== 0n || [account, asset, auditor, treasury].some(role => role.toLowerCase() === address.toLowerCase())) throw new Error('reserved');
      const values: Encrypted[] = [{ type: 'euint8', value: BigInt(size) }, ...coverage.map(value => ({ type: 'ebool' as const, value: value === 'yes' }))];
      const input = await session.encrypt(values, programme.address);
      const [sizeHandle, ...flags] = input.encryptedValues;
      await session.send(() => contract(programme.address, session.signer).enrol(address, sizeHandle, flags, input.inputProof, gas));
    }, () => { setAddress(''); setSize(''); setCoverage(['', '', '']); enrolButton.current?.focus(); }, 'Family enrolled.');
  }

  function revealFamily() {
    if (!role?.enrolled) return;
    setFamily(undefined);
    void action(async session => readFamily({ programme, log: await activityFor(programme), provider, logProvider }, account, session), setFamily);
  }

  function fund(event: FormEvent) {
    event.preventDefault();
    if (!state || !round || offerAmount === undefined || (above && !ack)) return;
    void action(async session => {
      const operator = token(state.asset, session.signer);
      if (!(await operator.isOperator(account, programme.address))) {
        await session.send(() => operator.setOperator(programme.address, state.close, gas));
      }
      const input = await session.encrypt([{ type: 'euint64', value: offerAmount }], programme.address);
      await session.send(() => contract(programme.address, session.signer).fund(input.encryptedValues[0], input.inputProof, gas));
    }, undefined, 'Offer submitted. Waiting for the funding proof.');
  }

  function revealRefund() {
    if (!state || !round) return;
    void action(async session => {
      const log = await activityFor(programme);
      await log.update(logProvider);
      const event = log.events.find(item => item.name === (round.status === 5n ? 'RoundCancelled' : 'Settled') && Number(item.args.agency) === agency);
      if (!event) throw new Error('receipt');
      const [transfer] = await transfersTo(provider, logProvider, state.asset, programme.address, account, [event.hash]);
      if (!transfer) throw new Error('receipt');
      const plain = await session.reveal([pair(transfer.amount, state.asset)]);
      return BigInt(plain[transfer.amount] as bigint);
    }, setRefund);
  }

  /** A joint programme only. The agency reads its own two numbers before it decides whether everyone may see them. */
  function revealReport() {
    void action(async session => {
      const { spent, people } = await new Contract(programme.address, jointAbi, provider).reportOf(agency) as { spent: Address; people: Address };
      const plain = await session.reveal([pair(spent), pair(people)]);
      return { spent: BigInt(plain[spent] as bigint), people: BigInt(plain[people] as bigint), open: !!(await readOpened(programme, provider)).reports[agency] };
    }, setReport);
  }
  function publishReport() {
    // It takes about 116,000 gas on testnet. With the usual limit, a wallet would ask for more test BNB than an agency keeps.
    void action(session => session.send(() => new Contract(programme.address, jointAbi, session.signer).openReport({ gasLimit: 500_000 })),
      () => { setPublishing(false); setReport(current => current && { ...current, open: true }); }, 'Your report is public now.');
  }

  // One person can hold two cards, so a joint programme never calls a row a family.
  const [Row, row, rows] = programme.joint ? ['Card', 'card', 'cards'] : ['Family', 'family', 'families'];
  const columns = summary ? [...summary.order, ...names.map((_, i) => i).filter(i => !summary.order.includes(i))] : [];
  const count = Math.max(state?.count ?? 0, summary?.count ?? 0);
  const contractUrl = chainId === 97 && configured ? `https://testnet.bscscan.com/address/${programme.address}` : undefined;
  const listed = !!state?.locked || !!summary?.locked;
  const minutes = (seconds: bigint) => `${Number(seconds) / 60} minutes`;
  const otherAccount = <p className="small">Is another account selected in MetaMask? Click Connect at the bottom of MetaMask.</p>;
  const switchFirst = <p className="error" role="alert">Switch your wallet to the programme network to continue. <button className="outline" onClick={() => void changeNetwork()}>Switch network</button></p>;
  const later = <Later failed={refreshProblem}/>;
  const told = !!summary || !!state;
  /** What everyone can see of the list, in the ink half of the Registrar page. */
  const listFacts = <><h2 className="side-title"><span>{programme.label}.</span> <span>{told ? listed ? 'The list is locked.' : 'The list is open.' : '\u00a0'}</span></h2>
    <div className="side-picture"><SealedList count={count} places={listed ? 0 : Math.max(10, Math.ceil((count + 1) / 10) * 10)} land={!listed}/></div></>;
  const registrarSteps = <ol className="steps"><li><span><b>Add a family.</b> Its wallet, its size and which agencies cover it.</span></li><li><span><b>Check the number.</b> Everyone can see how many families are on the list.</span></li><li><span><b>Lock the list.</b> After that, nobody can add a family.</span></li></ol>;
  /** Every round has ended, so a visitor can only look at what happened. */
  const finished = told && names.every((_, i) => (state ? Number(state.rounds[i].status) : summary!.round(i).status) >= 4);
  const seeRounds = <button onClick={() => selectView('Activity')}>See the rounds in Activity</button>;
  const rounds = <div className="rounds">{names.map((name, i) => { const { status, next } = summary?.round(i) ?? { status: 0, next: 0 };
    return <RoundLine key={name} name={name} status={state ? Number(state.rounds[i].status) : status} next={next} count={count} row={rows} own={i === agency && connected}/>; })}</div>;
  /** The hidden views in the server's page show the programme's name and no second selector. */
  /** A page has one main heading, so the hidden views in the server's page have none yet. */
  const Title = arrived ? Heading : EarlyHeading;
  const page = (tab: View) => <>
      <div className="bar"><div className="scope wrap">{!arrived ? <span className="as-label">Programme <span className="as-select"><span>{programme.label}</span>{programmes.map(({ label }) => <i key={label} aria-hidden="true">{label}</i>)}</span></span> : <label>Programme <select aria-label="Programme" value={selection} onChange={e => selectProgramme(Number(e.target.value))}>
        {programmes.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}</select></label>}
        <span>{chainId === 97 ? 'BSC testnet' : 'Local test chain'}</span>{account && <span className="wallet">Wallet {account.slice(0, 6)}…{account.slice(-4)}</span>}</div></div>
      {!aegis && <div className="wrap unpublished"><p className="notice">This programme has not been published yet.</p></div>}

      {tab === 'Activity' && <section className="activity">
        <div className="on-ink ledger-head"><div className="wrap"><Title>Programme activity</Title>
          <p className="lead">Every row looks the same on purpose. Each enrolled {row} gets the same step in every round, even when that agency does not cover it and the hidden amount is zero. This record shows progress, not who was paid.</p></div>
          <div className={`tape-band ${count ? '' : 'empty-tape'}`}>{summary && count > 0 && <Tape count={count} rounds={columns} done={(family, i) => summary.markers.has(`${family}:${i}`)}/>}</div>
          <div className="wrap"><dl className="summary"><div><dt>{programme.joint ? 'Cards' : 'Enrolled families'}</dt><dd>{summary ? count : later}</dd></div><div><dt>{Row} list</dt><dd>{summary ? listed ? 'Locked' : 'Open' : later}</dd></div>
            <div><dt>Steps recorded</dt><dd>{summary ? `${summary.markers.size.toLocaleString('en-GB')} of ${(count * names.length).toLocaleString('en-GB')}` : later}</dd></div>
            <div><dt>Closes</dt><dd className="date">{state ? formatDate(state.close) : later}</dd></div></dl></div></div>
        {!summary && <div className="wrap ledger-body unread"><p className="loading" role="status">{refreshProblem ? 'The activity of this programme could not be loaded.' : 'Loading programme activity…'}</p></div>}
        {summary && <div className="wrap ledger-body">
          <div className="section-head"><h2>Steps completed</h2>{count > 0 && <span><b className="mark solid"/> Processed <b className="mark"/> Pending</span>}</div>
          {count ? <MoreRows key={`rows ${programme.address}`} count={count} rows={rows}><div className="grid-scroll" tabIndex={0} role="group" aria-label={`${Row} activity grid`}><table className="ledger"><thead><tr><th scope="col">{Row}</th>
            {columns.map(i => { const { status, next } = summary.round(i); return <th scope="col" key={i}>{names[i]}<small>{state?.active === i && status === 2 ? 'Processing' : statusLabels[status]} <span>{next}/{count}</span></small></th>; })}</tr></thead>
            <tbody>{Array.from({ length: count }, (_, h) => <tr key={h}><th scope="row"><i aria-hidden="true"/>{Row} {String(h + 1).padStart(2, '0')}</th>
              {columns.map(i => {
                const done = summary.markers.has(`${h}:${i}`); return <td key={i}><span className={done ? 'mark solid' : 'mark'} aria-label={done ? 'Processed' : 'Pending'} role="img"/></td>;
              })}</tr>)}</tbody></table></div></MoreRows> : <p className="nothing">No {rows} are enrolled yet.<span>The first line appears when the registrar adds a {row}.</span></p>}
          {joint && <JointPanel key={`joint ${programme.address}`} programme={programme} saved={joint} provider={provider} rpc={rpc} chainId={chainId}/>}
          <div className="closing"><div><h2>This programme</h2><dl><Fact name="Rounds">{summary.order.length ? `${summary.order.length} confirmed rounds` : 'No confirmed rounds yet'}</Fact>
            <Fact name="Leftover money">{summary.swept ? 'Leftover money moved to the relief treasury' : 'Leftover money has not moved yet'}</Fact>
            <Fact name="Demo timing">{state ? `${minutes(state.cancel)} to recover a deposit, ${minutes(state.sweep)} before leftover money moves` : later}</Fact>
            <Fact name="Test money">1 test token = 1 UAH</Fact></dl></div>
          <div><h2>Settlement activity</h2>{summary.settlement.length ? <ul>
            {summary.settlement.map((event, i) => <li key={`${event.hash}:${event.args.agency}:${i}`}>
              <span>{event.name === 'Swept' ? 'Treasury transfer recorded' : `${names[Number(event.args.agency)]}, ${event.name === 'Settled' ? 'settlement recorded' : 'round cancelled'}`}</span>
              {event.time !== undefined && <span className="when">{formatDate(BigInt(event.time))}</span>}
              {chainId === 97 && <a href={transactionLink(event.hash)} target="_blank" rel="noreferrer">View transaction</a>}
            </li>)}</ul> : <p>Nothing has been settled yet.</p>}</div></div>
        </div>}
        <div className="wrap onward">{contractUrl && <a className="button outline" href={contractUrl} target="_blank" rel="noreferrer">Public contract</a>}
          <a className="button outline" href="/gifts">See the private gifts</a><a className="button outline" href="/shop">Open a shop’s till</a></div>
      </section>}

      {tab === 'Registrar' && programme.joint && <section className="halves"><div className="half"><Title>Enrolment</Title>
        <p className="lead">Three desks registered the cards in this programme. A contract then compared the cards on encrypted data and locked the list.</p>
        <p>Nobody can add a card here.</p>
        <div><button onClick={() => selectView('Activity')}>See what the comparison found</button></div></div>
        <aside className="half on-ink">{listFacts}{joint && <dl className="facts"><Fact name="Desks">{joint.enrolment.desks}</Fact><Fact name="Cards">{joint.enrolment.cards}</Fact><Fact name="Comparisons">{joint.enrolment.comparisons.toLocaleString('en-GB')}</Fact></dl>}</aside></section>}
      {tab === 'Registrar' && !programme.joint && <section className="halves"><div className="half"><Title>{listed ? 'Enrolment' : 'Enrol families'}</Title>
        {listed && !(ready && ownRegistrar) ? <div className="empty"><p className="lead">The family list is locked, so nobody can add a family now.</p>
          <div className="actions"><button onClick={() => selectView('Activity')}>Follow the rounds in Activity</button>{!account && <button className="outline" onClick={() => void connect()}>Connect the registrar’s wallet</button>}</div>
          {!account && <p className="small">Only the registrar needs to connect the registrar wallet.</p>}{registrarSteps}</div>
        : !connected ? <><p className="lead">The registrar is independent of the agencies. It checks each family once, then locks the list. Its answers are encrypted before they leave the browser.</p>
          <div className="empty"><p>To add families, connect the registrar wallet.</p>
          {account ? switchFirst : <button onClick={() => void connect()}>Connect the registrar’s wallet</button>}
          {registrarSteps}</div></> : !ready ? <p className="loading" role="status">Loading programme status…</p> : !ownRegistrar ? <><p className="lead">This wallet cannot enrol families.</p><p>Only the registrar’s wallet of this programme can. Choose it in your wallet, and this page changes by itself.</p>{otherAccount}</> :
          <>{state?.locked ? <><p className="lead">The list is locked. No more families can be added.</p><div><button onClick={() => selectView('Activity')}>Follow the rounds in Activity</button></div>{registrarSteps}</> :
            <><p className="lead">Add the families approved for this programme, then lock the list.</p><form onSubmit={enrol} className="form"><label>Family wallet<input value={address} onChange={e => setAddress(e.target.value)} placeholder="Wallet address" required autoComplete="off" /></label>
              <label>Family size<input type="number" min="0" max="255" value={size} onChange={e => setSize(e.target.value)} required aria-describedby="size-help" /></label>
              <p id="size-help" className="hint">The limit uses at most 10 people. A size of zero receives no payment.</p>
              <fieldset><legend>Agency coverage</legend>{names.map((name, i) => <div className="flag" role="group" aria-label={name} key={name}><b>{name}</b>{['yes', 'no'].map(v => <label key={v}><input type="radio" name={`flag-${i}`} value={v} checked={coverage[i] === v} onChange={() => setCoverage(current => current.map((old, j) => j === i ? v : old))} required />{v === 'yes' ? 'Yes' : 'No'}</label>)}</div>)}</fieldset>
              <button ref={enrolButton} disabled={!!busy}>Enrol wallet</button></form></>}</>}</div>
            <aside className="half on-ink">{listFacts}
              {ready && ownRegistrar ? <div className="roster"><p><strong className="big">{state?.count}</strong> enrolled wallets</p><p>{state?.locked ? 'Locked' : 'Open for enrolment'}</p>
              {!state?.locked && (!locking ? <><button ref={lockButton} className="outline" disabled={!state?.count || !!busy} onClick={() => setLocking(true)}>Lock the list</button>{!state?.count && <p className="small">Enrol the first family before you lock.</p>}</> :
                <><p>Confirm that enrolment is complete.</p><div className="actions"><button disabled={!!busy} onClick={() => action(s => s.send(() => contract(programme.address, s.signer).lock(gas)), () => setLocking(false), 'The list is locked now.')}>Confirm lock</button><button className="text" onClick={() => { setLocking(false); requestAnimationFrame(() => lockButton.current?.focus()); }}>Back</button></div></>)}</div>
              : <dl className="facts"><Fact name={count ? 'families, all sealed' : 'families so far'}>{told ? count : later}</Fact><Fact name="agencies">{names.length}</Fact><Fact name="names on the chain">0</Fact></dl>}
            </aside>
      </section>}

      {tab === 'Agency' && <section className="halves"><div className="half"><Title>{agency >= 0 ? names[agency] : 'Fund a round'}</Title>
        {!connected ? <><p className="lead">An agency offers one amount for each person. The contract tops up every {row} it covers, and never above the limit.</p>
          <div className="empty">{finished ? <><p>All three rounds are finished, so no agency can make an offer here now.</p>
            <div className="actions">{seeRounds}{!account && <button className="outline" onClick={() => void connect()}>Connect your agency’s wallet</button>}</div>
            {account ? switchFirst : <p className="small">With its own wallet, an agency can still open its refund.</p>}</>
          : <><p>To make an offer, connect your agency wallet.</p>
            {account ? switchFirst : <button onClick={() => void connect()}>Connect your agency’s wallet</button>}</>}
          <ol className="steps"><li><span><b>See how many people you cover.</b> One total. You never see which {rows} they are.</span></li>
            <li><span><b>Offer one amount per person.</b> The contract collects your deposit and tops up each covered {row} to its limit.</span></li>
            <li><span><b>Open your own refund after closing.</b> It is released only when it cannot reveal a single {row}’s payment.</span></li></ol></div></> : !ready || !role ? <p className="loading" role="status">Checking wallet access…</p> : !round || !state ? <><p className="lead">This wallet is not an agency in the selected programme.</p><p>Choose the wallet of one of the three agencies, or another programme.</p>{otherAccount}{finished && <div>{seeRounds}</div>}</> :
          <><p className="lead">Set your offer, follow the round and view your own settlement.</p>
            <dl className="summary"><div><dt>Per-person limit</dt><dd>{money(state.cap)}</dd></div><div><dt>Round status</dt><dd>{statusLabels[Number(round.status)]}</dd></div><div><dt>Wallets processed</dt><dd>{Number(round.next)} / {state.count}</dd></div></dl>
            <p className="agency-context">Closes {formatDate(state.close)}
              {round.status === 0n && state.now < state.close && `. Token approval ${approved === undefined ? 'unavailable' : approved ? 'active' : 'needed'}`}
              {summary?.order.includes(agency) && `. Confirmation order ${summary.order.indexOf(agency) + 1} of ${names.length}`}.</p>
            <div className="work">{!state.locked ? <p className="notice">{programme.joint ? 'Waiting for the card list to be locked.' : 'Waiting for the registrar to lock the list.'}</p> : <>
              {round.status === 0n && <form onSubmit={fund} className="form"><label>Offer per person (UAH)<input inputMode="decimal" value={offer} onChange={e => { setOffer(e.target.value); setAck(false); }} required autoComplete="off" /></label>
                {above && <div className="notice" role="alert"><p>Your offer is above the programme limit. Your per-person offer will be capped at {money(state.cap)}. Your deposit will use the capped rate.</p><label className="inline"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} /> Use the capped rate</label></div>}
                {state.now >= state.close && <p>This programme has closed to new offers.</p>}
                {covered !== undefined && capped !== undefined && <p className="deposit">Required deposit <b>{money(covered * capped)}</b></p>}
                <button disabled={!!busy || offerAmount === undefined || (above && !ack) || state.now >= state.close}>Submit encrypted offer</button>
                {!busy && state.now < state.close && (offerAmount === undefined || (above && !ack)) && <p className="hint">{offerAmount === undefined ? 'Type an amount to submit it.' : 'Accept the capped rate to submit it.'}</p>}</form>}
              {round.status === 1n && <div className="form"><p>Waiting for the funding proof. Recovery opens {formatDate(state.close + state.cancel)}.</p><button disabled={!!busy} onClick={() => action(async s => {
                const proof = await s.proof(round.funded); await s.send(() => contract(programme.address, s.signer).confirmFunding(agency, proof.ok, proof.proof, gas)); return proof.ok;
              }, ok => setNotice(ok ? 'Funding confirmed.' : 'The full deposit was not collected. Check your balance and approval before retrying.'))}>Confirm funding</button>
              {state.now >= state.close + state.cancel && <button className="outline" disabled={!!busy} onClick={() => action(s => s.send(() => contract(programme.address, s.signer).cancelUnconfirmed(agency, gas)), undefined, 'This round was cancelled.')}>Cancel unconfirmed round</button>}</div>}
              {round.status === 2n && <p className="notice">{state.active === agency ? 'This round is ready to process.' : 'Earlier confirmed rounds are still processing.'}</p>}
              {round.status === 3n && <p className="notice">Payments processed. Waiting for settlement.</p>}
              {round.status >= 4n && <div className="task"><h2>{round.status === 4n ? 'Settlement' : 'Returned deposit'}</h2><button className="outline" disabled={!!busy} onClick={revealRefund}>{round.status === 4n ? 'Reveal my refund' : 'Reveal returned deposit'}</button>
                {refund !== undefined && <p className="notice">{refund === 0n && round.status === 4n ? zeroRefund : money(refund)}</p>}</div>}
              {programme.joint && round.status === 4n && <div className="task"><h2>My report</h2>
                {!report ? <button className="outline" disabled={!!busy} onClick={revealReport}>Open my report in private</button> : <>
                  <p className="notice">{reportText(report)}</p>
                  {report.open ? <p>This report is public.</p> : !publishing ? <><p>Only your agency can see this now.</p><button disabled={!!busy} onClick={() => setPublishing(true)}>Publish my report</button></> :
                    <><p>Everyone will see what you spent and how many people you helped. No family is shown. You cannot take it back.</p>
                      <div className="actions"><button disabled={!!busy} onClick={publishReport}>Yes, publish it</button> <button className="text" disabled={!!busy} onClick={() => setPublishing(false)}>Back</button></div></>}</>}</div>}
            </>}</div></>}</div>
            <aside className="half on-sand">
              {connected && ready && role && round && state ? <>
                {state.locked && round.status === 0n && <div className="offer-pile"><Stack room={LIMIT_SHEETS + 22} open={offerAmount === undefined || above ? 0 : Math.max(0, LIMIT_SHEETS - sheetsFor(offerAmount, state.cap))}
                  layers={offerAmount === undefined ? [] : [{ sheets: Math.min(LIMIT_SHEETS, sheetsFor(offerAmount, state.cap)), tone: 'blue' }, { sheets: above ? Math.min(20, sheetsFor(offerAmount - state.cap, state.cap)) : 0, tone: 'hot' }]}/>
                  <p>{offerAmount === undefined ? 'Your offer for one person appears here, against the limit.' : above ? 'The part above the limit will not be paid.' : 'Your offer for one person. What a family already has counts too, so it may receive less.'}</p></div>}
                <div className="covered"><h2>Covered people</h2><p>Only your agency can see this total.</p>
                {covered !== undefined ? <p className="big">{covered.toString()}</p> : <><button className="outline" disabled={!state.locked || !!busy} onClick={() => action(async s => BigInt((await s.reveal([pair(round.covered)]))[round.covered] as bigint), setCovered)}>Reveal covered people</button>{!state.locked && <p className="small">The total opens when the list is locked.</p>}</>}</div>
                {(!state.locked || round.status !== 0n) && rounds}</>
              : <><h2 className="side-title"><span>{programme.label}.</span> <span>Three rounds, one after another.</span></h2>{rounds}
                <dl className="facts"><Fact name="limit per person">{state ? uah(money(state.cap)) : later}</Fact><Fact name={rows}>{told ? count : later}</Fact></dl></>}
            </aside></section>}

      {tab === 'Family' && <section className="halves"><div className="half"><Title>Your support</Title><p className="lead">See what this programme has paid your family and how much of your limit remains.</p>
        {demo && <p className="notice"><b>Normal connection.</b> You are viewing a demo family. This page uses a public test key for a synthetic family, so anyone can open this one record. A real family’s key stays in its own wallet.</p>}
        {!demo && (!connected ? <div className="empty"><p>To see your payments, connect the wallet you enrolled with.</p>
          <p>Your payments are stored encrypted. Only your wallet can open them. No agency can open your record, and you cannot open another family’s.</p>
          {account ? switchFirst : <button onClick={() => void connect()}>Connect the family’s wallet</button>}
          {demoReady && <div className="demo-choice"><h2>Or look at a demo family</h2><p>No wallet needed. It uses a public test key for a synthetic family.</p>
            <div className="actions"><a className="button outline" href="/family?demo">Open it over a private connection</a>
            <button className="text" onClick={viewDemo} disabled={!!busy}>View as a demo family</button></div><p className="small">The second one uses a normal connection, for comparison. The servers that answer can then see your internet address.</p></div>}</div>
          : !ready || !role ? <p className="loading" role="status">Checking wallet access…</p> : !role.enrolled ? <><p className="notice">This wallet is not enrolled in the selected programme.</p>{otherAccount}</>
          : !family && <div className="actions"><button disabled={!!busy} onClick={revealFamily}>View my payments</button></div>)}
        {demo && !family && !busy && <div className="actions"><button onClick={viewDemo}>View as a demo family</button></div>}
        {family && <>{programme.joint && family.size === 0n ? <p className="notice">This card has no limit of its own. If you registered at another desk, your money is on your first card. If not, ask the desk to check it.</p> : <>
          <dl className="family-story"><div><dt>Received earlier</dt><dd>{money(family.earlier)}</dd></div><div><dt>Received now</dt><dd>{money(family.now)}</dd></div><div className="total"><dt>Total received</dt><dd>{money(family.total)}</dd></div><div><dt>Your family limit</dt><dd>{money(family.limit)}</dd></div></dl>
          <p className="small">“Received now” is the latest payment that added to the total. Family size {family.size.toString()}. Remaining {money(family.limit - family.total)}.</p>
          {!family.receipts.length ? <p>No payments have been processed yet.</p> : <details><summary>Private receipts</summary><ul className="receipts">{family.receipts.map((receipt, i) => <li key={i}><span>{names[receipt.agency]}</span> <b>{money(receipt.value)}</b>{receipt.time !== undefined && <span>{formatDate(BigInt(receipt.time))}</span>}</li>)}</ul></details>}</>}
          {demo ? <div className="task attempt"><h2>Now try to look at someone else</h2>
            <p>This sends a real request, with the same key, to open a payment made to a different family.</p>
            <button className="outline" disabled={!!busy} onClick={tryDemo}>Try to open another family’s payment</button>
            {attempt && <p className={attempt === 'refused' ? 'notice' : 'error'} role="status">{attemptText[attempt]}</p>}</div>
            : <div className="private-actions"><button className="outline" onClick={() => setFamily(undefined)}>Hide my payments</button>
              <button className="text" disabled={!!busy} onClick={revealFamily}>Refresh private receipts</button></div>}</>}</div>
        <aside className="half on-sand"><FamilyPile record={family && family.limit > 0n ? family : undefined}/>
          {!family && <dl className="facts"><Fact name="limit for one person">{state ? uah(money(state.cap)) : later}</Fact><Fact name={`${rows} on the list`}>{told ? count : later}</Fact></dl>}</aside>
      </section>}
  </>;
  return <>
    <a className="skip" href="#content">Skip to content</a>
    <header className={view === 'Home' ? 'mast floating' : 'mast'}><div className="mast-inner"><a className="brand" href="/" onClick={event => { event.preventDefault(); selectView('Home'); }}><Logo/></a><nav aria-label="Programme screens">
      {views.map(tab => <button key={tab} aria-current={view === tab ? 'page' : undefined} onClick={() => selectView(tab)}>{tab}</button>)}
    </nav><button className="outline connect" onClick={() => { if (account) { clear(); setAccount(''); } else void connect(); }}>
      {account ? 'Hide wallet' : 'Connect wallet'}</button></div></header>
    <main id="content" className={view === 'Home' ? 'home-page' : 'workspace'}>
      <div className="messages">
        {problem && <p className="error" role="alert"><span>{problem}</span> <button className="text" onClick={() => { setProblem(''); void refresh(true); }}>Dismiss</button></p>}
        {view !== 'Home' && refreshProblem && <p className="error" role="alert">Updates paused. {summary && 'You are seeing the last saved activity. '}<button className="text" onClick={() => void refresh(true)}>Retry</button></p>}
        {busy && <Waiting key={busy} text={busy}/>}{notice && <p className="status" role="status"><span>{notice}</span> <button className="text" onClick={() => setNotice('')}>Close</button></p>}
      </div>
      {view === 'Home' && <Home contractUrl={contractUrl} onActivity={() => selectView('Activity')} demo={demoReady} example={example}/>}
      {/* The chosen view keeps the elements that the server sent, so a click during the start is never lost. */}
      {views.slice(1).map(tab => (view === tab || !arrived) && <div key={tab} className={arrived ? 'workspace' : 'workspace first-view'} data-for={tab.toLowerCase()}>{page(tab)}</div>)}
    </main>
    <Footer local={chainId !== 97} contractUrl={contractUrl} demo={demoReady} onView={selectView}/>
  </>;
}
