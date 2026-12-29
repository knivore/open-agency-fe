import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import {
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
  objectCollisionGridRect,
  isObservatorySeat,
  observatorySeatContact,
} from '../rendering/agentBehaviorTargets';
import { assemblyPlacementIssue } from './officeAssemblies';
import { placementParts, type ObservatoryPlacementRequest } from './placementPreview';
import type { ObservatoryMap, ObservatoryObject } from './layoutTypes';
import type { ObservatoryGridPoint as Point } from './grid';
import { pointInRoom } from './roomShape';
import { stairTiles } from './stairs';
import { doorLane, doorLaneIssue } from './doorClearance';
import { doorSide } from './roomWalls';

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
          if (lanes.has(n) || reserved.has(n))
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
  return (objects: ObservatoryObject[], point: Point) => {
    const doorway = doors.some(({ lane }) => doorLaneIssue(lane, objects, assets, tile));
    const issue = doorway
      ? 'Keep the doorway and landing clear.'
      : assemblyPlacementIssue(map, objects);
    const result = issue
      ? { issue, blocked: [point], protectedTile: Boolean(doorway) }
      : (check ??= aisles(map, assets, tile))(objects);
    return { path: [] as Point[], protectedTile: false, ...result };
  };
}

export function placementGuide(
  map: ObservatoryMap,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number,
  check = placementCheck(map, assets, tile)
) {
  return (request: ObservatoryPlacementRequest, origin: Point) => {
    const room = map.rooms.find((r) => pointInRoom(origin, r));
    const probe = (point: Point) => {
      const objects = placementParts(request, point, map, assets, tile).map((o) => ({
        ...o,
        roomId: room?.id,
      }));
      if (!objects.length) return null;
      const result = check(objects, point);
      const aligned = point !== origin;
      return {
        ...result,
        point,
        objects,
        valid: !result.issue,
        aligned,
        hint:
          result.issue ??
          (aligned ? 'Aligned to ' : 'Clear at ') + '(' + point.x + ', ' + point.y + ')',
      };
    };
    const exact = probe(origin);
    // A deliberate drop on a protected doorway or stair must stay blocked
    // until the user chooses another tile, even when a neighbour is empty.
    if (!exact || exact.valid || !room || exact.protectedTile) return exact;
    // Never skip over a wall or switch rooms. Diagonals would move both axes
    // unexpectedly, so try only the four immediately adjacent anchors.
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const point = { x: origin.x + dx, y: origin.y + dy };
      if (!pointInRoom(point, room) || !isObservatoryGridWalkable(map, point, assets)) continue;
      const next = probe(point);
      if (next?.valid) return next;
    }
    return exact;
  };
}
