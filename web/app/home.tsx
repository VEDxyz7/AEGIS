import simulation from './simulation.json';
import type { PublicPayment } from './facts';
import { LIMIT_SHEETS, Box, Envelope, Route, Slip, Stack, Tape, TillFace } from './draw';
import { ClosedBlock, EightShops, EqualParts, GiftSlips, HiddenList, Records, SHARED } from './home/pictures';
import { move, settle, useScrub } from './home/scrub';
import { Story } from './home/story';
import { clamp, step } from './home/timeline';
import './home/home.css';

const LIMIT = 12_300, FIRST = 10_800, SHEET = LIMIT / LIMIT_SHEETS;
/** The space between UAH and the number never breaks. */
const uah = (amount: number) => `UAH\u00a0${amount.toLocaleString('en-GB')}`;
/** About how many dollars, as fixed text. The rate and its date are in docs/DATA.md. Only Home shows dollars, because every other page shows the exact amounts on the chain. */
const Usd = ({ children }: { children: string }) => <small className="usd">about&nbsp;${children}</small>;
const access = [
  ['Family', 'Its own size, limit, payments and total', 'Any other family’s record'],
  ['Agency', 'How many people it covers in total, and its own refund', 'Which families it covers, or any family’s payment'],
  ['Registrar', 'The family size and coverage it enters at enrolment', 'Any payment'],
  ['Auditor', 'Totals for each agency', 'Any single family’s record'],
  ['Public', 'Enrolled wallets and the progress of each round', 'Any payment amount'],
];

function Claim() {
  const count = 22, ref = useScrub<HTMLDivElement>((progress, band) => {
    band.querySelectorAll('.record').forEach((record, i) => record.classList.toggle('open', progress * (count + 3) < i + 1));
  }, { from: .72, to: .12 });
  return <section className="claim" aria-labelledby="problem">
    <h2 id="problem" className="sr-only">The problem</h2>
    <p className="wrap">Overlap is a proven, multi-million-dollar problem. Today’s fix exposes families’ records and can cut off people who are still owed money. <span>AEGIS stops the overlap without doing either.</span></p>
    <div className="records-band" ref={ref} aria-hidden="true"><Records count={count}/></div>
  </section>;
}

const first = FIRST / SHEET, second = (LIMIT - FIRST) / SHEET, room = first + LIMIT_SHEETS + 1;
const cases = [
  { name: 'No check', result: `${uah(FIRST)} too much`, tone: 'bad', text: `Pays the second offer in full. That is ${uah(FIRST)} over the limit.` },
  { name: 'Shared records', result: `${uah(LIMIT - FIRST)} missing`, tone: '', text: `Sees the first payment and refuses the second. The family is still owed ${uah(LIMIT - FIRST)}.` },
  { name: 'AEGIS', result: 'Exactly the limit', tone: 'good', text: `Pays exactly ${uah(LIMIT - FIRST)}. The family reaches its limit and neither agency sees the other’s payment.` },
];
function TwoAgencies() {
  // The second payment arrives at all three stacks at the same time.
  const ref = useScrub<HTMLElement>((progress, section) => {
    section.querySelectorAll('.case').forEach((element, which) => {
      const sheets = element.querySelectorAll('.stack > .sheet');
      for (let i = first; i < sheets.length; i++) { const k = clamp((progress - .06 - (i - first) * .0165) / .14); move(sheets[i], 0, -(1 - settle(k)) * 84, Math.min(1, k * 4)); }
      if (which !== 1) return;
      const come = settle((progress - .06) / .2), go = clamp((progress - .3) / .22);
      move(element.querySelector('.refused'), go * go * 190, -(1 - come) * 60 - go * 12, Math.min(1, come * 3) * (1 - go));
      (element.querySelector('.open-sheets') as SVGElement).style.opacity = String(clamp((progress - .4) / .12));
    });
  }, { sticky: true, from: .7, to: .3 });
  return <section className="two-agencies on-sand" ref={ref} aria-labelledby="example"><div className="hold"><div className="wrap">
    <div className="section-top"><h2 id="example">One person, two&nbsp;agencies</h2>
      <div className="top-words"><p className="lead">Amounts are in Ukrainian hryvnia (UAH). The limit is {uah(LIMIT)} <Usd>273</Usd> for one person. The first agency has already paid {uah(FIRST)} <Usd>240</Usd>. Now a second one offers {uah(LIMIT)}. One sheet is {uah(SHEET)}.</p>
      <p className="small">{uah(LIMIT)} for three months is UNHCR’s 2026 rate for one person in Ukraine.</p></div></div>
    <div className="cases">{cases.map(({ name, result, tone, text }, i) => <div className="case" key={name}>
      <div className="case-picture"><Stack room={room} layers={[{ sheets: first, tone: 'ink' }, ...i === 1 ? [] : [{ sheets: second, tone: 'blue' as const }], ...i === 0 ? [{ sheets: first, tone: 'hot' as const }] : []]} open={i === 1 ? second : 0} openTone="red">
        {i === 1 && <g className="refused">{Array.from({ length: second }, (_, n) => <Box key={n} w={84} d={84} h={4.7} z={(first + 5 + n) * 5.4} tone="blue" odd={n % 2 > 0}/>)}</g>}</Stack></div>
      <div className="case-words"><h3>{name}</h3><p className={`result ${tone}`}>{result}{i === 1 && <> <Usd>33</Usd></>}</p><p>{text}</p></div></div>)}</div>
  </div></div></section>;
}

const short = (hash: string) => `${hash.slice(0, 10)}…${hash.slice(-8)}`;
function Zama({ contractUrl, example, live }: { contractUrl?: string; example?: PublicPayment; live: boolean }) {
  const ref = useScrub<HTMLElement>((progress, section) => {
    [1, 2, 3].forEach(n => { const k = settle((progress - .02 - (n - 1) * .12) / .4); move(section.querySelector(`.in-${n}`), -(1 - k) * 150, -(1 - k) * 75, Math.min(1, k * 2)); });
    const out = settle((progress - .6) / .4);
    move(section.querySelector('.out'), -(1 - out) * 64, -(1 - out) * 32, step(out, 0, .35));
  }, { from: .7, to: .05 });
  return <article className="scene zama on-ink" ref={ref}><div className="wrap">
    <div className="scene-words"><h2 id="private">What keeps it&nbsp;private</h2><h3>Zama</h3>
      <p className="lead">Limits and payments stay encrypted, and the contract still does the sum.</p>
      {example && <dl className="public-record"><dt>What everyone sees of one payment</dt><dd title={example.amount}>{live ? <a href={`https://testnet.bscscan.com/tx/${example.hash}`} target="_blank" rel="noreferrer">{short(example.amount)}</a> : short(example.amount)}</dd></dl>}
      {contractUrl && <a className="button outline" href={contractUrl} target="_blank" rel="noreferrer">Public contract</a>}</div>
    <ClosedBlock/></div></article>;
}
function Nym({ demo }: { demo: boolean }) {
  const ref = useScrub<HTMLElement>((progress, section) => section.querySelectorAll<SVGElement>('.leg').forEach(leg => { leg.style.strokeDashoffset = String(1 - clamp(progress * 5.4 - Number(leg.style.getPropertyValue('--leg')))); }), { from: .7, to: .1 });
  return <article className="scene nym" ref={ref}><div className="wrap"><div className="scene-picture"><Route state="on"/><p aria-hidden="true"><span>The family’s phone</span><span>Nym</span><span>The servers</span></p></div>
    <div className="scene-words"><h3>Nym</h3><p className="lead">The family page sends its requests through Nym, so the servers that answer do not see the family’s internet address.</p>
      <a className="button outline" href={demo ? '/family?demo' : '/family'}>{demo ? 'Open the demo family' : 'Open the family page'}</a></div></div></article>;
}
function Zcash() {
  const ref = useScrub<HTMLElement>((progress, section) => section.querySelectorAll('.slip > g').forEach((slip, i, all) => {
    const k = settle((progress - Math.abs(i - (all.length - 1) / 2) * .09) / .55); move(slip, 0, (1 - k) * 300);
  }), { from: .8, to: .2 });
  return <article className="scene zcash on-sand" ref={ref}><div className="wrap"><div className="scene-words"><h3>Zcash</h3><p className="lead">Donors give in Zcash, so nobody can see who gave.</p><a className="button outline" href="/gifts">See the private gifts</a></div></div><GiftSlips count={7}/></article>;
}

function Rules({ onActivity }: { onActivity: () => void }) {
  const list = useScrub<HTMLElement>((progress, part) => { part.querySelector<SVGElement>('.thread')!.style.strokeDashoffset = String(1 - clamp((progress - .1) / .7)); part.classList.toggle('matched', progress > .72); }, { from: .75, to: .3 });
  const parts = useScrub<HTMLElement>((progress, part) => {
    // What the first agency paid too much moves over, and the piles end equal.
    const k = step(progress, .12, .8);
    part.querySelectorAll('.moves').forEach(sheet => move(sheet, -(1 - k) * 220, -(1 - k) * (SHARED.first - SHARED.second) / 2 * 9.4 - Math.sin(k * Math.PI) * 30));
    part.querySelector<SVGElement>('.level')!.style.opacity = String(step(progress, .78, .95));
  }, { from: .8, to: .3 });
  return <section className="rules wrap" aria-labelledby="more">
    <h2 id="more">More than one&nbsp;limit</h2>
    <article className="rule rule-list on-sand" ref={list}><HiddenList/><div><p className="lead">Each desk keeps its own list. AEGIS finds a person who is on two of them, and no desk or agency is told who it is.</p>
      <button className="text" onClick={onActivity}>See the hidden list in Activity</button></div></article>
    <article className="rule rule-parts on-ink" ref={parts}><EqualParts/><div><p>It makes no difference which agency pays first. When the programme closes, agencies that helped the same family pay equal parts.</p>
      <button className="text" onClick={onActivity}>See the reports in Activity</button></div></article>
    <article className="rule rule-shop"><EightShops/><div><p>A family can pay a shop, and nobody else learns which shop or how much.</p><a href="/shop">Open a shop’s till</a></div></article>
  </section>;
}

const UNIT = 10_000, axis = { left: 200_000, right: 1_150_000 }, place = (amount: number) => `${(amount + axis.left) / (axis.left + axis.right) * 100}%`;
const columns = ['Paid above the limit', 'Still owed to families', 'Records shown to other agencies'];
function Scale() {
  const ref = useScrub<HTMLDivElement>((progress, chart) => chart.querySelectorAll<HTMLElement>('.sheets').forEach(bar => { bar.style.clipPath = `inset(0 ${bar.classList.contains('owed') ? 0 : (1 - settle(progress / .9)) * 100}% 0 ${bar.classList.contains('owed') ? (1 - settle((progress - .3) / .6)) * 100 : 0}%)`; }), { from: .8, to: .35 });
  return <section className="at-scale on-ink" aria-labelledby="scale"><div className="wrap">
    <div className="section-top"><h2 id="scale">The same three rules at&nbsp;scale</h2><div className="top-words"><p className="lead">In a simulation matched to WFP’s published totals, AEGIS stopped the same overlap without showing any agency another’s records.</p>
      <p className="small">WFP’s report counted about $35 million of double payments prevented by WFP’s own system in Ukraine in four months of 2022.</p></div></div>
    <div className="chart" ref={ref} aria-hidden="true">
      <p className="axis"><span style={{ right: `calc(100% - ${place(0)} + 14px)` }}>Still owed to families</span><span style={{ left: `calc(${place(0)} + 14px)` }}>Paid above the limit</span></p>
      {simulation.policies.map(({ policy, aboveLimit, stillOwed, visibleRecords }) => { const bad = aboveLimit.median > 0, owed = stillOwed.median > 0, value = bad ? aboveLimit : stillOwed;
        return <div className="line" key={policy}><span className="who">{policy}</span><div className="track"><i className="zero" style={{ left: place(0) }}/>
          {bad && <span className="sheets above" style={{ left: place(0), width: `calc(${place(value.median)} - ${place(0)})`, '--count': Math.round(value.median / UNIT) } as React.CSSProperties}/>}
          {owed && <span className="sheets owed" style={{ left: place(-value.median), width: `calc(${place(0)} - ${place(-value.median)})`, '--count': Math.round(value.median / UNIT) } as React.CSSProperties}/>}
          {(bad || owed) && <i className="spread" style={bad ? { left: place(value.p05), width: `calc(${place(value.p95)} - ${place(value.p05)})` } : { left: place(-value.p95), width: `calc(${place(-value.p05)} - ${place(-value.p95)})` }}/>}
          {!bad && !owed && <span className="exact" style={{ left: place(0) }}/>}
          <b style={bad ? { left: place(0) } : { left: `calc(${place(0)} + 20px)` }} className={bad ? 'inside' : undefined}>{bad ? uah(aboveLimit.median) : owed ? `${uah(stillOwed.median)}, and ${visibleRecords.median} records shown` : 'Nothing above, nothing owed, no record shown'}</b></div></div>; })}
      <p className="small">One sheet is {uah(UNIT)}. The thin line holds 90 of 100 runs.</p></div>
    <div className="table-scroll" tabIndex={0} role="group" aria-label="Simulation results"><table className="plain results" role="table"><thead><tr><th scope="col">Rule</th>{columns.map(name => <th scope="col" key={name}>{name}</th>)}</tr></thead>
      <tbody>{simulation.policies.map(({ policy, aboveLimit, stillOwed, visibleRecords }) => <tr key={policy} role="row"><th scope="row" role="rowheader">{policy}</th>
        {[uah(aboveLimit.median), uah(stillOwed.median), visibleRecords.median].map((value, i) => <td key={i} role="cell" className="uah" data-name={columns[i]}>{value}</td>)}</tr>)}</tbody></table></div>
    <p className="small">Middle result of {simulation.runs} runs with {simulation.households.toLocaleString('en-GB')} synthetic families, {simulation.overlapHouseholds} of them offered aid twice. The overlap total comes from WFP’s 2022 Ukraine figures, scaled down 1,000 times. Family sizes are our assumption, and so is a partial first payment of {simulation.firstShare}% for {simulation.partialShare}% of the overlapping families. “Shared records” is our model of a duplicate check, not a description of a real system. The zeros for AEGIS follow from its payment rule. They are not a finding.</p>
  </div></section>;
}

function Access() {
  return <section className="access" aria-labelledby="access"><div className="wrap"><div className="section-top"><h2 id="access">Who can see&nbsp;what</h2><p className="lead">The same payment, as five people see it. Only the family’s own wallet opens it.</p></div>
    <div role="table" aria-labelledby="access" className="five"><div role="row" className="sr-only"><span role="columnheader">Who</span><span role="columnheader">Can see</span><span role="columnheader">Cannot see</span></div>
      {access.map(([who, can, cannot]) => <div role="row" key={who} className={who === 'Family' ? 'opens' : undefined}>
        <svg viewBox="-6 -44 60 104" aria-hidden="true" focusable="false">{who === 'Family' && <><path className="lid" d="M0 0L24 -27L48 0Z"/><path className="letter" d="M5 -34H43V40H5Z"/><text x="24" y="-20">UAH</text><text x="24" y="-7.500">1,500</text></>}<Envelope open={who === 'Family'}/></svg>
        <p role="rowheader" className="who">{who}</p><p role="cell"><b>Sees</b> {can}</p><p role="cell"><b>Never sees</b> {cannot}</p></div>)}</div>
  </div></section>;
}

function TryIt({ demo, onActivity }: { demo: boolean; onActivity: () => void }) {
  return <section className="try on-blue" aria-labelledby="try"><div className="wrap"><h2 id="try">Try it</h2>
    <div className="doors">
      {/* A plain link, because the family page's browser rules start with a full page load. */}
      {demo && <a className="door door-main" href="/family?demo"><Stack layers={[{ sheets: first, tone: 'ink' }, { sheets: second, tone: 'blue' }]}/><span><b>View as a demo family</b><span>Open one encrypted record over Nym. No wallet needed.</span></span></a>}
      <button className="door" onClick={onActivity}><span><b>See live activity</b><span>Every step on BSC testnet, and nothing about who was paid.</span></span><Tape count={6} rounds={[0, 1, 2]} done={() => true}/></button>
      <a className="door" href="/gifts"><span><b>Private gifts</b><span>Six counted gifts without a sender, and one public answer.</span></span>
        <svg className="door-slips" viewBox="0 0 324 170" aria-hidden="true" focusable="false"><Slip x={0} y={14}/><Slip x={152} y={0}/></svg></a>
      <a className="door" href="/shop"><span><b>A shop’s till</b><span>Check a payment by its number, as a shop does.</span></span><TillFace number="1"/></a>
    </div></div></section>;
}

export function Home({ contractUrl, onActivity, demo, example }: { contractUrl?: string; onActivity: () => void; demo: boolean; example?: PublicPayment }) {
  return <div className="home">
    <Story><h1 id="title">One shared limit. <br/>No shared records.</h1></Story>
    <Claim/>
    <TwoAgencies/>
    <section aria-labelledby="private"><Zama contractUrl={contractUrl} example={example} live={!!contractUrl}/><Nym demo={demo}/><Zcash/></section>
    <Rules onActivity={onActivity}/>
    <Scale/>
    <Access/>
    <TryIt demo={demo} onActivity={onActivity}/>
  </div>;
}
