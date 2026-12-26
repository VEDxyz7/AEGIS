'use client';

import { useEffect, useRef, useState } from 'react';
import { Logo } from '../logo';
import type { Banknote } from './banknote';
import type { Sculpture } from './sculpture';
import { LOGO } from './size';
import { clamp, isTall, noteTime, roomTime, sidesAt, statementsAt, step, viewAt } from './timeline';

const OPENING_MS = 1700;
const statements = [
  { image: 'many', seen: 'From the front, 2,248 blocks spell MANY.', title: 'Many agencies.', text: 'Several aid agencies can help the same family.' },
  { image: 'one', seen: 'From the side, the same blocks spell ONE.', title: 'One shared limit.', text: 'A later payment fills only what is missing.' },
  { image: '', seen: 'From above, they close into the AEGIS logo.', title: 'Private payments.', text: 'No agency sees what another one paid.' },
];
const views = [
  { image: 'note-agency', title: 'What the agency sees', seen: 'The agency’s side of the note says: agency, processed, amount hidden.' },
  { image: 'note-family', title: 'What the family sees', seen: 'The family’s side of the note says: family, UAH 1,500, second payment.' },
];
/** The header is clear while the sculpture stands still behind it, and light over the dark section. */
const setTone = (tone?: 'clear' | 'dark') => {
  const { dataset } = document.documentElement;
  if (dataset.tone !== tone) { if (tone) dataset.tone = tone; else delete dataset.tone; }
};
function hasWebGl() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}

/**
 * The sculpture and the banknote. The scroll position is the only clock. The page starts with still pictures and every word in it.
 * It becomes a scene only if the browser can draw one and the visitor has not asked for less motion.
 */
export function Story({ children }: { children: React.ReactNode }) {
  const [live, setLive] = useState(false);
  const room = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), words = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLElement>(null), noteCanvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const choose = () => setLive(!calm.matches && hasWebGl());
    choose();
    calm.addEventListener('change', choose);
    return () => calm.removeEventListener('change', choose);
  }, []);

  // The header's colour, with or without the scene.
  useEffect(() => {
    const paint = () => {
      const middle = 40, dark = note.current!.getBoundingClientRect(), first = room.current!.getBoundingClientRect();
      setTone(dark.top <= middle && dark.bottom > middle ? 'dark' : live && first.bottom >= innerHeight - 1 ? 'clear' : undefined);
    };
    paint();
    addEventListener('scroll', paint, { passive: true }); addEventListener('resize', paint);
    return () => { removeEventListener('scroll', paint); removeEventListener('resize', paint); setTone(); };
  }, [live]);

  useEffect(() => {
    if (!live) return;
    const frame = stage.current!, picture = canvas.current!, logo = frame.querySelector<SVGElement>('.final-logo')!;
    const titles = [...frame.querySelectorAll<HTMLElement>('.views li')], heading = words.current!, captions = [...note.current!.querySelectorAll<HTMLElement>('.views li')];
    const pen = noteCanvas.current!.getContext('2d', { alpha: false })!;
    let sculpture: Sculpture | undefined, banknote: Banknote | undefined, stopped = false, pending = 0, openedAt = 0;
    let width = 0, height = 0, roomTop = 0, roomLength = 1, noteTop = 0, noteLength = 1;
    let drawn = '', drawnNote = '';
    const show = (element: HTMLElement | SVGElement, amount: number) => { element.style.opacity = amount.toFixed(3); };

    function paint(now: number) {
      pending = 0;
      if (stopped) return;
      const y = Math.max(0, scrollY);
      if (y <= noteTop + 1) {
        const t = roomTime((y - roomTop) / roomLength);
        const opening = sculpture ? 1 - (1 - clamp((now - openedAt) / OPENING_MS)) ** 3 : 0;
        const state = `${t}:${opening}:${width}:${height}`;
        if (sculpture && drawn !== state) { sculpture.draw(t, opening); drawn = state; }
        statementsAt(t).forEach((amount, i) => show(titles[i], amount));
        // The heading scrolls away with the page and fades, so MANY has the picture to itself.
        const left = 1 - step(y - roomTop, height * .04, height * .24);
        show(heading, left); heading.style.pointerEvents = left < .2 ? 'none' : '';
        // The last blocks and the logo are the same picture here, so nobody sees the change.
        show(logo, sculpture ? step(t, .968, .982) : 0);
        if (opening < 1 && sculpture) ask();
      }
      if (banknote && y > noteTop - height - 1 && y < noteTop + noteLength + height + 1) {
        const t = noteTime((y - noteTop) / noteLength), state = `${t}:${width}:${height}`;
        if (drawnNote !== state) { banknote.draw(pen, width, height, t); drawnNote = state; }
        sidesAt(t).forEach((amount, i) => show(captions[i], amount));
      }
    }
    function ask() { if (!pending && !stopped) pending = requestAnimationFrame(paint); }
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
      const { scale, x, y } = viewAt(1, width, height), size = Math.round(scale * LOGO);
      logo.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px;opacity:0`;
      drawn = drawnNote = '';
      cancelAnimationFrame(pending); pending = 0;
      // A resized canvas is empty, so it is filled before the browser shows it.
      paint(performance.now());
    }
    const pixelRatio = () => Math.min(devicePixelRatio || 1, isTall(width, height) ? 1.5 : 2);
    /** Still pictures take over, at the same place in the story. */
    const giveUp = () => {
      if (stopped) return;
      const inRoom = scrollY > height * .6 && scrollY < noteTop, passed = titles.findLastIndex(title => Number(title.style.opacity) > .5);
      setLive(false);
      if (inRoom) requestAnimationFrame(() => stage.current?.querySelectorAll('.views li')[Math.max(0, passed)]?.scrollIntoView());
    };
    const lost = (event: Event) => { event.preventDefault(); giveUp(); };

    async function start() {
      const [{ createSculpture, sharpnessFor }, { createBanknote }] = await Promise.all([import('./sculpture'), import('./banknote')]);
      if (stopped) return;
      const made = await createSculpture(picture, sharpnessFor(width, height, pixelRatio()));
      if (stopped) { made.dispose(); return; }
      sculpture = made; openedAt = performance.now();
      picture.addEventListener('webglcontextlost', lost);
      measure();
      frame.dataset.ready = '';
      const style = getComputedStyle(document.documentElement), fonts = { sans: style.getPropertyValue('--sans'), mono: style.getPropertyValue('--mono') };
      await Promise.all([document.fonts.load(`bold 70px ${fonts.sans}`), document.fonts.load(`17px ${fonts.mono}`)]).catch(() => {});
      // Printing the note takes a moment, so it waits until the opening turn is over.
      await new Promise(resolve => setTimeout(resolve, scrollY > height ? 0 : OPENING_MS));
      if (stopped) return;
      banknote = createBanknote(fonts); ask();
    }
    measure();
    // Two frames later the first text is on the screen. Only then is Three.js loaded.
    const waiting = requestAnimationFrame(() => requestAnimationFrame(() => { if (!stopped) void start().catch(giveUp); }));
    const size = new ResizeObserver(measure);
    size.observe(frame);
    addEventListener('scroll', ask, { passive: true });
    return () => {
      stopped = true;
      cancelAnimationFrame(waiting); cancelAnimationFrame(pending); size.disconnect();
      removeEventListener('scroll', ask); picture.removeEventListener('webglcontextlost', lost);
      delete frame.dataset.ready; sculpture?.dispose();
      for (const element of [...titles, ...captions, logo, heading]) element.removeAttribute('style');
    };
  }, [live]);

  return <div className="story" data-live={live || undefined}>
    <section className="room" ref={room} aria-labelledby="title">
      <div className="opening" ref={words}>{children}</div>
      <div className="stage" ref={stage}>
        <img className="cloud" src="/home/cloud.webp" width="1344" height="717" alt="" fetchPriority="low"/>
        {/* A new canvas for every start, because a browser never gives a lost one back. */}
        {live && <canvas ref={canvas} aria-hidden="true"/>}
        <ol className="views">{statements.map(({ image, seen, title, text }) => <li key={title}>
          {image ? <img src={`/home/${image}.webp`} width="1320" height="440" alt="" loading="lazy"/> : <Logo className="still-logo"/>}
          <p className="sr-only">{seen}</p><p className="spoken">{title}</p><p>{text}</p></li>)}</ol>
        <Logo className="final-logo"/>
      </div>
    </section>
    <section className="note" ref={note} aria-labelledby="two-views">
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
