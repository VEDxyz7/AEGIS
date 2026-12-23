import simulation from './simulation.json';

const LIMIT = 12_300, FIRST = 10_800;
const uah = (amount: number) => `UAH ${amount.toLocaleString('en-GB')}`;
const outcomes = [
  { name: 'No check', second: LIMIT, result: `Pays the second offer in full. That is ${uah(FIRST)} over the limit.` },
  { name: 'Shared records', second: 0, result: `Sees the first payment and refuses the second. The family is still owed ${uah(LIMIT - FIRST)}.` },
  { name: 'AEGIS', second: LIMIT - FIRST, result: `Pays exactly ${uah(LIMIT - FIRST)}. The family reaches its limit and neither agency sees the other’s payment.` },
];
const access = [
  ['Family', 'Its own size, limit, payments and total', 'Any other family’s record'],
  ['Agency', 'How many people it covers in total, and its own refund', 'Which families it covers, or any family’s payment'],
  ['Registrar', 'The family size and coverage it enters at enrolment', 'Any payment'],
  ['Auditor', 'Totals for each agency', 'Any single family’s record'],
  ['Public', 'Enrolled wallets and the progress of each round', 'Any payment amount'],
];
const share = (amount: number) => `${amount / (FIRST + LIMIT) * 100}%`;

export function Home({ contractUrl, onActivity, demo }: { contractUrl?: string; onActivity: () => void; demo: boolean }) {
  return <div className="home">
    <section className="lead">
      <h1>Duplicate checks stop the second payment. AEGIS gets it right.</h1>
      <p className="claim">Overlap is a proven, multi-million-dollar problem. Today’s fix exposes families’ records and can cut off people who are still owed money. AEGIS stops the overlap without doing either.</p>
      <div className="actions">
        {/* A plain link, because the family page's browser rules start with a full page load. */}
        {demo && <a className="button" href="/family?demo">View as a demo family</a>}
        <button className={demo ? 'outline' : undefined} onClick={onActivity}>See live activity</button>
        {contractUrl && <a href={contractUrl} target="_blank" rel="noreferrer">Public contract</a>}
      </div>
    </section>

    <section aria-labelledby="example">
      <h2 id="example">One person, two agencies</h2>
      <p>The programme limit is {uah(LIMIT)} for one person. A family of one has already received {uah(FIRST)}. A second agency then offers {uah(LIMIT)}.</p>
      <div className="outcomes">
        <p className="limit-label" aria-hidden="true"><span style={{ left: share(LIMIT) }}>Limit {uah(LIMIT)}</span></p>
        {outcomes.map(({ name, second, result }) => <div className="outcome" key={name}>
          <h3>{name}</h3>
          <div className="bar" aria-hidden="true">
            <span className="first" style={{ width: share(FIRST) }}/>
            <span className="within" style={{ width: share(Math.min(second, LIMIT - FIRST)) }}/>
            <span className="over" style={{ width: share(Math.max(0, FIRST + second - LIMIT)) }}/>
            <i style={{ left: share(LIMIT) }}/>
          </div>
          <p>{result}</p>
        </div>)}
        <p className="key" aria-hidden="true"><span><b className="first"/> First payment</span><span><b className="within"/> Second, within the limit</span><span><b className="over"/> Over the limit</span></p>
      </div>
    </section>

    <section aria-labelledby="scale">
      <h2 id="scale">The same three rules at scale</h2>
      <p>In a simulation matched to WFP’s published totals, AEGIS stopped the same overlap without showing any agency another’s records.</p>
      <div className="table-scroll" tabIndex={0} role="group" aria-label="Simulation results"><table className="plain"><thead><tr><th scope="col">Rule</th><th scope="col">Paid above the limit</th><th scope="col">Still owed to families</th><th scope="col">Records shown to other agencies</th></tr></thead>
        <tbody>{simulation.policies.map(policy => <tr key={policy.policy}><th scope="row">{policy.policy}</th>
          <td>{uah(policy.aboveLimit.median)}</td><td>{uah(policy.stillOwed.median)}</td><td>{policy.visibleRecords.median}</td></tr>)}</tbody></table></div>
      <p className="small">Middle result of {simulation.runs} runs with {simulation.households.toLocaleString('en-GB')} synthetic families, {simulation.overlapHouseholds} of them offered aid twice. The overlap total comes from WFP’s 2022 Ukraine figures, scaled down 1,000 times. Family sizes are our assumption, and so is a partial first payment of {simulation.firstShare}% for {simulation.partialShare}% of the overlapping families. “Shared records” is our model of a duplicate check, not a description of a real system. The zeros for AEGIS follow from its payment rule. They are not a finding.</p>
    </section>

    <section aria-labelledby="access">
      <h2 id="access">Who can see what</h2>
      <div className="table-scroll" tabIndex={0} role="group" aria-label="Who can see what"><table className="plain"><thead><tr><th scope="col">Who</th><th scope="col">Can see</th><th scope="col">Cannot see</th></tr></thead>
        <tbody>{access.map(([who, can, cannot]) => <tr key={who}><th scope="row">{who}</th><td>{can}</td><td>{cannot}</td></tr>)}</tbody></table></div>
    </section>
    <p className="small">This demo uses made-up families, fictional agencies and test money. 1 test token = 1 UAH.</p>
  </div>;
}
