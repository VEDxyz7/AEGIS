'use client';

import { useEffect, useState } from 'react';
import type { JsonRpcProvider } from 'ethers';
import { names, type Programme } from './chain';
import { HiddenList } from './home/pictures';
import { checkWithZama, readOpened, repeatsText, reportText, type Answer, type Checked, type JointData, type Opened } from './joint';

const later = 'Opened after the saved file. Press “Check with Zama” to read it.';
const note: Record<Answer, string> = { same: 'Zama gave the same answer.', newer: 'This is Zama’s answer. The saved file is older.', closed: '', different: '' };
function verdict({ repeats, reports }: Checked) {
  const answers = [repeats, ...reports].map(item => item.answer);
  if (answers.includes('different')) return { ok: false, text: 'At least one saved number does not match Zama’s answer. Do not rely on the saved file.' };
  if (answers.every(answer => answer === 'closed')) return { ok: true, text: 'Nothing has been opened yet, so there is nothing to check.' };
  return { ok: true, text: answers.includes('same') ? 'Checked. Zama’s answers match the saved file.' : 'Zama answered. The saved file has none of these numbers yet.' };
}

type Props = { programme: Programme; saved: JointData; provider: JsonRpcProvider; rpc: string; chainId: number };
/** The public facts that only a joint programme has. */
export function JointPanel({ programme, saved, provider, rpc, chainId }: Props) {
  const [opened, setOpened] = useState<Opened>();
  const [checked, setChecked] = useState<Checked>();
  const [step, setStep] = useState<'' | 'asking' | 'failed'>('');
  useEffect(() => {
    let stopped = false;
    readOpened(programme, provider).then(found => { if (!stopped) setOpened(found); }).catch(() => { /* The saved file is still shown. */ });
    return () => { stopped = true; };
  }, [programme, provider]);
  async function check() {
    setStep('asking'); setChecked(undefined);
    try { setChecked(await checkWithZama(programme, saved, provider, rpc, chainId)); setStep(''); }
    catch { setStep('failed'); }
  }
  /** One number: the file's text, then what Zama said about it. */
  function line(before: string | undefined, closed: string, open: boolean, result?: { answer: Answer; text?: string }) {
    if (result?.answer === 'different') return `The saved file says “${before}”. ${result.text ? `Zama says “${result.text}”` : 'The contract has not opened this number'}.`;
    if (result) return <>{result.text ?? closed}{note[result.answer] && <small> · {note[result.answer]}</small>}</>;
    return before ?? (open ? later : closed);
  }
  const { desks, cards, comparisons, repeats } = saved.enrolment, result = checked && verdict(checked);
  return <>
    <section className="found" aria-labelledby="hidden-list"><div className="found-picture on-sand matched"><HiddenList/></div><div className="found-words"><h2 id="hidden-list">One hidden list</h2>
      <dl className="summary"><div><dt>Desks</dt><dd>{desks}</dd></div><div><dt>Cards</dt><dd>{cards}</dd></div><div><dt>Comparisons</dt><dd>{comparisons.toLocaleString('en-GB')}</dd></div></dl>
      <p>All comparisons were done on encrypted data.</p>
      <p>Repeated cards: {line(repeats === null ? undefined : repeatsText(BigInt(repeats)), 'Not opened by the auditor', !!opened?.repeats,
        checked && { answer: checked.repeats.answer, text: checked.repeats.value === undefined ? undefined : repeatsText(checked.repeats.value) })}</p>
      <p>No desk or agency is told which cards repeat.</p></div></section>
    <section className="reports" aria-labelledby="agency-reports"><h2 id="agency-reports">Agency reports</h2>
      <ul>{names.map((name, i) => {
        const report = saved.reports[i], found = checked?.reports[i];
        return <li key={name} className={report ? reportText({ spent: BigInt(report.spent), people: BigInt(report.people) }).startsWith('Held') ? 'held' : 'opened' : 'closed'}>{name}: {line(report ? reportText({ spent: BigInt(report.spent), people: BigInt(report.people) }) : undefined, 'Not opened by the agency', !!opened?.reports[i],
          found && { answer: found.answer, text: found.value && reportText(found.value) })}
          {report && chainId === 97 && <> <a href={`https://testnet.bscscan.com/tx/${report.transaction}`} target="_blank" rel="noreferrer">View transaction</a></>}</li>;
      })}</ul>
      {!result && <p>Numbers above come from this site’s saved file. They have not been checked.</p>}
      <button className="outline" disabled={step === 'asking'} onClick={() => void check()}>Check with Zama</button>
      {step === 'asking' && <p className="status working" role="status">Asking Zama for the opened numbers. This can take up to 90 seconds.</p>}
      {step === 'failed' && <p className="error" role="alert">The check did not finish, so the saved numbers are still not checked. Try again.</p>}
      {result && <p className={result.ok ? 'notice' : 'error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
      <p>When the programme closes, agencies that helped the same person share that cost in equal parts. Each agency sees only its own refund.</p></section>
  </>;
}
