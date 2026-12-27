'use client';

import { useRef, useState, type FormEvent } from 'react';
import { parseUnits } from 'ethers';
import { money } from '../chain';
import { shopName, wholeCents, type Shops } from '../shops';
import type { Statement } from './record';

type Choice = { amount: bigint; shop: number };
export type Pay = { step: 'form' | 'waiting' | 'demo' } | ({ step: 'ask' | 'preparing' | 'sending' } & Choice)
  | { step: 'done'; number: bigint; unopened?: boolean } | { step: 'error'; text: string; words?: string };
const words: Record<number, string> = { 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten' };

type Props = {
  shops: Shops; record: Statement; pay: Pay; demo: boolean;
  /** False while another request runs, or while the result of a transfer is unknown. */
  free: boolean; checking: boolean; connected: boolean;
  onAsk: (choice: Choice) => void; onPay: (choice: Choice) => void; onBack: () => void; onCheck: () => void; onOpen: () => void;
};
export function PayShop({ shops, record, pay, demo, free, checking, connected, onAsk, onPay, onBack, onCheck, onOpen }: Props) {
  const [wrong, setWrong] = useState('');
  // Neither field is kept in React state, so what the family types never becomes part of the page's HTML.
  const amountInput = useRef<HTMLInputElement>(null), shopInput = useRef<HTMLSelectElement>(null);
  const spendable = record.wallet === undefined ? undefined : wholeCents(record.wallet);
  const opened = pay.step === 'done' ? record.payments?.find(({ number }) => number === pay.number) : undefined;
  /** The list is hidden while it is not open yet, or while it would miss the newest payment. */
  const listed = pay.step === 'done' && pay.unopened ? undefined : record.payments;
  const name = (shop: number) => shopName(shops, shop);

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = amountInput.current!.value.trim(), shop = Number(shopInput.current!.value);
    if (spendable === undefined) return;
    if (!shop) { setWrong('Choose a shop.'); return; }
    if (!/^\d+(\.\d{1,2})?$/.test(text)) { setWrong('Type an amount such as 250 or 19.99.'); return; }
    const amount = parseUnits(text, 6);
    if (amount === 0n) { setWrong('Type an amount above zero.'); return; }
    if (amount > spendable) { setWrong('That is more than you can spend.'); return; }
    setWrong(''); onAsk({ amount, shop });
  }

  return <>
    {(pay.step === 'form' || pay.step === 'error') && <>
      {pay.step === 'error' && <><p className="error" role="alert">{pay.text}</p>{pay.words && <p className="hash">The network’s answer: {pay.words}</p>}</>}
      <p>{spendable === undefined ? checking ? 'Checking your wallet.' : 'You can pay as soon as the money in your wallet is shown.' : `You can spend ${money(spendable)}. The small network fee comes from the fee money on this card.`}</p>
      <form className="form" onSubmit={submit}>
        <label>Shop<select ref={shopInput} defaultValue="" autoComplete="off"><option value="">Choose a shop</option>
          {shops.shops.map((_, i) => <option key={i} value={i + 1}>{name(i + 1)}</option>)}</select></label>
        <label>Amount in UAH<input ref={amountInput} inputMode="decimal" autoComplete="off"/></label>
        {wrong && <p className="error" role="alert">{wrong}</p>}
        <button disabled={!free || !connected || spendable === undefined}>Pay</button></form></>}
    {(pay.step === 'ask' || pay.step === 'preparing' || pay.step === 'sending') && <>
      <p>Pay {money(pay.amount)} to {name(pay.shop)}? Only you and this shop will know. Other people can see that this wallet paid one of {words[shops.shops.length]} shops.</p>
      {pay.step === 'preparing' && <p className="status working" role="status">Preparing your payment. Over the private connection this often takes about half a minute, and sometimes longer. You can do it before you go to the shop. Keep this page open.</p>}
      {pay.step === 'sending' && <p className="status working" role="status">Sending and waiting for confirmation. Keep this page open.</p>}
      <div className="private-actions"><button disabled={!free || !connected || spendable === undefined} onClick={() => onPay({ amount: pay.amount, shop: pay.shop })}>Yes, pay</button>
        <button className="text" disabled={pay.step !== 'ask'} onClick={onBack}>Not now</button></div></>}
    {pay.step === 'waiting' && <><p className="notice" role="status">Your payment was sent, and the answer has not arrived yet. Checking again cannot pay twice.</p>
      <button disabled={!connected || checking} onClick={onCheck}>Check again</button></>}
    {pay.step === 'demo' && <div role="status"><p className="notice">This is a public demo family, so nothing was paid. The payment was encrypted and prepared, and then the page stopped.</p>
      <button className="outline" onClick={onBack}>Back</button></div>}
    {pay.step === 'done' && <>
      <div role="status" className="slip">{opened?.amount === 0n ? <p className="notice">Nobody was paid, because the wallet did not hold enough money.</p> : <>
        <p className="pay-number">Paid. Tell the shop this number: <strong>{String(pay.number)}</strong><span className="sr-only">.</span></p>
        {opened ? <p>Your receipt: {money(opened.amount)} to {name(opened.shop)}.</p> : !pay.unopened && <p>Opening your receipt.</p>}</>}</div>
      {pay.unopened ? <p className="notice" role="status">The payment is complete. Your receipt is not ready yet, because Zama is still working on it. Try again in a few minutes. <button className="text" disabled={!free || !connected} onClick={onOpen}>Try again</button></p>
        : opened && <button className="outline" disabled={!free || !connected} onClick={onBack}>Make another payment</button>}</>}
    {listed && <><h3>Your payments</h3>
    {listed.length ? <table className="plain"><thead><tr><th scope="col">Payment</th><th scope="col">Shop</th><th scope="col">Amount</th></tr></thead>
      <tbody>{listed.map(({ number, amount, shop }) => <tr key={String(number)}><th scope="row">{String(number)}</th>
        <td>{amount ? name(shop) : 'Nobody was paid'}</td><td>{money(amount)}</td></tr>)}</tbody></table> : <p>No payments yet.</p>}</>}
    {demo && <p className="small">The demo family never pays, so its list stays empty.</p>}
  </>;
}
