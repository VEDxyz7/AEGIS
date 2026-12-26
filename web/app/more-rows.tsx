'use client';

import { useState } from 'react';

const FIRST = 8;
/** Shows the first few rows of a long table. All rows stay in the page, so screen readers and the browser's search find every one. */
export function MoreRows({ count, rows, children }: { count: number; rows: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (count <= FIRST) return children;
  return <div className="rest" data-open={open || undefined}>{children}
    <button className="outline more" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Show fewer' : `Show all ${count} ${rows}`}</button></div>;
}
