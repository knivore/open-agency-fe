import { pointInRoom } from './roomShape';
import type { ObservatoryGridPoint as Point } from './grid';
import type {
  ObservatoryRoom,
  ObservatoryRoomWallCellKind,
  ObservatoryRoomWallSide as Side,
} from './layoutTypes';

export function getRoomPerimeterSides(room: ObservatoryRoom, point: Point) {
  const sides: Side[] = [];
  if (!pointInRoom(point, room)) return sides;
  const { x, y } = point;
  if (y === room.bounds.y) sides.push('north');
  if (!pointInRoom({ x: x + 1, y }, room)) sides.push('east');
  if (!pointInRoom({ x, y: y + 1 }, room)) sides.push('south');
  if (!pointInRoom({ x: x - 1, y }, room)) sides.push('west');
  return sides;
}

const matches = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

// Imported door markers need the same open face in the renderer, editor
// and route checks. At a corner prefer the explicitly edited edge.
export function doorSide(room: ObservatoryRoom, point: Point) {
  const sides = getRoomPerimeterSides(room, point);
  return (
    sides.find((side) =>
      room.wallEdgeOpenings?.some((e) => e.side === side && matches(e.point, point))
    ) ?? sides[0]
  );
}

function hasDoor(room: ObservatoryRoom, point: Point, side?: Side) {
  return (
    room.wallDoors?.some((p) => matches(point, p)) && (!side || side === doorSide(room, point))
  );
}

export function isRoomWallSideOpen(room: ObservatoryRoom, point: Point, side: Side) {
  return Boolean(
    room.wallOpenings?.some((p) => matches(p, point)) ||
    room.wallEdgeOpenings?.some((e) => e.side === side && matches(e.point, point)) ||
    hasDoor(room, point, side)
  );
}

export function getRoomWallCellKind(
  room: ObservatoryRoom,
  point: Point & { wallSide?: Side }
): ObservatoryRoomWallCellKind {
  if (hasDoor(room, point, point.wallSide)) return 'door';
  const sides = point.wallSide ? [point.wallSide] : getRoomPerimeterSides(room, point);
  return sides.length && sides.every((s) => isRoomWallSideOpen(room, point, s))
    ? 'opening'
    : 'wall';
}
