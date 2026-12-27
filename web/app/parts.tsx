import { Stack, sheetsFor, SealedPile } from './draw';

/** The space between UAH and its number never breaks. Works inside a sentence too. */
export const uah = (text: string) => text.replaceAll('UAH ', 'UAH\u00a0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "23 Dec 2026, 08:02 UTC". Written out here, because every browser's own format differs a little from the server's. */
export function formatDate(stamp: bigint) {
  const date = new Date(Number(stamp) * 1000), two = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${two(date.getUTCHours())}:${two(date.getUTCMinutes())} UTC`;
}
/** Keeps the place of a value that is not here yet. It never looks like a zero. */
export function Later({ failed }: { failed?: boolean }) { return failed ? <span className="later-text">Not loaded</span> : <span className="later"><span className="sr-only">Loading</span></span>; }
export function Fact({ name, children }: { name: string; children: React.ReactNode }) { return <div><dt>{name}</dt><dd>{children}</dd></div>; }

const stops = ['Offer', 'Proof', 'Confirmed', 'Processed', 'Settled'];
/** One round as a line with five stops. `status` is the contract's own number: 0 waits for an offer, 4 is settled, 5 is cancelled. */
export function RoundLine({ name, status, next, count, row, own }: { name: string; status: number; next: number; count: number; row: string; own?: boolean }) {
  const reached = status === 5 ? 1 : status, now = ['Waiting for an offer', 'Waiting for the funding proof', count ? `${next} of ${count} ${row} processed` : 'Confirmed', 'Every step is done', 'Settled', 'Cancelled, deposit returned'][status];
  return <div className={`round-line ${own ? 'own' : ''} ${status === 5 ? 'cancelled' : ''}`}><p><b>{name}</b><span>{now}</span></p>
    <ol aria-hidden="true">{stops.map((stop, i) => <li key={stop} className={i < reached || status === 4 ? 'past' : i === reached && status !== 5 ? 'here' : undefined}>{stop}</li>)}</ol></div>;
}

type Amounts = { earlier: bigint; now: bigint; total: bigint; limit: bigint };
/** A family's own stack: what came before, what came now, and what is left up to the limit. While nothing is open it is a closed pile, and never an empty one. */
export function FamilyPile({ record, children }: { record?: Amounts; children?: React.ReactNode }) {
  if (!record) return <figure className="pile"><SealedPile/><figcaption>{children ?? 'Closed. Only the family’s own wallet opens it.'}</figcaption></figure>;
  const total = sheetsFor(record.total, record.limit), now = Math.min(total, sheetsFor(record.now, record.limit)), left = record.limit - record.total;
  return <figure className="pile"><Stack land layers={[{ sheets: total - now, tone: 'ink' }, { sheets: now, tone: 'blue' }]} open={left > 0n ? 41 - total : 0}/>
    <figcaption><ul className="pile-key">{record.total > record.now && <li className="ink">Before</li>}{record.now > 0n && <li className="blue">Now</li>}{left > 0n && <li className="left">Left up to the limit</li>}</ul></figcaption></figure>;
}
