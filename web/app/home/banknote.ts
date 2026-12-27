import { isTall, noteAt, step } from './timeline';

type Pen = CanvasRenderingContext2D;
type Side = { top: string; middle: string; bottom: string; line: string; dark: string };
const TAU = Math.PI * 2, { sin, cos } = Math;
const PAPER = '#fef5e7', INK = '#141522', STRIPS = 33;
/** The drawing is 660 by 320 and three times as dense, so it stays sharp on every screen. */
const WIDTH = 660, HEIGHT = 320, DENSITY = 3;
export const sides: { agency: Side; family: Side } = {
  agency: { top: 'AGENCY', middle: 'PROCESSED', bottom: 'AMOUNT HIDDEN', line: '#0248e8', dark: '#042c80' },
  family: { top: 'FAMILY', middle: 'UAH 1,500', bottom: 'SECOND PAYMENT', line: '#da3711', dark: '#a7260a' },
};

function curve(pen: Pen, points: number, at: (i: number) => [number, number], close = false) {
  pen.beginPath();
  for (let i = 0; i <= points; i++) pen.lineTo(...at(i));
  if (close) pen.closePath();
  pen.stroke();
}
function disc(pen: Pen, x: number, y: number, r: number, colour: string) { pen.beginPath(); pen.arc(x, y, r, 0, TAU); pen.fillStyle = colour; pen.fill(); }
/** Prints one side of the note: guilloche lines, the logo in four paper seals, and three lines of text. */
function print({ top, middle, bottom, line, dark }: Side, font: string, mark: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * DENSITY; canvas.height = HEIGHT * DENSITY;
  const pen = canvas.getContext('2d')!;
  const box = (x: number, y: number, w: number, h: number, colour: string) => { pen.fillStyle = colour; pen.fillRect(x, y, w, h); };
  const frame = (x: number, y: number, w: number, h: number, weight: number) => { pen.lineWidth = weight; pen.strokeStyle = dark; pen.strokeRect(x, y, w, h); };
  const text = (words: string, y: number, font: string) => { pen.fillStyle = dark; pen.textAlign = 'center'; pen.font = font; pen.fillText(words, WIDTH / 2, y); };
  pen.scale(DENSITY, DENSITY);
  box(0, 0, WIDTH, HEIGHT, PAPER);
  frame(2, 2, 656, 316, 2);
  pen.save(); pen.beginPath(); pen.rect(8, 8, 644, 304); pen.clip();
  pen.lineWidth = .68; pen.strokeStyle = `${line}aa`;
  for (const flip of [false, true]) for (let i = 0; i <= 32; i++) {
    const v = i / 32;
    curve(pen, WIDTH, x => { const y = 19 + v * 43 + sin(x * .029 + v * 4.4) * 14 + sin(x * .057 + v * 3) * 5; return [x, flip ? HEIGHT - y : y]; });
  }
  pen.lineWidth = .71; pen.strokeStyle = `${line}b5`;
  for (const x of [0, WIDTH]) for (let i = 0; i < 53; i++) curve(pen, 880, j => {
    const a = TAU * j / 880, r = 62 + i * 1.71 + (18 + sin(i * .13) * 5) * cos(21 * a + i * .087) + 9 * cos(9 * a);
    return [x + cos(a) * r, 160 + sin(a) * r];
  }, true);
  pen.lineWidth = .55; pen.strokeStyle = `${line}30`;
  for (let j = 0; j < 24; j++) curve(pen, 720, i => { const a = TAU * i / 720, r = 1 + .063 * cos(a * 37 + j * .1); return [330 + r * (206 + j * 3) * cos(a), 160 + r * (88 + j * 1.2) * sin(a)]; });
  pen.restore();
  frame(7, 7, 646, 306, 1.1); frame(12, 12, 636, 296, .78);
  for (const x of [49, 611]) for (const y of [49, 271]) {
    disc(pen, x, y, 29, PAPER);
    for (let j = 0; j < 40; j++) { const a = TAU * j / 40; disc(pen, x + 26.2 * cos(a), y + 26.2 * sin(a), 3.5, dark); }
    disc(pen, x, y, 26, dark); disc(pen, x, y, 24, PAPER); pen.drawImage(mark, x - 17, y - 17, 34, 34);
  }
  box(79, 92, 502, 136, PAPER);
  pen.lineWidth = .6; pen.strokeStyle = `${line}16`;
  for (let i = 0; i < 38; i++) curve(pen, 360, j => { const a = j * TAU / 360; return [330 + 248 * cos(a), 160 + (42 + i * .48 + 5 * sin(a * 22 + i * .1)) * sin(a)]; }, true);
  frame(79, 92, 502, 136, 1.05);
  for (const y of [82, 238]) { box(220, y - 17, 220, 34, PAPER); box(220, y - .5, 13, 1, dark); box(427, y - .5, 13, 1, dark); }
  pen.letterSpacing = '1.2px'; text(top, 87.5, `500 16px ${font}`); text(bottom, 243.5, `500 16px ${font}`);
  pen.letterSpacing = '-2.4px'; text(middle, 184.5, `600 72px ${font}`);
  // The logo as everywhere else: the mark, then the word, at the same distance.
  box(272, 273, 116, 36, PAPER); pen.drawImage(mark, 284, 278, 26, 26);
  pen.letterSpacing = '-.3px'; pen.textAlign = 'left'; pen.fillStyle = INK; pen.font = `600 15.3px ${font}`; pen.fillText('AEGIS', 318.4, 296.4);
  return canvas;
}

export type Banknote = { draw: (pen: Pen, width: number, height: number, scrolled: number, /** Shows one side flat, for the still pictures. */ side?: 0 | 1) => void };
export const noteScale = (w: number, h: number) => Math.min(w * (isTall(w, h) ? .92 : .728) / WIDTH, h * .5 / HEIGHT);
/** Prints one side at a time, so a scroll never has to wait for both. */
export async function createBanknote(font: string, mark: HTMLImageElement): Promise<Banknote> {
  const printed: HTMLCanvasElement[] = [];
  for (const side of [sides.agency, sides.family]) { printed.push(print(side, font, mark)); await new Promise(resolve => setTimeout(resolve, 60)); }
  return { draw(pen, w, h, scrolled, side) {
    const { turned, size, tilt } = noteAt(scrolled), t = side ?? turned;
    pen.fillStyle = INK; pen.fillRect(0, 0, w, h);
    const scale = noteScale(w, h) * size, strip = WIDTH / STRIPS;
    pen.save(); pen.translate(w / 2, h * .5); pen.scale(scale, scale); pen.rotate(tilt * Math.PI / 180);
    if (t <= 0 || t >= 1) pen.drawImage(printed[t <= 0 ? 0 : 1], -WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT);
    else for (let j = 0; j < STRIPS; j++) {
      const u = j / (STRIPS - 1), turn = step(t, .56 * u, .44 + .56 * u), a = turn * Math.PI, b = sin(a);
      const width = strip * Math.abs(cos(a)) + .48 / scale, height = HEIGHT + 36 * b;
      pen.save(); pen.translate(-WIDTH / 2 + (j + .5) * strip, 19 * b * sin(4.4 * u - 2.2)); pen.transform(1, .27 * b, 0, 1, 0, 0);
      // The edge of the paper, one flat darker side.
      if (b > .025) { pen.fillStyle = '#cdb592'; pen.fillRect(-width / 2 - 3.2 * b, -height / 2, width + 3.2 * b, height); }
      pen.drawImage(printed[turn < .5 ? 0 : 1], j * strip * DENSITY, 0, strip * DENSITY, HEIGHT * DENSITY, -width / 2, -height / 2, width, height);
      if (b > .02) { pen.fillStyle = `rgba(20,21,34,${.37 * b ** 2})`; pen.fillRect(-width / 2, -height / 2, width, height); }
      pen.restore();
    }
    pen.restore();
  } };
}
