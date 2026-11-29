import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SLIDE_MS } from './motion';
import { useSlide } from './useSlide';

// jsdom lays nothing out. Here every line is 32px tall and stacked in the
// order it has in the page; the clock and the frames are stepped by hand.
const ROW = 32;
let controls: { pause(): void; resume(): void };

function List({ ids }: { ids: string[] }) {
  const slide = useSlide<HTMLDivElement>();
  controls = slide;
  return (
    <div ref={slide.ref} data-testid="list">
      {ids.map((id) => (
        <div key={id}>{id}</div>
      ))}
    </div>
  );
}

const show = (ids: string[]) => <List ids={ids} />;
const list = () => screen.getByTestId('list');
const line = (id: string) => screen.getByText(id);
// What is drawn right now: each shifted line, and the list if its height is held.
const drawn = () => {
  const shifted: Record<string, string> = {};
  for (const el of [...list().children] as HTMLElement[]) {
    if (el.style.translate) shifted[el.textContent ?? ''] = el.style.translate;
  }
  if (list().style.height) shifted.list = list().style.height;
  return shifted;
};

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  });
  const proto = HTMLElement.prototype;
  vi.spyOn(proto, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement;
  });
  vi.spyOn(proto, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement ? [...this.parentElement.children].indexOf(this) * ROW : 0;
  });
  vi.spyOn(proto, 'offsetHeight', 'get').mockReturnValue(ROW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useSlide', () => {
  it('leaves a list alone when it first appears and when nothing in it changed place', () => {
    const { rerender } = render(show(['a', 'b', 'c']));
    rerender(show(['a', 'b', 'c']));
    expect(drawn()).toEqual({});
  });

  it('starts the lines below a removed one where they were, and the removed line is gone from the page', () => {
    const { rerender } = render(show(['a', 'b', 'c', 'd']));
    rerender(show(['a', 'c', 'd']));
    expect(drawn()).toEqual({ c: '0 32px', d: '0 32px', list: '128px' });
    expect([...list().children].map((el) => el.textContent)).toEqual(['a', 'c', 'd']);
  });

  it('eases them into place and leaves no style behind', () => {
    const { rerender } = render(show(['a', 'b', 'c']));
    rerender(show(['a', 'c']));
    vi.advanceTimersByTime(SLIDE_MS / 2);
    const halfway = parseFloat(line('c').style.translate.split(' ')[1]);
    expect(halfway).toBeGreaterThan(0);
    expect(halfway).toBeLessThan(ROW / 2);
    vi.advanceTimersByTime(SLIDE_MS);
    expect(drawn()).toEqual({});
  });

  it('lets a new line appear in place and slides the lines it pushed down', () => {
    const { rerender } = render(show(['a', 'b']));
    rerender(show(['a', 'x', 'b']));
    expect(drawn()).toEqual({ b: '0 -32px', list: '64px' });
  });

  it('slides a line that changed place both ways', () => {
    const { rerender } = render(show(['a', 'b', 'c']));
    rerender(show(['c', 'a', 'b']));
    expect(drawn()).toEqual({ c: '0 64px', a: '0 -32px', b: '0 -32px' });
  });

  it('carries on from where a slide had got to when the list changes again', () => {
    const { rerender } = render(show(['a', 'b', 'c', 'd']));
    rerender(show(['a', 'c', 'd']));
    vi.advanceTimersByTime(SLIDE_MS / 2); // a quarter of the way left: d is drawn 8px below its place
    rerender(show(['a', 'd']));
    expect(drawn()).toEqual({ d: '0 40px', list: '104px' });
  });

  it('puts the lines in place even when no frame ever comes', () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const { rerender } = render(show(['a', 'b', 'c']));
    rerender(show(['a', 'c']));
    expect(drawn()).toEqual({ c: '0 32px', list: '96px' });
    vi.advanceTimersByTime(SLIDE_MS + 200);
    expect(drawn()).toEqual({});
    vi.unstubAllGlobals();
  });

  it('stays out of the way while paused, then slides from where the lines ended up', () => {
    const { rerender } = render(show(['a', 'b', 'c']));
    controls.pause();
    rerender(show(['b', 'a', 'c']));
    expect(drawn()).toEqual({});
    controls.resume();
    rerender(show(['b', 'c']));
    expect(drawn()).toEqual({ c: '0 32px', list: '96px' });
  });

  it('puts the lines in place at once when it is paused mid-slide', () => {
    const { rerender } = render(show(['a', 'b', 'c']));
    rerender(show(['a', 'c']));
    controls.pause();
    expect(drawn()).toEqual({});
  });

  it('moves nothing for someone who asked for reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const { rerender } = render(show(['a', 'b']));
    rerender(show(['b']));
    expect(drawn()).toEqual({});
  });
});
