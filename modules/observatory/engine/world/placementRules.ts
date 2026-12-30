import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import {
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
  objectCollisionGridRect,
  isObservatorySeat,
  observatorySeatContact,
} from '../rendering/agentBehaviorTargets';
import type { ObservatoryMap, ObservatoryObject } from './layoutTypes';
import type { ObservatoryGridPoint as Point } from './grid';
import { rectInRoom } from './roomShape';
import { stairTiles } from './stairs';
import { doorLane, doorLaneIssue } from './doorClearance';
import { doorSide } from './roomWalls';

import { isCollisionSafeRect } from '../../generation/proceduralLayoutRules';
import { getOfficeAssets } from '../assets/moduleFullAssetRegistry';
function collisionIssue(
  map: ObservatoryMap,
  objects: ObservatoryObject[],
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
): string | null {
  const occupied = [...map.objects];
  for (const object of objects) {
    const size = object.size ?? { width: 1, height: 1 };
    const { x, y } = object.position;
    if (x < 0 || y < 0 || x + size.width > map.size.width || y + size.height > map.size.height)
      return 'The whole setup must fit inside this floor.';
    const room = map.rooms.find((candidate) => candidate.id === object.roomId);
    if (room && !rectInRoom({ x, y, ...size }, room))
      return `The whole setup must fit inside ${room.name}.`;
    if (object.blocksMovement !== false) {
      // Batch duplication probes many offsets. Reject an occupied tile directly
      // instead of searching the entire floor for a replacement for every part.
      if (!isCollisionSafeRect({ x, y, ...size }, { ...map, objects: occupied }))
        return 'Furniture overlaps a wall, doorway, or another blocking object.';
    }
    occupied.push(object);
  }
  // A chair remains passable, so the blocking-rectangle check alone can miss
  // a new desk covering someone else's chair or a new seat inside a wall.
  const seats = occupied.filter(isObservatorySeat);
  if (
    seats.length &&
    map.rooms.length &&
    objects.some((o) => o.blocksMovement || isObservatorySeat(o))
  ) {
    const inserted = new Set(objects);

    const proposed = { ...map, objects: occupied };
    const contacts = new Set<string>();
    for (const seat of seats) {
      const point = observatorySeatContact(seat, assets, tile).point;
      const key = `${point.x},${point.y}`;
      if (inserted.has(seat) && contacts.has(key)) return 'Two chairs cannot share a seat tile.';
      contacts.add(key);
      if (
        (inserted.has(seat) || isObservatoryGridWalkable(map, point, assets)) &&
        !isObservatoryGridWalkable(proposed, point, assets)
      )
        return 'Leave the chair tile clear of walls and furniture.';
    }
  }
  return null;
}

// Reuse the floor graph across pointer moves. Check only the components touched
// by the proposal so existing disconnected spaces never prevent unrelated edits.
function aisles(
  map: ObservatoryMap,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  const { width, height } = map.size;
  const key = (p: Point) => p.y * width + p.x;
  const steps = (n: number) => [
    n - width,
    n + width,
    ...(n % width ? [n - 1] : []),
    ...((n + 1) % width ? [n + 1] : []),
  ];
  const clear = new Set<number>();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (isObservatoryGridWalkable(map, { x, y }, assets)) clear.add(key({ x, y }));
  const lanes = new Set(stairTiles(map, true).map(key));
  for (const flight of map.stairs ?? []) {
    lanes.add(key(flight.entry));
    lanes.add(key(flight.exit));
  }
  // Earlier layouts can use passable wall cells without a door sprite.
  const entrances = new Set<number>();
  for (const n of clear) {
    const point = { x: n % width, y: Math.floor(n / width) };
    if (map.rooms.some((room) => isObservatoryRoomTransitionPoint(room, point))) entrances.add(n);
  }
  const reserved = new Set(map.agents.map((a) => key(a.position)));
  const component = new Map<number, number>();
  for (const n of clear) {
    if (component.has(n)) continue;
    const group = new Set([n]);
    for (const p of group) {
      component.set(p, n);
      for (const neighbour of steps(p)) if (clear.has(neighbour)) group.add(neighbour);
    }
  }
  return (objects: ObservatoryObject[]) => {
    const blocked: Point[] = [];
    const taken = new Set<number>();
    for (const o of objects) {
      if (o.blocksMovement === false && !isObservatorySeat(o)) continue;
      const r = isObservatorySeat(o)
        ? { ...observatorySeatContact(o, assets, tile).point, width: 1, height: 1 }
        : objectCollisionGridRect(o, assets);
      for (let y = r.y; y < r.y + r.height; y++)
        for (let x = r.x; x < r.x + r.width; x++) {
          const n = key({ x, y });
          if (entrances.has(n))
            return {
              blocked: [{ x, y }],
              protectedTile: true,
              issue: 'Keep the doorway and landing clear.',
            };
          // Restoring an occupied chair is valid. A blocking object may never cover the agent.
          if (lanes.has(n) || (o.blocksMovement !== false && reserved.has(n)))
            return {
              blocked: [{ x, y }],
              protectedTile: true,
              issue: 'Keep the stair lane and agent positions clear.',
            };
          if (o.blocksMovement !== false && clear.has(n)) {
            blocked.push({ x, y });
            taken.add(n);
          }
        }
    }
    // Removing a footprint splits a component only when its adjacent remaining
    // tiles can no longer reach each other. Stop as soon as all exits are found.
    const borders = new Map<number, Set<number>>();
    for (const n of taken)
      for (const p of steps(n)) {
        const id = component.get(p);
        if (id === undefined || taken.has(p)) continue;
        if (!borders.has(id)) borders.set(id, new Set());
        borders.get(id)!.add(p);
      }
    // Trace one real bypass of the occupied cells for the builder overlay.
    // Stop at the last reachable neighbour, using the same BFS as validation.
    const path: Point[] = [];
    for (const exits of borders.values()) {
      if (exits.size < 2) continue;
      let last = exits.values().next().value!;
      const reached = new Map<number, number>([[last, last]]);
      for (const n of reached.keys()) {
        if (exits.delete(n)) last = n;
        if (!exits.size) break;
        for (const p of steps(n))
          if (clear.has(p) && !taken.has(p) && !reached.has(p)) reached.set(p, n);
      }
      if (exits.size) return { blocked, issue: 'This placement would cut off a walking aisle.' };
      for (;;) {
        path.push({ x: last % width, y: Math.floor(last / width) });
        const prev = reached.get(last)!;
        if (prev === last) break;
        last = prev;
      }
    }
    return { blocked: [], issue: null, path };
  };
}

// Prepare one check per floor snapshot. Reuse its walking graph across drag previews.
export function placementCheck(
  map: ObservatoryMap,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  let check: ReturnType<typeof aisles> | undefined;
  const doors = map.rooms.flatMap((room) =>
    (room.wallDoors ?? []).flatMap((point) => {
      const side = doorSide(room, point);
      if (!side) return [];
      const lane = doorLane(map, room.id, point, side);
      return lane.obstruction ? [] : [{ room, lane }];
    })
  );
  const doorIssue = (parts: ObservatoryObject[]) =>
    doors.some(({ lane }) => doorLaneIssue(lane, parts, assets, tile))
      ? 'Keep the doorway and landing clear.'
      : null;
  return (objects: ObservatoryObject[], point: Point) => {
    const doorway = doorIssue(objects);
    const issue = doorway ?? collisionIssue(map, objects, assets, tile);
    if (issue) return { issue, blocked: [point], path: [] as Point[], protectedTile: !!doorway };
    if (objects.every((o) => o.blocksMovement === false && !isObservatorySeat(o)))
      return { issue: null, blocked: [] as Point[], path: [] as Point[], protectedTile: false };
    return {
      path: [] as Point[],
      protectedTile: false,
      ...(check ??= aisles(map, assets, tile))(objects),
    };
  };
}

export function assemblyPlacementIssue(
  map: ObservatoryMap,
  objects: ObservatoryObject[],
  ignoredIds: string[] = [],
  tile = 48
): string | null {
  if (!objects.length) return null;
  const rest = ignoredIds.length
    ? { ...map, objects: map.objects.filter((o) => !ignoredIds.includes(o.id)) }
    : map;
  return placementCheck(rest, getOfficeAssets(), tile)(objects, objects[0].position).issue;
}
