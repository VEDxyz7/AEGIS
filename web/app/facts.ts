import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SavedActivity } from './activity';

/** What everyone can see of one payment: its encrypted reference and its transaction. Read from the main programme's saved file while the page is built. */
export type PublicPayment = { amount: string; hash: string };
export function publicPayment(): PublicPayment | undefined {
  try {
    const saved: SavedActivity = JSON.parse(readFileSync(join(process.cwd(), 'public', process.env.NEXT_PUBLIC_EVENTS_BASE || '/events', 'main.json'), 'utf8'));
    const payment = saved.payments?.[0];
    return payment && { amount: payment.amount, hash: payment.hash };
  } catch { return undefined; }
}
