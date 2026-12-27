import type { PublicEvent, Summary } from './activity';
import type { JointData } from './joint';

/** What the saved file of one programme says, in a few numbers. The server puts it into the page, so every table and number has its final place from the start. */
export type Outline = { count: number; locked: boolean; swept: boolean; order: number[]; rounds: { next: number; status: number }[]; settlement: PublicEvent[]; joint?: JointData };

/** The same shape as a summary of all events. Every round goes through the families in order, so the number of steps says which ones are done. */
export function summaryOf({ count, locked, swept, order, rounds, settlement }: Outline): Summary {
  const markers = new Set(rounds.flatMap(({ next }, agency) => Array.from({ length: next }, (_, household) => `${household}:${agency}`)));
  return { count, locked, swept, order, settlement, markers, round: agency => rounds[agency] ?? { next: 0, status: 0 } };
}
