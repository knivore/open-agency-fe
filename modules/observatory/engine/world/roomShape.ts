import {
  pointInGridRect,
  type ObservatoryGridPoint as Point,
  type ObservatoryGridRect as Rect,
} from './grid';
import type { ObservatoryRoom } from './layoutTypes';

type Shape = Pick<ObservatoryRoom, 'bounds' | 'recess'>;

// All shapes narrow at the south end. The top two rows always belong to
// the same wall, so the existing wall sheet still joins across the room.
export function pointInRoom(p: Point, { bounds: b, recess: r }: Shape) {
  if (!pointInGridRect(p, b)) return false;
  if (!r || p.y < b.y + b.height - r.depth) return true;
  return (
    (r.side === 'east' || p.x >= b.x + r.width) &&
    (r.side === 'west' || p.x < b.x + b.width - r.width)
  );
}

export function rectInRoom(box: Rect, room: Shape) {
  // Visible sprites use fractional pixels, while collision boxes use tiles.
  // Compare exclusive edges so a partial overhang cannot slip into a cutout.
  const { bounds: b, recess: r } = room;
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  if (
    box.x < b.x ||
    box.y < b.y ||
    right > b.x + b.width ||
    bottom > b.y + b.height
  )
    return false;
  if (!r || bottom <= b.y + b.height - r.depth) return true;
  return (
    (r.side === 'east' || box.x >= b.x + r.width) &&
    (r.side === 'west' || right <= b.x + b.width - r.width)
  );
}

export function roomOutline({
  bounds: { width: w, height: h },
  recess: r,
}: Shape) {
  const turn = h - (r?.depth ?? 0);
  const points = [
    [0, 0],
    [w, 0],
    [w, turn],
  ];
  if (r) {
    const left = r.side === 'east' ? 0 : r.width;
    const right = r.side === 'west' ? w : w - r.width;
    if (right < w) points.push([right, turn]);
    points.push([right, h], [left, h]);
    if (left) points.push([left, turn]);
  }
  points.push([0, turn]);
  return points;
}
