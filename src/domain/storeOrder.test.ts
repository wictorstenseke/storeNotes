import { describe, expect, it } from 'vitest';
import type { Category } from './categories';
import { baselineScores, effectiveOrder } from './storeOrder';

const BASE: Category[] = ['produce', 'dairy', 'frozen', 'candy', 'other'];

describe('baselineScores', () => {
  it('scales position to 0–1', () => {
    expect(baselineScores(BASE)).toEqual({ produce: 0, dairy: 0.25, frozen: 0.5, candy: 0.75, other: 1 });
  });
});

describe('effectiveOrder', () => {
  it('is the baseline when there are no scores', () => {
    expect(effectiveOrder(BASE)).toEqual(BASE);
    expect(effectiveOrder(BASE, null)).toEqual(BASE);
  });

  it('sorts by score and fills missing scores from the baseline', () => {
    expect(effectiveOrder(BASE, { produce: 0.6 })).toEqual(['dairy', 'frozen', 'produce', 'candy', 'other']);
  });

  it('breaks ties by baseline order', () => {
    expect(effectiveOrder(BASE, { frozen: 0.25 })).toEqual(['produce', 'dairy', 'frozen', 'candy', 'other']);
  });
});
