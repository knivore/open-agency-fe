import { gridToWorldCenter } from '../world/grid';
import type { ObservatoryObjectInteraction as Slot } from './agentBehaviorTargets';

// Share physical clearance across reservation planning, visits and rendering.
// A sofa has a single seat ID, but distinct cushion contacts.
export function contactSpace(tile: number) {
  const foot = (s: Slot) => {
    if (s.cushionPx) return s.cushionPx;
    const center = gridToWorldCenter(s.point, { tileSize: tile });
    return { x: center.x + s.offsetPx.x, y: center.y + s.offsetPx.y };
  };
  function conflicts(a: Slot, b: Slot) {
    if ((a.point.x === b.point.x && a.point.y === b.point.y) || (a.propId && a.propId === b.propId))
      return true;
    if (a.seatId && a.seatId === b.seatId && !(a.cushionPx && b.cushionPx)) return true;
    const first = foot(a),
      second = foot(b);
    return Math.abs(first.x - second.x) < tile * 0.9 && Math.abs(first.y - second.y) < tile * 0.6;
  }

  return { foot, overlaps: conflicts };
}
