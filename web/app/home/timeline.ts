import { COLUMNS, DEPTH, LOGO, ROWS } from './size';

/** Pure functions of the scroll position. The same position always gives the same picture. */
export const clamp = (u: number) => Math.max(0, Math.min(1, u));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Eases from 0 to 1 while `u` goes from `a` to `b`. */
export const step = (u: number, a: number, b: number) => { const k = clamp((u - a) / (b - a)); return k * k * (3 - 2 * k); };
/** Reads an eased value from a list of time and value pairs. */
function at(t: number, keys: number[]) {
  for (let i = 2; i < keys.length; i += 2) if (t <= keys[i]) return mix(keys[i - 1], keys[i + 1], step(t, keys[i - 2], keys[i]));
  return keys[keys.length - 1];
}
function along(value: number, keys: number[]) {
  for (let i = 2; i < keys.length; i += 2) if (value <= keys[i]) return mix(keys[i - 1], keys[i + 1], clamp((value - keys[i - 2]) / (keys[i] - keys[i - 2])));
  return 1;
}

/** Scroll through the section, then time in the story. The words stand still while the time barely moves. */
const ROOM = [0, 0, .15, .16, .215, .265, .46, .486, .575, .581, .93, .969, 1, 1];
const NOTE = [0, 0, .11, .19, .8, .85, 1, 1];
export const roomTime = (scrolled: number) => along(clamp(scrolled), ROOM);
export const noteTime = (scrolled: number) => along(clamp(scrolled), NOTE);

export type View = { turn: number; tilt: number; scale: number; x: number; y: number; scatter: number; room: number };
const QUARTER = Math.PI / 2;
export const isTall = (w: number, h: number) => w < h * .94;

/** Where the visitor stands. `opening` goes from 0 to 1 once, just after the page has loaded. */
export function viewAt(t: number, w: number, h: number, opening = 1): View {
  const tall = isTall(w, h);
  const turn = at(t, [0, -.86, .16, 0, .265, 0, .486, QUARTER, .581, QUARTER, .833, 0]) - .2 * (1 - opening);
  const tilt = at(t, [0, .3, .16, 0, .265, 0, .375, .3, .486, 0, .581, 0, .833, QUARTER]) + .05 * (1 - opening);
  // Pixels for one block. A cloud seen from a corner is about 88 blocks wide.
  const cloud = Math.min(w * (tall ? 1.08 : .84) / 88, h * .64 / 44);
  const many = Math.min(w * (tall ? .88 : .8) / COLUMNS, h * .46 / ROWS);
  const one = Math.min(w * (tall ? .84 : .705) / DEPTH, h * .46 / ROWS);
  const between = Math.min(w * (tall ? .94 : .8) / 84, h * .72 / 46);
  // The browser puts the SVG logo on whole pixels, so the last block has to land there too.
  const size = Math.round(Math.min(w * (tall ? .74 : .5), h * .58)), logo = size / LOGO;
  const x = Math.round((w - size) / 2) + size / 2, y = Math.round(h * .455 - size / 2) + size / 2;
  const scale = at(t, [0, cloud, .16, many, .265, many, .375, between, .486, one, .581, one, .7, Math.min(between, h * .7 / 62), .86, logo, 1, logo]);
  return { turn, tilt, scale, x, y: at(t, [0, h * (tall ? .34 : .365), .16, y, 1, y]),
    // Loose in the cloud, exact in the words.
    scatter: at(t, [0, 1, .15, 0, .27, 0, .375, .62, .478, 0, .588, 0, .69, .7, .82, 0]), room: 1 - step(t, .8, .95) };
}

/** How clearly each of the three statements shows. */
export const statementsAt = (t: number) => [step(t, .1, .155) * (1 - step(t, .272, .33)), step(t, .43, .484) * (1 - step(t, .588, .65)), step(t, .86, .95)];
/** The same for the two sides of the banknote. */
export const sidesAt = (t: number) => [1 - step(t, .35, .5), step(t, .54, .7)];
