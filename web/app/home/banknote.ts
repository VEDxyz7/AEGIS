import { LOGO_BOX, logoShapes } from '../logo';
import { isTall, step } from './timeline';

type Pen = CanvasRenderingContext2D;
type Fonts = { sans: string; mono: string };
type Side = { top: string; middle: string; bottom: string; line: string; dark: string; bright: string };
const TAU = Math.PI * 2, { sin, cos } = Math;
const PAPER = '#fef5e7', INK = '#141522', STRIPS = 33;
/** The drawing is 660 by 320 and three times as dense, so it stays sharp on every screen. */
const WIDTH = 660, HEIGHT = 320, DENSITY = 3;
export const sides: { agency: Side; family: Side } = {
  agency: { top: 'AGENCY', middle: 'PROCESSED', bottom: 'AMOUNT HIDDEN', line: '#0248e8', dark: '#042c80', bright: '#0248e8' },
  family: { top: 'FAMILY', middle: 'UAH 1,500', bottom: 'SECOND PAYMENT', line: '#da3711', dark: '#a7260a', bright: '#fe461d' },
};

function curve(pen: Pen, points: number, at: (i: number) => [number, number], close = false) {
  pen.beginPath();
  for (let i = 0; i <= points; i++) pen.lineTo(...at(i));
  if (close) pen.closePath();
  pen.stroke();
}
function disc(pen: Pen, x: number, y: number, r: number, colour: string) { pen.beginPath(); pen.arc(x, y, r, 0, TAU); pen.fillStyle = colour; pen.fill(); }
/** The logo in one colour, as on a printed seal. */
function seal(pen: Pen, x: number, y: number, size: number) {
  pen.save(); pen.translate(x, y); pen.scale(size / LOGO_BOX[2], size / LOGO_BOX[3]); pen.translate(-LOGO_BOX[0] - LOGO_BOX[2] / 2, -LOGO_BOX[1] - LOGO_BOX[3] / 2);
  pen.fillStyle = PAPER;
  for (const [, points] of logoShapes) {
    const list = points.split(' ').map(Number);
    pen.beginPath();
    for (let i = 0; i < list.length; i += 2) pen.lineTo(list[i], list[i + 1]);
    pen.closePath(); pen.fill();
  }
  pen.restore();
}

/** Prints one side of the note: guilloche lines, four seals and three lines of text. */
function print({ top, middle, bottom, line, dark, bright }: Side, fonts: Fonts) {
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
    disc(pen, x, y, 26, dark); disc(pen, x, y, 23.8, PAPER); disc(pen, x, y, 22, bright); seal(pen, x, y, 26);
  }
  box(79, 92, 502, 136, PAPER);
  pen.lineWidth = .6; pen.strokeStyle = `${bright}13`;
  for (let i = 0; i < 38; i++) curve(pen, 360, j => { const a = j * TAU / 360; return [330 + 248 * cos(a), 160 + (42 + i * .48 + 5 * sin(a * 22 + i * .1)) * sin(a)]; }, true);
  frame(79, 92, 502, 136, 1.05);
  for (const y of [82, 238]) { box(220, y - 17, 220, 34, PAPER); box(220, y - .5, 13, 1, dark); box(427, y - .5, 13, 1, dark); }
  text(top, 87.5, `17px ${fonts.mono}`); text(middle, 184, `bold 70px ${fonts.sans}`); text(bottom, 243.5, `17px ${fonts.mono}`);
  box(280, 277, 100, 29, PAPER); text('AEGIS', 299, `bold 22px ${fonts.sans}`);
  return canvas;
}

export type Banknote = { draw: (pen: Pen, width: number, height: number, time: number) => void };
export const noteScale = (w: number, h: number) => Math.min(w * (isTall(w, h) ? .92 : .728) / WIDTH, h * .5 / HEIGHT);
export function createBanknote(fonts: Fonts): Banknote {
  const printed = [print(sides.agency, fonts), print(sides.family, fonts)];
  return { draw(pen, w, h, t) {
    pen.fillStyle = INK; pen.fillRect(0, 0, w, h);
    const scale = noteScale(w, h), strip = WIDTH / STRIPS;
    pen.save(); pen.translate(w / 2, h * .5); pen.scale(scale, scale);
    if (t <= .19 || t >= .85) pen.drawImage(printed[t <= .19 ? 0 : 1], -WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT);
    else for (let j = 0; j < STRIPS; j++) {
      const u = j / (STRIPS - 1), turned = step(t, .19 + .37 * u, .48 + .37 * u), a = turned * Math.PI, b = sin(a);
      const width = strip * Math.abs(cos(a)) + .48 / scale, height = HEIGHT + 36 * b;
      pen.save(); pen.translate(-WIDTH / 2 + (j + .5) * strip, 19 * b * sin(4.4 * u - 2.2)); pen.transform(1, .27 * b, 0, 1, 0, 0);
      // The edge of the paper, one flat darker side.
      if (b > .025) { pen.fillStyle = '#cdb592'; pen.fillRect(-width / 2 - 3.2 * b, -height / 2, width + 3.2 * b, height); }
      pen.drawImage(printed[turned < .5 ? 0 : 1], j * strip * DENSITY, 0, strip * DENSITY, HEIGHT * DENSITY, -width / 2, -height / 2, width, height);
      if (b > .02) { pen.fillStyle = `rgba(20,21,34,${.37 * b ** 2})`; pen.fillRect(-width / 2, -height / 2, width, height); }
      pen.restore();
    }
    pen.restore();
  } };
}
