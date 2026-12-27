import { COLUMNS, DEPTH, LOGO, ROWS } from './size';

/** Pure functions of the scroll position. The same position always leads to the same view. */
export const clamp = (u: number) => Math.max(0, Math.min(1, u));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Eases from 0 to 1 while `u` goes from `a` to `b`. */
export const step = (u: number, a: number, b: number) => { const k = clamp((u - a) / (b - a)); return k * k * (3 - 2 * k); };

/** One smooth line through all points. It never overshoots, and its speed never jumps (Fritsch and Carlson). */
export function curve(points: [at: number, value: number][]) {
  const x = points.map(([at]) => at), y = points.map(([, value]) => value), n = x.length;
  const slope = x.slice(1).map((end, i) => (y[i + 1] - y[i]) / (end - x[i]));
  const lean = x.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    if (slope[i - 1] * slope[i] <= 0) return 0;
    const before = x[i] - x[i - 1], after = x[i + 1] - x[i], a = 2 * after + before, b = after + 2 * before;
    return (a + b) / (a / slope[i - 1] + b / slope[i]);
  });
  return (at: number) => {
    if (at <= x[0]) return y[0];
    if (at >= x[n - 1]) return y[n - 1];
    let i = 0;
    while (at > x[i + 1]) i++;
    const span = x[i + 1] - x[i], k = (at - x[i]) / span, k2 = k * k, k3 = k2 * k;
    return (2 * k3 - 3 * k2 + 1) * y[i] + (k3 - 2 * k2 + k) * span * lean[i] + (3 * k2 - 2 * k3) * y[i + 1] + (k3 - k2) * span * lean[i + 1];
  };
}

const DEGREE = Math.PI / 180;
/*
 * The scroll through the sculpture, from 0 to 1. MANY can be read from about .14 to .25, ONE from .45 to .55, and the logo is closed from .86.
 * The view turns in one direction the whole way. While a word can be read it still turns by five degrees and comes closer by a sixth, so no part stands still.
 * The logo turns by its last 25 degrees and grows by two fifths after it has closed, so it stays for most of a screen and never stands still.
 */
const turning = curve([[0, -50], [.145, -2.6], [.245, 2.6], [.45, 87.4], [.55, 92.6], [.72, 131], [.86, 153], [1, 180]]);
const tilting = curve([[0, 17], [.145, .8], [.195, 0], [.245, .8], [.35, 18], [.45, .8], [.5, 0], [.55, .8], [.7, 47], [.845, 90], [1, 90]]);
const loosening = curve([[0, 1], [.13, .05], [.145, 0], [.245, 0], [.35, .7], [.45, 0], [.55, 0], [.67, .7], [.81, .08], [.85, 0], [1, 0]]);
export const closing = curve([[0, 0], [.54, 0], [.62, .15], [.745, .6], [.865, 1], [1, 1]]);
/**
 * From the scroll to the path above. Where the blocks would move slowly the path runs a little faster, and where they fly it runs slower.
 * The points come from the measured speed of all blocks on both screens, so the slowest part keeps more than a third of the average speed.
 */
export const paced = curve([[0, 0], [.022, .02], [.045, .04], [.068, .06], [.09, .08], [.109, .1], [.125, .12], [.136, .14], [.144, .16], [.157, .18], [.171, .2], [.185, .22], [.195, .24], [.205, .26], [.221, .28], [.241, .3], [.265, .32], [.29, .34], [.315, .36], [.34, .38], [.365, .4], [.387, .42], [.405, .44], [.417, .46], [.43, .48], [.443, .5], [.456, .52], [.467, .54], [.478, .56], [.494, .58], [.514, .6], [.536, .62], [.559, .64], [.587, .66], [.625, .68], [.669, .7], [.711, .72], [.747, .74], [.776, .76], [.796, .78], [.807, .8], [.816, .82], [.825, .84], [.837, .86], [.853, .88], [.874, .9], [.897, .92], [.922, .94], [.948, .96], [.974, .98], [1, 1]]);
/** 1 while a word or the logo is whole. Then the blocks may drift only along the line of sight. */
export const wholeAt = (s: number) => Math.max(step(s, .105, .145) * (1 - step(s, .245, .285)), step(s, .41, .45) * (1 - step(s, .55, .59)), step(s, .81, .86));

export type View = { turn: number; tilt: number; scale: number; x: number; y: number; scatter: number; close: number; room: number };
export const isTall = (w: number, h: number) => w < h * .94;
/** Where the last block lands. The browser puts pictures on whole pixels, so the size and the corner are whole numbers. */
function landing(w: number, h: number) {
  const size = Math.round(Math.min(w * (isTall(w, h) ? .76 : .5), h * .6));
  return { size, x: Math.round((w - size) / 2) + size / 2, y: Math.round(h * .45 - size / 2) + size / 2 };
}
/** The upper edge of the heading. The same sizes as `--first-size` and `--first-edge` in home.css. */
export function headingAt(w: number, h: number) {
  const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
  const size = w <= 860 ? between(34, w * .112, 88) : between(44, Math.min(w * .083, h * .145), 120);
  return h - between(28, h * .05, 52) - 2 * .96 * size;
}
let sized = '', shape = { scale: (_: number) => 1, y: (_: number) => 0, x: 0 };
function shapeFor(w: number, h: number) {
  if (sized === `${w}:${h}`) return shape;
  const tall = isTall(w, h), { size, x, y } = landing(w, h);
  // Pixels for one block. A cloud seen from a corner is about 88 blocks wide.
  // At rest it reaches 17.5 blocks up and at most 21 down from its middle, so it stands clear of the heading.
  const free = headingAt(w, h) - 30, cloud = Math.min(w * (tall ? 1.16 : .9) / 88, free / 38.5), many = Math.min(w * (tall ? .84 : .78) / COLUMNS, h * .48 / ROWS), one = Math.min(w * (tall ? .8 : .69) / DEPTH, h * .48 / ROWS);
  const between = Math.min(w * (tall ? 1 : .82) / 84, h * .74 / 46), rising = Math.min(between, h * .74 / 62), logo = size / LOGO;
  sized = `${w}:${h}`;
  shape = { x, scale: curve([[0, cloud], [.145, many * .93], [.245, many * 1.1], [.35, between], [.45, one * .93], [.55, one * 1.1], [.68, rising], [.775, logo * .62], [.86, logo * .7], [1, logo]]),
    y: curve([[0, 16 + (free - 3.5 * cloud) / 2], [.145, h * .475], [.245, h * .44], [.45, h * .475], [.55, h * .44], [.86, h * .485], [1, y]]) };
  return shape;
}
/** Where the visitor stands. `opening` goes from 0 to 1 once, just after the page has loaded. `sway` and `lean` are the small movements on top, in degrees. */
export function viewAt(s: number, w: number, h: number, opening = 1, sway = 0, lean = 0): View {
  const { scale, y, x } = shapeFor(w, h);
  return { turn: (turning(s) - 12 * (1 - opening) + sway) * DEGREE, tilt: (tilting(s) + 3 * (1 - opening) + lean) * DEGREE, scale: scale(s), x, y: y(s), scatter: loosening(s), close: closing(s), room: 1 - step(s, .72, .868) };
}
export const finalSize = landing;

/** How clearly each of the three statements shows. */
export const statementsAt = (s: number) => [step(s, .115, .155) * (1 - step(s, .25, .295)), step(s, .425, .47) * (1 - step(s, .56, .61)), step(s, .835, .89)];
/** The banknote: how far the strips have turned, and the slow push that never stops. */
export const noteAt = (s: number) => ({ turned: clamp((s - .06) / .8), size: .925 + .115 * s, tilt: -2.4 * (1 - s) });
export const sidesAt = (s: number) => [1 - step(s, .3, .44), step(s, .5, .64)];
