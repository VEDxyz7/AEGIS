'use client';

import { useState } from 'react';

/** A public transaction number. It shows its start and its end, and copies whole. */
export function Hash({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="hash-line"><p className="hash" title={value}>{value.slice(0, 10)}<span>{value.slice(10, -8)}</span>{value.slice(-8)}</p>
    <button type="button" className="text" onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</button></div>;
}
