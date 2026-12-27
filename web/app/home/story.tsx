'use client';

import { useEffect, useRef, useState } from 'react';
import { MARK } from '../site';
import type { Banknote } from './banknote';
import type { LogoShape, Sculpture } from './sculpture';
import { createSharpness } from './sharpness';
import { clamp, finalSize, isTall, paced, sidesAt, statementsAt, step, viewAt } from './timeline';

const OPENING_MS = 1900;
/** The mark's own picture is 714 units wide, and its shapes fill 660 of them. */
const MARK_BOX = { size: 714 / 660, left: (270 - 297) / 660, top: (283 - 311) / 660 };
const statements = [
  { image: 'many', seen: 'From the front, 2,248 blocks spell MANY.', title: 'Many agencies.', text: 'Several aid agencies can help the same family.' },
  { image: 'one', seen: 'From the side, the same blocks spell ONE.', title: 'One shared limit.', text: 'A later payment fills only what is missing.' },
  { image: '', seen: 'From above, they close into the AEGIS logo.', title: 'Private payments.', text: 'No agency sees what another one paid.' },
];
const views = [
  { image: 'note-agency', title: 'What the agency sees', seen: 'The agency’s side of the note says: agency, processed, amount hidden.' },
  { image: 'note-family', title: 'What the family sees', seen: 'The family’s side of the note says: family, UAH 1,500, second payment.' },
];
function hasWebGl() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}
/** Reads the logo's shapes from its file, so there is no second copy of them. */
async function readMark(): Promise<LogoShape[]> {
  const drawing = new DOMParser().parseFromString(await (await fetch(MARK)).text(), 'image/svg+xml');
  return [...drawing.querySelectorAll('polygon')].map(shape => ({ colour: shape.getAttribute('fill')!, points: shape.getAttribute('points')!.split(/[\s,]+/).map(Number) }));
}

/**
 * The sculpture and the banknote. The scroll position sets the view, and a small idle movement lies on top of it.
 * The page starts with still pictures and every word in it. It becomes a scene only if the browser can draw one and the visitor has not asked for less motion.
 * Tests switch the idle movement off with data-idle="off" on the html element.
 */
export function Story({ children }: { children: React.ReactNode }) {
  const [live, setLive] = useState(false);
  const room = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), words = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLElement>(null), noteCanvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const choose = () => { const able = !calm.matches && hasWebGl(); if (able) document.documentElement.dataset.tall = ''; else delete document.documentElement.dataset.tall; setLive(able); };
    choose();
    calm.addEventListener('change', choose);
    return () => calm.removeEventListener('change', choose);
  }, []);

  // The header stays away until the banknote has left the screen.
  useEffect(() => {
    const page = document.documentElement;
    const look = () => {
      if (!note.current) return;
      const past = note.current.getBoundingClientRect().bottom <= 72;
      if (past === 'pastStory' in page.dataset) return;
      if (past) { page.dataset.pastStory = ''; return; }
      delete page.dataset.pastStory;
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused.closest('.mast') && !focused.matches(':focus-visible')) focused.blur();
    };
    look();
    addEventListener('scroll', look, { passive: true }); addEventListener('resize', look);
    return () => { removeEventListener('scroll', look); removeEventListener('resize', look); delete page.dataset.pastStory; };
  }, [live]);

  useEffect(() => {
    if (!live) return;
    const frame = stage.current!, picture = canvas.current!, logo = frame.querySelector<HTMLElement>('.final-logo')!, shine = logo.querySelector<HTMLElement>('i')!, sign = room.current!.querySelector<HTMLElement>('.scroll-sign')!;
    const titles = [...frame.querySelectorAll<HTMLElement>('.views li')], heading = words.current!, captions = [...note.current!.querySelectorAll<HTMLElement>('.views li')];
    const pen = noteCanvas.current!.getContext('2d', { alpha: false })!;
    let sculpture: Sculpture | undefined, banknote: Banknote | undefined, stopped = false, pending = 0, openedAt = 0;
    let width = 0, height = 0, roomTop = 0, roomLength = 1, noteTop = 0, noteLength = 1;
    /** True while one picture asks for the next. Only then does the time between two pictures say something about the computer. */
    let looping = false;
    let drawn = '', drawnNote = '', last = 0, clock = 0, idle = 0, scrolledAt = 0;
    const sharpness = createSharpness(), rest = () => { sharpness.rest(); last = performance.now(); };
    const mouse = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
    const show = (element: HTMLElement, amount: number) => { const next = amount.toFixed(3); if (element.style.opacity !== next) element.style.opacity = next; };

    function paint(now: number) {
      pending = 0;
      if (stopped) return;
      const y = Math.max(0, scrollY), passed = Math.min(64, now - last), alive = document.documentElement.dataset.idle !== 'off' && !sharpness.tired;
      if (sculpture && looping && now - openedAt > 700 && y <= noteTop && sharpness.watch(now - last)) sculpture.resize(width, height, pixelRatio());
      last = now; looping = false;
      if (y <= noteTop + 1) {
        const s = paced(clamp((y - roomTop) / roomLength)), opening = sculpture ? 1 - (1 - clamp((now - openedAt) / OPENING_MS)) ** 3 : 0;
        // The small movements are strongest while the scroll rests, and never stop with a jerk.
        if (alive) { clock += passed / 1000; idle += ((now - scrolledAt < 160 ? .35 : 1) - idle) * (1 - Math.exp(-passed / 420)); } else idle = clock = 0;
        const follow = 1 - Math.exp(-passed / 260);
        mouse.x += (aim.x - mouse.x) * follow; mouse.y += (aim.y - mouse.y) * follow;
        const state = `${s}:${opening}:${width}:${height}`;
        if (sculpture && (alive || drawn !== state)) { sculpture.draw(s, opening, clock, idle, mouse); drawn = state; }
        statementsAt(s).forEach((amount, i) => show(titles[i], amount));
        // The heading stays low, sinks a little and is gone within a tenth of a screen, so no block ever runs through it.
        const left = clamp((y - roomTop) / (height * .11));
        show(heading, 1 - step(left, .08, 1)); show(sign, 1 - step(left, 0, .8));
        const sunk = `translateY(${(left * height * .025).toFixed(1)}px)`; if (heading.style.transform !== sunk) heading.style.transform = sunk;
        // The last blocks and the logo's own file are the same picture here, so nobody sees the change.
        const view = viewAt(s, width, height), end = viewAt(1, width, height), whole = sculpture ? step(s, .868, .884) : 0;
        show(logo, whole);
        logo.style.transform = `translateY(${view.y - end.y}px) rotate(${180 - view.turn * 180 / Math.PI}deg) scale(${view.scale / end.scale})`;
        shine.style.transform = `translateX(${(clock / 7.5 % 1 * 3.2 - 1.1) * 100}%)`; show(shine, .26 * idle * whole);
        if (sculpture && (opening < 1 || alive)) { looping = true; ask(); }
      }
      if (banknote && y > noteTop - height - 1 && y < noteTop + noteLength + height + 1) {
        const s = clamp((y - noteTop) / noteLength), state = `${s}:${width}:${height}`;
        if (drawnNote !== state) { banknote.draw(pen, width, height, s); drawnNote = state; }
        sidesAt(s).forEach((amount, i) => show(captions[i], amount));
      }
    }
    function ask() { if (!pending && !stopped) pending = requestAnimationFrame(paint); }
    const scrolled = () => { scrolledAt = performance.now(); ask(); };
    const moved = (event: PointerEvent) => { if (event.pointerType === 'mouse') { aim.x = event.clientX / width * 2 - 1; aim.y = event.clientY / height * 2 - 1; } };
    function measure() {
      width = frame.clientWidth; height = frame.clientHeight;
      if (!width || !height) return;
      roomTop = room.current!.offsetTop; roomLength = Math.max(1, room.current!.offsetHeight - height);
      noteTop = note.current!.offsetTop; noteLength = Math.max(1, note.current!.offsetHeight - height);
      const ratio = pixelRatio();
      sculpture?.resize(width, height, ratio);
      const paper = noteCanvas.current!;
      paper.width = Math.round(width * ratio); paper.height = Math.round(height * ratio);
      pen.setTransform(paper.width / width, 0, 0, paper.height / height, 0, 0);
      const { size, x, y } = finalSize(width, height), left = x - size / 2, top = y - size / 2;
      Object.assign(logo.style, { width: `${size * MARK_BOX.size}px`, height: `${size * MARK_BOX.size}px`, left: `${left + size * MARK_BOX.left}px`, top: `${top + size * MARK_BOX.top}px`, transformOrigin: `${-size * MARK_BOX.left + size / 2}px ${-size * MARK_BOX.top + size / 2}px` });
      drawn = drawnNote = '';
      cancelAnimationFrame(pending); pending = 0;
      // A resized canvas is empty, so it is filled before the browser shows it.
      paint(performance.now());
    }
    const pixelRatio = () => Math.min(devicePixelRatio || 1, isTall(width, height) ? 1.5 : 2) * sharpness.share;
    /** Still pictures take over, at the same place in the story. */
    const giveUp = () => {
      if (stopped) return;
      const inRoom = scrollY > height * .6 && scrollY < noteTop, passed = titles.findLastIndex(title => Number(title.style.opacity) > .5);
      delete document.documentElement.dataset.tall; setLive(false);
      if (inRoom) requestAnimationFrame(() => stage.current?.querySelectorAll('.views li')[Math.max(0, passed)]?.scrollIntoView());
    };
    const lost = (event: Event) => { event.preventDefault(); giveUp(); };

    async function start() {
      const mark = new Image();
      mark.src = MARK;
      const [{ createSculpture, sharpnessFor }, { createBanknote }, shapes] = await Promise.all([import('./sculpture'), import('./banknote'), readMark(), mark.decode()]);
      if (stopped) return;
      const made = await createSculpture(picture, shapes, sharpnessFor(width, height, pixelRatio()));
      if (stopped) { made.dispose(); return; }
      sculpture = made; openedAt = last = performance.now();
      picture.addEventListener('webglcontextlost', lost);
      measure();
      frame.dataset.ready = '';
      const font = getComputedStyle(document.documentElement).getPropertyValue('--sans');
      await Promise.all([document.fonts.load(`600 72px ${font}`), document.fonts.load(`500 16px ${font}`)]).catch(() => {});
      // Printing the note takes a moment, so it waits until the opening turn is over.
      await new Promise(resolve => setTimeout(resolve, scrollY > height ? 0 : OPENING_MS));
      if (stopped) return;
      const printed = await createBanknote(font, mark);
      if (stopped) return;
      banknote = printed; ask();
    }
    measure();
    // Two frames later the first text is on the screen. Only then is Three.js loaded.
    const waiting = requestAnimationFrame(() => requestAnimationFrame(() => { if (!stopped) void start().catch(giveUp); }));
    const size = new ResizeObserver(measure);
    size.observe(frame);
    addEventListener('scroll', scrolled, { passive: true }); addEventListener('pointermove', moved, { passive: true }); document.addEventListener('visibilitychange', rest);
    return () => {
      stopped = true;
      cancelAnimationFrame(waiting); cancelAnimationFrame(pending); size.disconnect();
      removeEventListener('scroll', scrolled); removeEventListener('pointermove', moved); document.removeEventListener('visibilitychange', rest); picture.removeEventListener('webglcontextlost', lost);
      delete frame.dataset.ready; sculpture?.dispose();
      for (const element of [...titles, ...captions, logo, heading, sign, shine]) element.removeAttribute('style');
    };
  }, [live]);

  return <div className="story" data-live={live || undefined}>
    <section className="room" ref={room} aria-labelledby="title">
      <div className="opening"><div ref={words}>{children}</div><p className="scroll-sign" aria-hidden="true">Scroll<i/></p></div>
      <div className="stage" ref={stage}>
        <picture><source media="(max-aspect-ratio: 94/100)" srcSet="/home/cloud-small.webp"/><img className="cloud" src="/home/cloud.webp" width="1440" height="760" alt=""/></picture>
        {/* A new canvas for every start, because a browser never gives a lost one back. */}
        {live && <canvas ref={canvas} aria-hidden="true"/>}
        <ol className="views">{statements.map(({ image, seen, title, text }) => <li key={title}>
          <img className={image ? undefined : 'still-logo'} src={image ? `/home/${image}.webp` : MARK} width={image ? 1320 : 714} height={image ? 440 : 714} alt="" loading="lazy"/>
          <p className="sr-only">{seen}</p><p className="spoken">{title}</p><p>{text}</p></li>)}</ol>
        <div className="final-logo" aria-hidden="true"><img src={MARK} alt=""/><span><i/></span></div>
      </div>
    </section>
    <section className="note on-ink" ref={note} aria-labelledby="two-views">
      <div className="stage">
        {live && <canvas ref={noteCanvas} aria-hidden="true"/>}
        <h2 id="two-views" className="spoken">One payment. Two views.</h2>
        <ol className="views">{views.map(({ image, seen, title }) => <li key={title}>
          <img src={`/home/${image}.webp`} width="1456" height="706" alt="" loading="lazy"/><p className="sr-only">{seen}</p><p className="spoken">{title}</p></li>)}</ol>
        <p className="example">Example with made-up numbers</p>
      </div>
    </section>
  </div>;
}
