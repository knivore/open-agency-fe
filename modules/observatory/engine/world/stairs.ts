import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import {
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
} from '../rendering/agentBehaviorTargets';
import type { ObservatoryGridPoint as Point } from './grid';
import type { ObservatoryMap, ObservatoryRoom } from './layoutTypes';

export type StairFlight = Point & {
  width: number;
  entry: Point;
  exit: Point;
  step: -1 | 1;
  destination: string;
  level: number;
};

export function flightAt(flights: StairFlight[], at: Point, padding = 0) {
  // Also cover the raised rail and sign. On a fitted phone floor the landing is
  // only a few pixels high, so allow a little extra room above and below it.
  return flights.find(
    (f) =>
      at.x >= f.x &&
      at.x < f.x + f.width &&
      at.y >= f.y - 0.65 - padding &&
      at.y < f.y + 1 + padding
  );
}

export const passage = (r: ObservatoryRoom) =>
  /corridor|connector|hallway|passage|landing|:hall-/.test((r.id + ' ' + r.name).toLowerCase());

const key = (p: Point) => p.x + ',' + p.y;
const neighbours = ({ x, y }: Point) => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];

// Check the neighbours of the proposed footprint against the remaining aisles.
// In particular, never consume the sole connection to an adjoining room.
function keepsAisles(open: Set<string>, footprint: Point[]) {
  const free = new Set(open);
  for (const p of footprint) free.delete(key(p));
  const border = footprint.flatMap(neighbours).filter((p) => free.has(key(p)));
  if (!border.length) return false;
  const queue = [border[0]];
  free.delete(key(border[0]));
  for (const p of queue) {
    for (const next of neighbours(p)) if (free.delete(key(next))) queue.push(next);
  }
  return border.every((p) => !free.has(key(p)));
}

// Some floor plans link rooms directly. Extend an unobstructed outside wall
// with a short corridor, without moving furniture or editing the saved rooms.
function addLanding(map: ObservatoryMap, assets: Map<string, ObservatoryAssetDefinition>) {
  if (map.rooms.some(passage) || !map.rooms.length) return;
  const bottom = Math.max(...map.rooms.map((r) => r.bounds.y + r.bounds.height));
  const walls = map.rooms
    .filter((r) => r.bounds.y + r.bounds.height === bottom && r.bounds.width >= 8)
    .sort((a, b) => b.bounds.width - a.bounds.width);
  for (const room of walls) {
    const { x, width } = room.bounds;
    const middle = x + Math.floor(width / 2);
    const doors = Array.from({ length: width - 2 }, (_, j) => x + 1 + j).sort(
      (a, b) => Math.abs(a - middle) - Math.abs(b - middle)
    );
    const door = doors.find(
      (col) =>
        isObservatoryGridWalkable(map, { x: col, y: bottom - 2 }, assets) &&
        !map.objects.some(
          (o) =>
            o.position.y + (o.size?.height ?? 1) > bottom - 2 &&
            o.position.x <= col &&
            col < o.position.x + (o.size?.width ?? 1)
        ) &&
        !map.agents.some((a) => a.position.x === col && a.position.y === bottom - 2)
    );
    if (door === undefined) continue;
    const bounds = { x, y: bottom, width, height: 3 };
    const opening = { x: door, y: bottom - 1 };
    map.rooms = [
      ...map.rooms.map((r) =>
        r === room ? { ...r, wallOpenings: [...(r.wallOpenings ?? []), opening] } : r
      ),
      {
        id: 'room:' + map.id + ':landing',
        kind: 'commons',
        name: 'Stair hall',
        bounds,
        floorAssetId: map.defaultFloorAssetId,
        wallOpenings: Array.from({ length: width }, (_, j) => ({ x: x + j, y: bottom })),
      },
    ];
    map.size = { ...map.size, height: Math.max(map.size.height, bottom + 3) };
    return;
  }
}

function landing(
  map: ObservatoryMap,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  addLanding(map, assets);
  const rooms = map.rooms.filter(passage).sort((a, b) => b.bounds.width - a.bounds.width);
  if (!rooms.length) return;
  const open = new Set<string>();
  for (let y = 0; y < map.size.height; y++)
    for (let x = 0; x < map.size.width; x++) {
      if (isObservatoryGridWalkable(map, { x, y }, assets)) open.add(key({ x, y }));
    }
  const clear = new Set(open);
  for (const a of map.agents) clear.delete(key(a.position));
  for (const o of map.objects) {
    if (isObservatorySeat(o)) open.delete(key(observatorySeatContact(o, assets, tile).point));
    for (let x = 0; x < (o.size?.width ?? 1); x++)
      for (let y = 0; y < (o.size?.height ?? 1); y++)
        clear.delete(key({ x: o.position.x + x, y: o.position.y + y }));
  }
  return (step: -1 | 1, other: ObservatoryMap, level: number): StairFlight | undefined => {
    for (const room of rooms) {
      const b = room.bounds;
      for (const width of [3, 2]) {
        // Keep the middle lane clear. Prefer a pair of flights on opposite sides
        // of the centreline, with a shared open landing in front of them.
        const candidates: Point[] = [];
        for (let y = b.y; y < b.y + b.height - 1; y++)
          for (let x = b.x; x <= b.x + b.width - width; x++) candidates.push({ x, y });
        const ideal = b.x + (b.width - width) / 2 + (b.width >= 8 ? step * 2.5 : 0);
        const cost = (p: Point) => Math.abs(p.x - ideal) + (p.y - b.y) * 4;
        for (const { x, y } of candidates.sort((a, b) => cost(a) - cost(b))) {
          // Keep the room name at the west end legible.
          if (y === b.y && x < b.x + 2 && b.width >= 9) continue;
          const footprint = Array.from({ length: width }, (_, i) => ({ x: x + i, y }));
          if (
            !footprint.every(
              (p) => clear.has(key(p)) && open.has(key(p)) && open.has(key({ x: p.x, y: y + 1 }))
            )
          )
            continue;
          // A fully open edge (like the common workspace) is a shared aisle.
          // Keep individual doorways free even when a detour exists.
          if (
            footprint.some((p) =>
              map.rooms.some(
                (r) =>
                  r !== room &&
                  r.bounds.y + r.bounds.height === y &&
                  isObservatoryRoomTransitionPoint(r, { x: p.x, y: p.y - 1 }) &&
                  (r.wallOpenings?.filter((q) => q.y === p.y - 1).length ?? 0) < width + 2
              )
            )
          )
            continue;
          if (!keepsAisles(open, footprint)) continue;
          for (const p of footprint) {
            open.delete(key(p));
            clear.delete(key({ x: p.x, y: y + 1 }));
          }
          return {
            x,
            y,
            width,
            entry: { x: x + Math.floor((width - 1) / 2), y },
            // Both columns have a clear approach. Reserve the far lane for
            // arrivals so opposite trips can cross in the same clock tick.
            exit: { x: width === 3 ? x : x + 1, y },
            step,
            destination: other.id,
            level,
          };
        }
      }
    }
  };
}

// Generate reciprocal links in published order, never from a display name.
// Only live copies created by placeRoster are modified.
export function connectFloors(
  maps: ObservatoryMap[],
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  if (maps.length < 2) return;
  const place = maps.map((map) => landing(map, assets, tile));
  const sprites = [...new Set(maps.flatMap((m) => m.agents.map((a) => a.assetId)))];
  for (let i = 1; i < maps.length; i++) {
    if (!place[i - 1] || !place[i]) continue;
    const lower = maps[i - 1],
      upper = maps[i];
    const up = place[i - 1]?.(1, upper, i + 1);
    const down = up && place[i]?.(-1, lower, i);
    if (!up || !down) continue;
    (lower.stairs ??= []).push(up);
    (upper.stairs ??= []).push(down);
    lower.visitorAssetIds = upper.visitorAssetIds = sprites;
  }
}
