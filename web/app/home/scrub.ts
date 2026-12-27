import { useEffect, useRef } from 'react';
import { clamp } from './timeline';

/**
 * Lets a section build its picture with the scroll. `draw` gets 0 when the section starts and 1 when it is complete.
 * A section does nothing while it is out of sight. With less motion asked for, the picture is simply complete, which is also how it comes from the server.
 */
export function useScrub<T extends HTMLElement>(draw: (progress: number, element: T) => void, { from = .95, to = .45, sticky = false }: { from?: number; to?: number; sticky?: boolean } = {}) {
  const ref = useRef<T>(null), latest = useRef(draw);
  useEffect(() => { latest.current = draw; });
  useEffect(() => {
    const element = ref.current!, calm = matchMedia('(prefers-reduced-motion: reduce)');
    let pending = 0, seen = false, last = -1;
    const paint = () => {
      pending = 0;
      const { top, height } = element.getBoundingClientRect(), long = sticky && height > innerHeight * 1.2;
      const progress = calm.matches ? 1 : clamp(long ? -top / (height - innerHeight) : (innerHeight * from - top) / (innerHeight * (from - to) + (sticky ? height * .5 : 0)));
      if (progress !== last) { last = progress; latest.current(progress, element); }
    };
    const ask = () => { if (seen && !pending) pending = requestAnimationFrame(paint); };
    const watcher = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; pending ||= requestAnimationFrame(paint); }, { rootMargin: '10%' });
    watcher.observe(element);
    addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); calm.addEventListener('change', ask);
    return () => { watcher.disconnect(); cancelAnimationFrame(pending); removeEventListener('scroll', ask); removeEventListener('resize', ask); calm.removeEventListener('change', ask); };
  }, [from, to, sticky]);
  return ref;
}
/** Moves one part of a drawing. */
export const move = (part: Element | null | undefined, x: number, y: number, seen = 1) => {
  if (!part) return;
  const { style } = part as SVGElement;
  style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`; style.opacity = seen.toFixed(3);
};
/** Fast at first, then settling. */
export const settle = (k: number) => 1 - (1 - clamp(k)) ** 3;
