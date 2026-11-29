import { useCallback, useLayoutEffect, useRef } from 'react';
import { SLIDE_MS } from './motion';

type Places = { tops: Map<HTMLElement, number>; height: number };

// Where each line sits inside the list, and how tall the lines are together.
// offsetTop is the laid-out place: a line in mid-slide or shifted by a drag
// still reports where it belongs.
function measure(list: HTMLElement): Places {
  const tops = new Map<HTMLElement, number>();
  let start = 0;
  let end = 0;
  for (const child of list.children) {
    const row = child as HTMLElement;
    const top = row.offsetParent === list ? row.offsetTop : row.offsetTop - list.offsetTop;
    if (tops.size === 0) start = top;
    tops.set(row, top);
    end = top + row.offsetHeight;
  }
  return { tops, height: end - start };
}

const sameLines = (rows: HTMLElement[], tops: Map<HTMLElement, number>) => {
  if (rows.length !== tops.size) return false;
  let at = 0;
  for (const row of tops.keys()) if (row !== rows[at++]) return false;
  return true;
};

const still = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Slide = {
  list: HTMLElement;
  // How far from its place each moved line starts.
  rows: Map<HTMLElement, number>;
  height: { from: number; to: number } | null;
  started: number;
  frame: number;
  timer: ReturnType<typeof setTimeout> | undefined;
};

// How much of the way is left: 1 at the start, 0 once the lines are in place. Eases out.
const left = (slide: Slide, now: number) => {
  const t = Math.min(1, Math.max(0, (now - slide.started) / SLIDE_MS));
  return (1 - t) ** 2;
};

const heightAt = ({ from, to }: { from: number; to: number }, rest: number) => to + (from - to) * rest;

// Ordinary inline styles, cleared when the lines are in place.
function draw(slide: Slide, rest: number) {
  for (const [row, shift] of slide.rows) row.style.translate = rest > 0 ? `0 ${shift * rest}px` : '';
  if (slide.height) slide.list.style.height = rest > 0 ? `${heightAt(slide.height, rest)}px` : '';
}

// Slides the lines of a list to their new places when one is added, removed or
// moved, and lets what follows the list slide along.
//
// The slide is a plain style written every frame, not an animation handed to
// the browser. A transform animation is drawn by the system compositor, apart
// from the page, and on iPhone the two came apart: after the app was opened or
// brought back, lines stayed drawn where they had been while taps went to
// where they really were, so pressing one line ticked another a few lines
// down, until the app was restarted. A style the page sets itself is both what
// is drawn and what is pressed. Nothing is faded for the same reason, and a
// line that left the list is gone at once: the library used before put it back
// in the page to fade it out, and it stayed there if the fade never finished.
export function useSlide<T extends HTMLElement>() {
  const list = useRef<T | null>(null);
  const places = useRef<{ of: T; last: Places } | null>(null);
  const paused = useRef(false);
  const sliding = useRef<Slide | null>(null);

  // Ends the slide where it is and puts every line in its place. Returns what was cut short.
  const stop = useCallback(() => {
    const slide = sliding.current;
    if (!slide) return null;
    sliding.current = null;
    cancelAnimationFrame(slide.frame);
    clearTimeout(slide.timer);
    const rest = left(slide, performance.now());
    draw(slide, 0);
    return { slide, rest };
  }, []);

  const ref = useCallback(
    (el: T | null) => {
      list.current = el;
      if (!el) return;
      // A line that grows or shrinks (its text wraps) moves the ones below it
      // without the list changing, so follow sizes too.
      const sizes =
        typeof ResizeObserver === 'undefined'
          ? null
          : new ResizeObserver(() => {
              places.current = { of: el, last: measure(el) };
            });
      sizes?.observe(el);
      return () => {
        sizes?.disconnect();
        stop();
        list.current = null;
      };
    },
    [stop],
  );

  // After every render: only a change in which lines there are, or their order, does anything.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) {
      places.current = null;
      return;
    }
    const before = places.current?.of === el ? places.current.last : null;
    if (before && sameLines([...el.children] as HTMLElement[], before.tops)) return;

    const after = measure(el);
    places.current = { of: el, last: after };
    // A slide under way carries on from where it has got to.
    const cut = stop();
    // Nothing to slide from when the list has only just appeared.
    if (!before || paused.current || typeof requestAnimationFrame !== 'function' || still()) return;

    const rows = new Map<HTMLElement, number>();
    for (const [row, top] of after.tops) {
      const from = before.tops.get(row);
      if (from === undefined) continue; // a new line simply appears
      const shift = from - top + (cut ? (cut.slide.rows.get(row) ?? 0) * cut.rest : 0);
      if (shift !== 0) rows.set(row, shift);
    }
    const from = cut?.slide.height ? heightAt(cut.slide.height, cut.rest) : before.height;
    const height = from === after.height ? null : { from, to: after.height };
    if (rows.size === 0 && !height) return;

    const slide: Slide = { list: el, rows, height, started: performance.now(), frame: 0, timer: undefined };
    const step = (now: number) => {
      if (sliding.current !== slide) return;
      const rest = left(slide, now);
      if (rest === 0) stop();
      else {
        draw(slide, rest);
        slide.frame = requestAnimationFrame(step);
      }
    };
    sliding.current = slide;
    // Before the browser paints, so the lines are first seen where they were.
    draw(slide, 1);
    slide.frame = requestAnimationFrame(step);
    // Frames stop coming while the app is in the background. The lines must not wait for them.
    slide.timer = setTimeout(() => {
      if (sliding.current === slide) stop();
    }, SLIDE_MS + 120);
  });

  // dnd-kit moves the lines itself while one is dragged, and they are already
  // in place when it is dropped.
  const pause = useCallback(() => {
    paused.current = true;
    stop();
  }, [stop]);
  const resume = useCallback(() => {
    paused.current = false;
  }, []);

  return { ref, pause, resume };
}
