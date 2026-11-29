import { useCallback, useLayoutEffect, useRef } from 'react';
import { MOTION } from './motion';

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

// Slides the lines of a list to their new places when one is added, removed or
// moved, fades a new one in, and lets what follows the list slide along.
//
// It only ever animates lines that are in the list, and a line that left is
// gone at once. The library this replaces put a removed line back in the page
// to fade it out and took it away when the fade finished. A fade that was cut
// short (a hold on another line starts a drag, which stops the animations) left
// that copy in the page for good: drawn ticked on top of the line that had
// moved into its place, with taps falling through to the line underneath. It
// also scrolled the window, which the fixed app shell must never be.
export function useSlide<T extends HTMLElement>() {
  const list = useRef<T | null>(null);
  const places = useRef<{ of: T; last: Places } | null>(null);
  const paused = useRef(false);
  const moving = useRef(new WeakMap<Element, Animation>());

  const ref = useCallback((el: T | null) => {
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
      list.current = null;
    };
  }, []);

  // After every render: only a change in which lines there are, or their order, does anything.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) {
      places.current = null;
      return;
    }
    const before = places.current?.of === el ? places.current.last : null;
    const rows = [...el.children] as HTMLElement[];
    if (before && sameLines(rows, before.tops)) return;

    const after = measure(el);
    places.current = { of: el, last: after };
    // Nothing to slide from when the list has only just appeared.
    if (!before || paused.current || typeof el.animate !== 'function' || still()) return;

    const run = (target: HTMLElement, frames: Keyframe[]) => {
      moving.current.set(target, target.animate(frames, MOTION));
    };
    // Where an interrupted slide had got to, so the next one starts from what is on screen.
    const interrupt = (target: HTMLElement, side: 'top' | 'height') => {
      const running = moving.current.get(target);
      if (running?.playState !== 'running') return null;
      const drawn = target.getBoundingClientRect()[side];
      running.cancel();
      return drawn;
    };

    for (const [row, top] of after.tops) {
      const from = before.tops.get(row);
      if (from === undefined) {
        run(row, [{ opacity: 0 }, { opacity: 1 }]);
        continue;
      }
      const drawn = interrupt(row, 'top');
      const carried = drawn === null ? 0 : drawn - row.getBoundingClientRect().top;
      const shift = from - top + carried;
      if (shift !== 0) run(row, [{ transform: `translateY(${shift}px)` }, { transform: 'none' }]);
    }

    const height = interrupt(el, 'height') ?? before.height;
    if (height !== after.height) {
      run(el, [{ height: `${height}px` }, { height: `${after.height}px` }]);
    }
  });

  // dnd-kit moves the lines itself while one is dragged, and they are already
  // in place when it is dropped.
  const pause = useCallback(() => {
    paused.current = true;
    const el = list.current;
    if (!el) return;
    for (const target of [el, ...el.children]) moving.current.get(target)?.cancel();
  }, []);
  const resume = useCallback(() => {
    paused.current = false;
  }, []);

  return { ref, pause, resume };
}
