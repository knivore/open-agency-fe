import type { Outside } from './GroundView';

// Keep reservations and simulation coordinates exact. Only move the artwork
// sideways, and only where it competes with another sprite in the same lane.
export function spaceWalkers<T extends Pick<Outside, 'id' | 'point' | 'walking' | 'atStop'>>(
  walkers: T[]
): T[] {
  if (walkers.length < 2) return walkers;
  const occupied = walkers.filter((w) => w.atStop).map((w) => w.point);
  const placed = new Map<string, T>();
  const moving = walkers.filter((w) => !w.atStop).sort((a, b) => a.id.localeCompare(b.id));
  for (const walker of moving) {
    const { point, walking } = walker;
    const horizontal = walking === 'left' || walking === 'right';
    const right = walking === 'left' || walking === 'down' ? -1 : 1;
    const overlap = (other: Outside['point']) =>
      Math.hypot(other.x - point.x, other.y - point.y) < 0.72;
    if (!walkers.some((other) => other !== walker && overlap(other.point))) {
      occupied.push(point);
      continue;
    }
    const options = [0.36, -0.36, 0, 0.48, -0.48].map((dx) => ({
      x: point.x + (horizontal ? 0 : dx * right),
      y: point.y + (horizontal ? dx * right : 0),
    }));
    const clearance = (p: Outside['point']) =>
      Math.min(0.72, ...occupied.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
    const best = options.reduce((a, b) => (clearance(a) >= clearance(b) - 1e-6 ? a : b));
    placed.set(walker.id, { ...walker, point: best });
    occupied.push(best);
  }
  return walkers.map((w) => placed.get(w.id) ?? w);
}
