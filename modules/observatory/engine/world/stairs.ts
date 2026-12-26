import { pointInRoom } from './roomShape';
import { doorLane } from './doorClearance';
import { getRoomPerimeterSides } from './roomWalls';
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
  outdoor?: boolean;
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
  if (!map.rooms.length || map.rooms.some((r) => r.id === 'room:' + map.id + ':landing'))
    return false;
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
        pointInRoom({ x: col, y: bottom - 1 }, room) &&
        isObservatoryGridWalkable(map, { x: col, y: bottom - 2 }, assets) &&
        !isObservatoryRoomTransitionPoint(room, { x: col, y: bottom - 1 }) &&
        !map.objects.some(
          (o) =>
            o.position.y + (o.size?.height ?? 1) > bottom - 2 &&
            o.position.x <= col &&
            col < o.position.x + (o.size?.width ?? 1)
        ) &&
        !map.agents.some((a) => a.position.x === col && a.position.y === bottom - 2)
    );
    if (door === undefined) continue;
    const bounds = { x, y: bottom, width, height: 4 };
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
    map.size = { ...map.size, height: Math.max(map.size.height, bottom + 4) };
    return true;
  }
  return false;
}

// Desks and stairs must connect to the same component even when every chair is occupied.
export function mainAisle(open: ReadonlySet<string>) {
  const remaining = new Set(open);
  let main = new Set<string>();
  for (const id of remaining) {
    const [x, y] = id.split(',').map(Number);
    const queue = [{ x, y }];
    remaining.delete(id);
    for (const p of queue)
      for (const next of neighbours(p)) {
        if (remaining.delete(key(next))) queue.push(next);
      }
    if (queue.length > main.size) main = new Set(queue.map(key));
  }
  return main;
}

function landing(
  map: ObservatoryMap,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number,
  narrow: boolean
) {
  // At a bend, the central stair hall serves both branches. Wider passages
  // remain fallbacks if an edit blocks the way into the hall.
  const rooms = map.rooms
    .filter(passage)
    .sort(
      (a, b) =>
        Number(b.runtime?.role === 'stair-lobby') - Number(a.runtime?.role === 'stair-lobby') ||
        b.bounds.width - a.bounds.width
    );
  if (!rooms.length) return;
  const open = new Set<string>();
  for (let y = 0; y < map.size.height; y++)
    for (let x = 0; x < map.size.width; x++) {
      if (isObservatoryGridWalkable(map, { x, y }, assets)) open.add(key({ x, y }));
    }
  const clear = new Set(open);
  // A step may face a fully open communal edge. Keep individual doors
  // clear on all four sides, including a side opening in a vertical hall.
  const protectedTiles = new Set<string>();
  for (const a of map.agents) {
    clear.delete(key(a.position));
    protectedTiles.add(key(a.position));
  }
  for (const room of map.rooms.filter((r) => !passage(r))) {
    const openings = [
      ...(room.wallOpenings ?? []),
      ...(room.wallDoors ?? []),
      ...(room.wallTileOpenings ?? []).map((edge) => edge.point),
      ...(room.wallEdgeOpenings ?? []).map((edge) => edge.point),
    ];
    for (const point of openings)
      for (const side of getRoomPerimeterSides(room, point)) {
        const horizontal = side === 'north' || side === 'south';
        const along = (delta: number) => ({
          x: point.x + (horizontal ? delta : 0),
          y: point.y + (horizontal ? 0 : delta),
        });
        // Only a continuous open edge may share some of its width with a flight.
        const isOpening = (i: number) => openings.some((p) => key(p) === key(along(i)));
        let span = 1;
        for (const step of [-1, 1]) for (let i = step; span < 5 && isOpening(i); i += step) span++;
        if (span >= 5 && !room.wallDoors?.some((p) => key(p) === key(point))) continue;
        for (const p of doorLane(map, room.id, point, side).passage) clear.delete(key(p));
      }
  }
  for (const o of map.objects) {
    if (isObservatorySeat(o)) open.delete(key(observatorySeatContact(o, assets, tile).point));
    for (let x = 0; x < (o.size?.width ?? 1); x++)
      for (let y = 0; y < (o.size?.height ?? 1); y++)
        clear.delete(key({ x: o.position.x + x, y: o.position.y + y }));
  }
  // A disconnected strip of hallway may have enough empty tiles for
  // steps but no route from the rooms. Only use the main walking area.
  const main = mainAisle(open);
  return (step: -1 | 1, other: ObservatoryMap, level: number): StairFlight | undefined => {
    for (const room of rooms) {
      const b = room.bounds;
      for (const width of narrow ? [2] : [3, 2]) {
        // Keep the middle lane clear. Prefer a pair of flights on opposite sides
        // of the centreline, with a shared open landing in front of them.
        const candidates: Point[] = [];
        for (let y = b.y; y < b.y + b.height - 1; y++)
          for (let x = b.x; x <= b.x + b.width - width; x++) candidates.push({ x, y });
        const ideal = b.x + (b.width - width) / 2 + (b.width >= 8 ? step * 2.5 : 0);
        // A tall lobby serves doors along its length. Centre the pair of
        // landings instead of forcing every visitor to walk to its far end.
        const lobby = room.runtime?.role === 'stair-lobby';
        const row = lobby ? b.y + Math.floor(b.height / 2) + (b.height > 10 ? step * 2 : 0) : b.y;
        const cost = (p: Point) => Math.abs(p.x - ideal) + Math.abs(p.y - row) * 4;
        for (const { x, y } of candidates.sort((a, b) => cost(a) - cost(b))) {
          // Keep the room name at the west end legible.
          if (y === b.y && x < b.x + 2 && b.width >= 9) continue;
          const footprint = Array.from({ length: width }, (_, i) => ({ x: x + i, y }));
          if (
            !footprint.every(
              (p) =>
                main.has(key(p)) &&
                clear.has(key(p)) &&
                open.has(key(p)) &&
                open.has(key({ x: p.x, y: y + 1 })) &&
                !protectedTiles.has(key({ x: p.x, y: y + 1 }))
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

// Build on disposable copies. The flight directions and level numbers depend
// on the current map order, so imported links must never be trusted or saved.
export function navigationMaps(
  source: ObservatoryMap[],
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  const maps = source.map((floor) => {
    const map = { ...floor };
    delete map.stairs;
    delete map.visitorAssetIds;
    return map;
  });
  connectFloors(maps, assets, tile);
  return maps;
}

export function stairIssues(maps: ObservatoryMap[], index: number) {
  const map = maps[index];
  const issues: string[] = [];
  for (const step of [-1, 1]) {
    const next = maps[index + step];
    if (!next) continue;
    if (
      !map.stairs?.some((s) => s.destination === next.id && s.step === step) ||
      !next.stairs?.some((s) => s.destination === map.id && s.step === -step)
    ) {
      issues.push(
        'No safe stairs between ' +
          map.name +
          ' and ' +
          next.name +
          '. Clear a corridor with room for steps and a walking lane in front.'
      );
    }
  }
  return issues;
}

export function stairTiles(map: ObservatoryMap, includeApproach = false) {
  return (map.stairs ?? []).flatMap((s) =>
    Array.from({ length: s.width }, (_, i) => ({ x: s.x + i, y: s.y })).flatMap((p) =>
      includeApproach ? [p, { ...p, y: p.y + 1 }] : [p]
    )
  );
}

// Plan both directions together. A wide flight can otherwise consume the only
// viable spot for a second flight on an intermediate level.
function flights(
  maps: ObservatoryMap[],
  index: number,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  const map = maps[index];
  const steps = ([-1, 1] as const).filter((step) => maps[index + step]);
  const attempts = steps.length === 2 ? [steps, steps.slice().reverse()] : [steps];
  let best: StairFlight[] = [];
  for (const order of attempts) {
    for (const narrow of [false, true]) {
      const place = landing(map, assets, tile, narrow);
      if (!place) return best;
      const result = order.flatMap(
        (step) => place(step, maps[index + step], index + step + 1) ?? []
      );
      if (result.length === steps.length) return result;
      if (best.length < result.length) best = result;
    }
  }
  return best;
}

export function connectFloors(
  maps: ObservatoryMap[],
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  if (maps.length < 2) return;
  const candidates = maps.map((map, index) => {
    const original = flights(maps, index, assets, tile);
    const required = Number(index > 0) + Number(index + 1 < maps.length);
    if (original.length === required) return original;
    // Directly linked suites and narrow halls may need an outside landing.
    // Keep the saved walls untouched and only extend a usable edge.
    const extended = { ...map };
    if (!addLanding(extended, assets)) return original;
    const trial = maps.slice();
    trial[index] = extended;
    const alternate = flights(trial, index, assets, tile);
    if (alternate.length <= original.length) return original;
    map.rooms = extended.rooms;
    map.size = extended.size;
    return alternate;
  });
  for (let i = 1; i < maps.length; i++) {
    const up = candidates[i - 1].find((f) => f.step === 1);
    const down = candidates[i].find((f) => f.step === -1);
    if (!up || !down) continue;
    // Gateways use the same checked entry and exit lanes as stairs.
    // A campus split must never displace a chair or change a doorway.
    if ((maps[i - 1].building ?? 'Main') !== (maps[i].building ?? 'Main'))
      up.outdoor = down.outdoor = true;
    (maps[i - 1].stairs ??= []).push(up);
    (maps[i].stairs ??= []).push(down);
  }
}
