import { AIM_MS } from './motion';

// When lines last changed place, anywhere in the note: a list that grows or
// shrinks moves the lists below it too.
let movedAt = -Infinity;

export function linesMoved(): void {
  movedAt = performance.now();
}

// True while a tap can only have been aimed at the lines as they were before
// they moved. Such a tap is dropped: ticking nothing is a tap to repeat, ticking
// the line that slid under the finger hides a different item in the done group.
export function aimedBeforeMove(): boolean {
  return performance.now() - movedAt < AIM_MS;
}
