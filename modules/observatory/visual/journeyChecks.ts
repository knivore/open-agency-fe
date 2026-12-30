import type { ObservatoryGridPoint as Point } from '../engine/world/grid';

// Test closest approach throughout the stride. Comparing the endpoints alone
// misses a head-on swap and incorrectly accepts two walkers crossing in one tick.
export function checkStride(before: Point[], after: Point[], tile: number) {
  for (let i = 0; i < after.length; i++) {
    const a = before[i],
      b = after[i];
    for (let j = 0; j < i; j++) {
      const x = a.x - before[j].x,
        y = a.y - before[j].y;
      const dx = b.x - after[j].x - x,
        dy = b.y - after[j].y - y;
      const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x + t * dx, y + t * dy) < tile * 0.5) throw Error('Walkers overlap');
    }
    if (!Number.isFinite(b.x + b.y) || Math.hypot(b.x - a.x, b.y - a.y) > tile)
      throw Error('Unexpected movement jump');
  }
}
export function checkPose(direction: string, travel: number, tile: number, cropped: boolean) {
  const vertical = direction === 'down' || direction === 'up';
  if (vertical !== cropped) throw Error('Wrong seated crop');
  const toward = direction === 'up' ? -travel : travel;
  if (vertical ? toward < tile * 0.1 || toward > tile * 0.4 : Math.abs(travel) > 1)
    throw Error('Incorrect chair travel ' + travel);
}
export function checkGesture(actual: string, expected: string, frames: Set<string>, count: number) {
  if (actual !== expected) throw Error('Wrong gesture ' + actual + ' instead of ' + expected);
  if (count > 1 && frames.size < 2) throw Error(expected + ' animation frozen');
}
export function checkLanding(entry: Point, exit: Point) {
  if (entry.x === exit.x && entry.y === exit.y) throw Error('Shared stair lane');
}
