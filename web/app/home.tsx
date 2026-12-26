import simulation from './simulation.json';
import { Story } from './home/story';
import './home/home.css';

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

export function Home({ contractUrl, onActivity, demo, network }: { contractUrl?: string; onActivity: () => void; demo: boolean; network: string }) {
  return <div className="home">
    <Story>
      <h1 id="title">One shared limit. <br/>No shared records.</h1>
      <div className="start">
        <div className="actions">
          {/* A plain link, because the family page's browser rules start with a full page load. */}
          {demo && <a className="button" href="/family?demo">View as a demo family</a>}
          <button className={demo ? 'outline' : undefined} onClick={onActivity}>See live activity</button>
        </div>
        <p className="labels">Made-up families and test money. {network}.</p>
      </div>
    </Story>

    <div className="calm">
      <section className="claim" aria-labelledby="claim">
        <h2 id="claim">Duplicate checks stop the second payment. AEGIS gets it right.</h2>
        <p>Overlap is a proven, multi-million-dollar problem. Today’s fix exposes families’ records and can cut off people who are still owed money. AEGIS stops the overlap without doing either.</p>
      </section>

      <section aria-labelledby="example">
        <h2 id="example">One person, two agencies</h2>
        <p className="lead">The programme limit is {uah(LIMIT)} for one person. A family of one has already received {uah(FIRST)}. A second agency then offers {uah(LIMIT)}.</p>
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

      <section aria-labelledby="private">
        <h2 id="private">What keeps it private</h2>
        <dl className="rows">
          <div><dt>Zama</dt><dd>Limits and payments stay encrypted, and the contract still does the sum.</dd>
            {contractUrl && <dd><a href={contractUrl} target="_blank" rel="noreferrer">Public contract</a></dd>}</div>
          <div><dt>Nym</dt><dd>The family page sends its requests through Nym, so the servers that answer do not see the family’s internet address.</dd>
            <dd><a href={demo ? '/family?demo' : '/family'}>{demo ? 'Open the demo family' : 'Open the family page'}</a></dd></div>
          <div><dt>Zcash</dt><dd>Donors give in Zcash, so nobody can see who gave.</dd>
            <dd><a href="/gifts">See the private gifts</a></dd></div>
        </dl>
      </section>

      <section className="beside" aria-labelledby="more">
        <h2 id="more">More than one limit</h2>
        <div className="parts">
          <p>Each desk keeps its own list. AEGIS finds a person who is on two of them, and no desk or agency is told who it is. <button className="text" onClick={onActivity}>See the hidden list in Activity</button></p>
          <p>It makes no difference which agency pays first. When the programme closes, agencies that helped the same family pay equal parts. <button className="text" onClick={onActivity}>See the reports in Activity</button></p>
          <p>A family can pay a shop, and nobody else learns which shop or how much. <a href="/shop">Open a shop’s till</a></p>
        </div>
      </section>

      <section aria-labelledby="scale">
        <h2 id="scale">The same three rules at scale</h2>
        <p className="lead">In a simulation matched to WFP’s published totals, AEGIS stopped the same overlap without showing any agency another’s records.</p>
        <div className="table-scroll" tabIndex={0} role="group" aria-label="Simulation results"><table className="plain figures"><thead><tr><th scope="col">Rule</th><th scope="col">Paid above the limit</th><th scope="col">Still owed to families</th><th scope="col">Records shown to other agencies</th></tr></thead>
          <tbody>{simulation.policies.map(policy => <tr key={policy.policy}><th scope="row">{policy.policy}</th>
            <td>{uah(policy.aboveLimit.median)}</td><td>{uah(policy.stillOwed.median)}</td><td>{policy.visibleRecords.median}</td></tr>)}</tbody></table></div>
        <p className="small">Middle result of {simulation.runs} runs with {simulation.households.toLocaleString('en-GB')} synthetic families, {simulation.overlapHouseholds} of them offered aid twice. The overlap total comes from WFP’s 2022 Ukraine figures, scaled down 1,000 times. Family sizes are our assumption, and so is a partial first payment of {simulation.firstShare}% for {simulation.partialShare}% of the overlapping families. “Shared records” is our model of a duplicate check, not a description of a real system. The zeros for AEGIS follow from its payment rule. They are not a finding.</p>
      </section>

      <section aria-labelledby="access">
        <h2 id="access">Who can see what</h2>
        <div className="table-scroll" tabIndex={0} role="group" aria-label="Who can see what"><table className="plain"><thead><tr><th scope="col">Who</th><th scope="col">Can see</th><th scope="col">Cannot see</th></tr></thead>
          <tbody>{access.map(([who, can, cannot]) => <tr key={who}><th scope="row">{who}</th><td>{can}</td><td>{cannot}</td></tr>)}</tbody></table></div>
      </section>
      <p className="last">This demo uses made-up families, fictional agencies and test money. 1 test token = 1 UAH.</p>
    </div>
  </div>;
}
