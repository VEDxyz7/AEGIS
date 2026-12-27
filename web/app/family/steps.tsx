'use client';

import { useEffect, useState } from 'react';

const steps = [
  ['A private route is built.', 'Your browser connects to Nym. In our tests this mostly took 10 to 35 seconds.'],
  ['Your record is asked for.', 'The servers that answer see Nym, and not your internet address.'],
  ['This tab opens it.', 'Only this page shows the amounts.'],
];
/** What happens while the family waits. The same words for everyone. `at` is missing while the page waits for a PIN. */
export function Steps({ at }: { at?: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => { const timer = setInterval(() => setSeconds(value => value + 1), 1000); return () => clearInterval(timer); }, []);
  return <ol className="waiting-steps">{steps.map(([title, text], i) => <li key={title} className={at === undefined ? i === 0 ? 'past' : undefined : i < at ? 'past' : i === at ? 'here' : undefined}>
    <b>{title}</b> <span>{text}</span>{i === at && <span className="elapsed" aria-hidden="true">{seconds} seconds so far</span>}</li>)}</ol>;
}
