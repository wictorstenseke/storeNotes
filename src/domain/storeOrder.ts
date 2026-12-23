import type { Category } from './categories';

export type Scores = Record<string, number>;

// A store order is kept as a score per category, 0 for first and 1 for last.
export function baselineScores(baseline: Category[]): Scores {
  const last = baseline.length - 1;
  return Object.fromEntries(baseline.map((c, i) => [c, last > 0 ? i / last : 0]));
}

export function effectiveOrder(baseline: Category[], scores?: Scores | null): Category[] {
  const all = { ...baselineScores(baseline), ...(scores ?? {}) };
  return [...baseline].sort(
    (a, b) => all[a] - all[b] || baseline.indexOf(a) - baseline.indexOf(b),
  );
}
