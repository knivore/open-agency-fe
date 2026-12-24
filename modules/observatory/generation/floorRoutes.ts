import {
  isObservatorySeat,
  observatorySeatContact,
  resolveObservatoryGridPath,
} from '../engine/rendering/agentBehaviorTargets';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { passage } from '../engine/world/stairs';
import type { AssetIndex } from '../engine/world/setupCapture';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import { approaches, key } from './furnishingRoutes';

// A path to one shared hub proves every room can reach every other room.
// Use the live pathfinder with seats reserved, including in pass-through suites.
export function floorRoutes(map: ObservatoryMap, assets: AssetIndex, tile: number) {
  const rooms = map.rooms.map((room) => ({ room, ...approaches(map, room, assets, tile) }));
  const routes: Point[][] = [];
  const through = new Set<string>();
  const entrances: Point[] = [];
  const thresholds = new Map<string, Point>();
  const fail = (message: string) => ({
    message: map.name + ' · ' + message,
    hub: undefined,
    routes,
    through,
    entrances,
    thresholds,
  });
  const flights = map.stairs ?? [];
  const foot = (p: Point) => ({ x: p.x, y: p.y + 1 });
  const hub = flights.length
    ? foot(flights[0].entry)
    : (rooms.find((r) => passage(r.room) && r.start)?.start ?? rooms.find((r) => r.start)?.start);
  if (!hub) return fail('Open a doorway and clear a connected walking lane first.');
  const walk = (from: Point, to: Point) => {
    const path = resolveObservatoryGridPath(map, from, to, assets, [], tile);
    return path.length || key(from) === key(to) ? [from, ...path] : undefined;
  };
  const reserve = (path: Point[]) => {
    if (path.length > 1) routes.push(path);
    for (const p of path) through.add(key(p));
  };
  for (const s of flights) {
    // A traveller enters and leaves on different columns. Neither direction
    // may depend on stepping through the other flight on a middle floor.
    const out = walk(hub, s.entry);
    const back = walk(s.exit, hub);
    if (!out || !back) return fail('Clear both approaches to the stairs to level ' + s.level + '.');
    reserve(out);
    reserve(back);
  }
  for (const { room, start, entrances: doors, lanes } of rooms) {
    if (!start) return fail('Clear an entrance to ' + room.name + ' and its adjoining room.');
    const paths: Point[][] = [];
    for (const door of doors.length ? doors : [start]) {
      const path = walk(hub, door);
      if (!path) return fail('Reconnect ' + room.name + ' to the main walking path.');
      paths.push(path);
    }
    if (!passage(room)) {
      // Prefer a threshold connected directly to a corridor when distances tie.
      const toHall = new Set(
        lanes.filter((l) => l.neighbor && passage(l.neighbor)).map((l) => key(l.point))
      );
      const score = (path: Point[]) => path.length - Number(toHall.has(key(path[path.length - 1])));
      const shortest = paths.sort((a, b) => score(a) - score(b))[0];
      if (doors.length) entrances.push(shortest[shortest.length - 1]);
      thresholds.set(room.id, shortest[shortest.length - 1]);
      reserve(shortest);
    }
  }
  for (const a of map.agents) {
    if (!walk(hub, a.position)) return fail('Clear a path to ' + a.name + '’s home tile.');
  }
  for (const o of map.objects) {
    if (!isObservatorySeat(o)) continue;
    if (!walk(hub, observatorySeatContact(o, assets, tile).point)) {
      const name = map.rooms.find((r) => r.id === o.roomId)?.name;
      return fail('Clear the aisle to a seat' + (name ? ' in ' + name : '') + '.');
    }
  }
  return { message: '', hub, routes, through, entrances, thresholds };
}
