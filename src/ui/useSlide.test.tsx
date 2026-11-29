import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSlide } from './useSlide';

// jsdom lays nothing out and cannot animate. Here every line is 32px tall and
// stacked in the order it has in the page, and each animation is recorded.
const ROW = 32;
let ran: Array<{ on: string; frames: Keyframe[] }>;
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
const moves = () =>
  Object.fromEntries(ran.map(({ on, frames }) => [on, frames.map((f) => f.transform ?? f.height ?? `opacity ${f.opacity}`)]));

beforeEach(() => {
  ran = [];
  const proto = HTMLElement.prototype;
  vi.spyOn(proto, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement;
  });
  vi.spyOn(proto, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement ? [...this.parentElement.children].indexOf(this) * ROW : 0;
  });
  vi.spyOn(proto, 'offsetHeight', 'get').mockReturnValue(ROW);
  proto.animate = function (this: HTMLElement, frames) {
    ran.push({ on: this.dataset.testid ?? this.textContent ?? '', frames: frames as Keyframe[] });
    return { playState: 'finished', cancel() {} } as unknown as Animation;
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as { animate?: unknown }).animate;
});

describe('useSlide', () => {
  it('leaves a list alone when it first appears and when nothing in it changed place', () => {
    const { rerender } = render(show(['a', 'b', 'c']));
    rerender(show(['a', 'b', 'c']));
    expect(ran).toEqual([]);
  });

  it('slides the lines below a removed one up, and the removed line is gone from the page', () => {
    const { rerender } = render(show(['a', 'b', 'c', 'd']));
    rerender(show(['a', 'c', 'd']));
    expect(moves()).toEqual({
      c: ['translateY(32px)', 'none'],
      d: ['translateY(32px)', 'none'],
      list: ['128px', '96px'],
    });
    expect([...screen.getByTestId('list').children].map((el) => el.textContent)).toEqual(['a', 'c', 'd']);
  });

  it('fades a new line in and slides the lines it pushed down', () => {
    const { rerender } = render(show(['a', 'b']));
    rerender(show(['a', 'x', 'b']));
    expect(moves()).toEqual({
      x: ['opacity 0', 'opacity 1'],
      b: ['translateY(-32px)', 'none'],
      list: ['64px', '96px'],
    });
  });

  it('slides a line that changed place both ways', () => {
    const { rerender } = render(show(['a', 'b', 'c']));
    rerender(show(['c', 'a', 'b']));
    expect(moves()).toEqual({
      c: ['translateY(64px)', 'none'],
      a: ['translateY(-32px)', 'none'],
      b: ['translateY(-32px)', 'none'],
    });
  });

  it('stays out of the way while paused, then slides from where the lines ended up', () => {
    const { rerender } = render(show(['a', 'b', 'c']));
    controls.pause();
    rerender(show(['b', 'a', 'c']));
    expect(ran).toEqual([]);
    controls.resume();
    rerender(show(['b', 'c']));
    expect(moves()).toEqual({ c: ['translateY(32px)', 'none'], list: ['96px', '64px'] });
  });

  it('moves nothing for someone who asked for reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const { rerender } = render(show(['a', 'b']));
    rerender(show(['b']));
    expect(ran).toEqual([]);
  });
});
