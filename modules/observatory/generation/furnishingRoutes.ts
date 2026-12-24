import {
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
  resolveObservatoryObjectInteraction,
} from '../engine/rendering/agentBehaviorTargets';
import { furnitureOnFloor } from '../engine/rendering/furnitureContacts';
import { stairTiles } from '../engine/world/stairs';
import { doorLane } from '../engine/world/doorClearance';
import type { ObservatoryMap, ObservatoryRoom } from '../engine/world/layoutTypes';
import type { AssetIndex } from '../engine/world/setupCapture';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import { getRoomPerimeterSides, isRoomWallSideOpen } from '../engine/world/roomWalls';
import { pointInRoom } from '../engine/world/roomShape';

export const key = ({ x, y }: Point) => x + ',' + y;
export const neighbours = ({ x, y }: Point) => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];

export function approaches(
  map: ObservatoryMap,
  room: ObservatoryRoom,
  assets: AssetIndex,
  tile: number
) {
  const seats = new Set(
    map.objects
      .filter(isObservatorySeat)
      .map((o) => key(observatorySeatContact(o, assets, tile).point))
  );
  for (const p of stairTiles(map)) seats.add(key(p));
  const lanes: ReturnType<typeof doorLane>[] = [];
  const b = room.bounds;
  const space: Point[] = [];
  for (let y = b.y; y < b.y + b.height; y++)
    for (let x = b.x; x < b.x + b.width; x++) {
      const p = { x, y };
      if (!pointInRoom(p, room)) continue;
      if (isObservatoryGridWalkable(map, p, assets)) space.push(p);
      for (const side of getRoomPerimeterSides(room, p)) {
        if (isRoomWallSideOpen(room, p, side)) lanes.push(doorLane(map, room.id, p, side));
      }
    }
  const entrances = lanes
    .filter(
      (l) =>
        !l.obstruction &&
        l.passage.every((p) => !seats.has(key(p)) && isObservatoryGridWalkable(map, p, assets))
    )
    .map((l) => l.point);
  const middle = (p: Point) =>
    Math.abs(p.x - b.x - b.width / 2) + Math.abs(p.y - b.y - b.height / 2);
  // A single-room template can be designed before its first door is added.
  const start =
    entrances[0] ??
    (!lanes.length && map.rooms.length === 1
      ? space.filter((p) => !seats.has(key(p))).sort((a, b) => middle(a) - middle(b))[0]
      : undefined);
  return { lanes, entrances, start, space };
}

// Check two different constraints. The floor may not split, even with every
// seat occupied. Within the room, paths must reach each contact without
// taking a shortcut through a neighbouring room and back.
export function aisles(
  map: ObservatoryMap,
  room: ObservatoryRoom,
  assets: AssetIndex,
  tile: number,
  access: ReturnType<typeof approaches>,
  through?: ReadonlySet<string>
) {
  const taken = new Set(
    map.objects
      .filter(isObservatorySeat)
      .map((s) => key(observatorySeatContact(s, assets, tile).point))
  );
  // Flights can only be used to leave or arrive, never as an ordinary aisle.
  for (const p of stairTiles(map)) taken.add(key(p));
  const open = new Map<string, Point>();
  for (let y = 0; y < map.size.height; y++)
    for (let x = 0; x < map.size.width; x++) {
      const p = { x, y };
      if (!taken.has(key(p)) && isObservatoryGridWalkable(map, p, assets)) open.set(key(p), p);
    }
  const component = new Map<string, number>();
  let n = 0;
  for (const [id, p] of open) {
    if (component.has(id)) continue;
    const queue = [p];
    component.set(id, ++n);
    for (const step of queue)
      for (const next of neighbours(step)) {
        const k = key(next);
        if (open.has(k) && !component.has(k)) {
          queue.push(next);
          component.set(k, n);
        }
      }
  }
  const parent = new Map<string, Point | null>();
  const queue: Point[] = [];
  const { start, entrances } = access;
  if (start && open.has(key(start))) {
    queue.push(start);
    parent.set(key(start), null);
  }
  for (const step of queue)
    for (const p of neighbours(step)) {
      const id = key(p);
      if (!open.has(id) || parent.has(id) || !pointInRoom(p, room)) continue;
      queue.push(p);
      parent.set(id, step);
    }
  const paths = new Map<string, Point[]>();
  const inaccessible = new Set<string>();
  function record(id: string, end?: Point) {
    if (!end || !parent.has(key(end))) {
      inaccessible.add(id);
      return;
    }
    const route: Point[] = [];
    for (let p: Point | null = end; p; p = parent.get(key(p)) ?? null) route.push(p);
    paths.set(id, route.reverse());
  }
  for (const p of entrances) record('entrance:' + key(p), p);
  const options = furnitureOnFloor(map, assets);
  const landing = new Set(access.lanes.flatMap((l) => l.passage.map(key)));
  for (const o of map.objects) {
    if (o.roomId !== room.id) continue;
    if (isObservatorySeat(o)) {
      const seat = observatorySeatContact(o, assets, tile).point;
      // The actor can take the last step onto their own chair, never through another one.
      const next = queue.find((p) => Math.abs(p.x - seat.x) + Math.abs(p.y - seat.y) === 1);
      record(o.id, isObservatoryGridWalkable(map, seat, assets) ? next : undefined);
      paths.get(o.id)?.push(seat);
      continue;
    }
    if (o.runtime?.targetObjectId) continue;
    const contacts = options(o);
    if (!contacts.length && o.runtime?.role !== 'workstation') continue;
    // The simulation assigns multi-seat sofas one approach per cushion.
    for (const option of contacts.length ? contacts : [undefined]) {
      const action = option?.action;
      const cushions =
        action?.anchor && action.extraAnchors && (o.size?.width ?? 1) >= 2
          ? [action.anchor, ...action.extraAnchors]
          : [undefined];
      for (const [index, cushion] of cushions.entries()) {
        const target = resolveObservatoryObjectInteraction(map, o, {
          assetsById: assets,
          tileSize: tile,

          acceptStandingPoint: (p, bounds) =>
            parent.has(key(p)) &&
            (!cushion || p.x === bounds.x + Math.floor(cushion.x * bounds.width)) &&
            !map.agents.some((a) => key(a.position) === key(p)) &&
            !map.stairs?.some((s) => p.y === s.y && p.x >= s.x && p.x < s.x + s.width) &&
            !landing.has(key(p)) &&
            !isObservatoryRoomTransitionPoint(room, p) &&
            (option?.action.contact !== 'front' || p.y === bounds.y + bounds.height),
        });
        // All linked chairs are checked separately, including the ones the
        // interaction resolver did not pick first.
        if (target?.seatId) continue;
        record(o.id + '/' + (action?.id ?? 'work') + '/' + index, target?.point);
      }
    }
  }
  return { component, inaccessible, paths, through };
}

export function preserved(before: ReturnType<typeof aisles>, after: ReturnType<typeof aisles>) {
  const remap = new Map<number, number>();
  for (const [p, next] of after.component) {
    const original = before.component.get(p);
    if (original === undefined) continue;
    if (remap.has(original) && remap.get(original) !== next) return false;
    remap.set(original, next);
  }
  for (const [id, route] of before.paths) {
    const next = after.paths.get(id);
    if (!next || next.length > route.length + Math.max(3, Math.ceil(route.length / 2)))
      return false;
  }
  return [...after.inaccessible].every((id) => before.inaccessible.has(id));
}
