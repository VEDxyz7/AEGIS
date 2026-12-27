import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ActivityLog, summarise, type SavedActivity } from './activity';
import { names, type Programme } from './chain';
import type { Outline } from './outline';

const read = (file: string): SavedActivity => JSON.parse(readFileSync(join(process.cwd(), 'public', file), 'utf8'));

/** What everyone can see of one payment: its encrypted reference and its transaction. Read from the main programme's saved file while the page is built. */
export type PublicPayment = { amount: string; hash: string };
export function publicPayment(): PublicPayment | undefined {
  try {
    const payment = read(`${process.env.NEXT_PUBLIC_EVENTS_BASE || '/events'}/main.json`).payments?.[0];
    return payment && { amount: payment.amount, hash: payment.hash };
  } catch { return undefined; }
}

/** The saved file in a few numbers, or nothing if there is no file for exactly this programme. The browser reads the file itself as well. */
export function outlineOf(programme: Programme, chainId: number): Outline | undefined {
  try {
    const log = new ActivityLog(programme, chainId);
    if (!log.adopt(read(programme.exported))) return undefined;
    const { count, locked, swept, order, settlement, markers, round } = summarise(log.events), rounds = names.map((_, agency) => round(agency));
    // The short form holds only while every round went through the families in order.
    if (rounds.some(({ next }, agency) => Array.from({ length: next }).some((_, household) => !markers.has(`${household}:${agency}`)))) return undefined;
    return { count, locked, swept, order, rounds, settlement, joint: log.joint };
  } catch { return undefined; }
}
