import {
  inspectObservatoryMap,
  type ObservatoryPlacementIssue,
} from '../engine/world/layoutInspection';
import { completeOfficeDeskFront } from '../engine/world/officeAssemblies';
import { observatoryObjectVisibleBounds as box } from '../engine/world/objectGeometry';
import { navigationMaps, stairIssues, stairTiles, passage } from '../engine/world/stairs';
import { pointInRoom } from '../engine/world/roomShape';
import {
  isObservatorySeat,
  observatorySeatContact,
  isObservatoryRoomTransitionPoint,
  resolveObservatoryObjectInteraction,
  resolveObservatoryGridPath,
  type ObservatoryObjectInteraction as Slot,
} from '../engine/rendering/agentBehaviorTargets';
import { furnitureOnFloor, furnitureContact } from '../engine/rendering/furnitureContacts';

import type {
  ObservatoryLayoutDocument as Layout,
  ObservatoryMap as Floor,
  ObservatoryObject as Piece,
} from '../engine/world/layoutTypes';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import type { AssetIndex } from '../engine/world/setupCapture';
import { approaches, key, neighbours } from '../generation/furnishingRoutes';

export type Issue = ObservatoryPlacementIssue & { code: string; stopId?: string };
export type Stop = {
  id: string;
  object: Piece;
  label: string;
  work: boolean;
  slot?: Slot;
  out: Point[];
  back: Point[];
};

export function contacts(
  map: Floor,
  assets: AssetIndex,
  tile: number,
  canStand: (p: Point) => boolean = () => true
) {
  const options = furnitureOnFloor(map, assets);

  const reserved = new Set(stairTiles(map, true).map(key));
  const chairs = new Set<string>();
  for (const chair of map.objects.filter(isObservatorySeat)) {
    if (chair.runtime?.targetObjectId) chairs.add(chair.runtime.targetObjectId);
    reserved.add(key(observatorySeatContact(chair, assets, tile).point));
  }
  const stops: Stop[] = [];
  for (const object of map.objects) {
    const seat = isObservatorySeat(object),
      work = object.runtime?.role === 'workstation';
    if (!seat && object.runtime?.targetObjectId) continue;
    const room = map.rooms.find((r) => r.id === object.roomId);
    const actions = seat || work ? [] : options(object);

    const choices = [...(work || seat ? [undefined] : []), ...actions];
    for (const option of choices) {
      const action = option?.action;
      const cushions =
        action?.anchor && action.extraAnchors && (object.size?.width ?? 1) >= 2
          ? [action.anchor, ...action.extraAnchors]
          : [undefined];
      for (const [index, cushion] of cushions.entries()) {
        const requests = option?.prop
          ? [
              object,
              ...map.objects.filter(
                (s) => s.runtime?.targetObjectId === object.id && isObservatorySeat(s)
              ),
            ]
          : [object];
        let slot: Slot | undefined;
        for (const candidate of requests) {
          const resolved = resolveObservatoryObjectInteraction(map, candidate, {
            assetsById: assets,
            tileSize: tile,

            acceptStandingPoint: (p, b) =>
              canStand(p) &&
              !reserved.has(key(p)) &&
              (!room || (pointInRoom(p, room) && !isObservatoryRoomTransitionPoint(room, p))) &&
              (!cushion || p.x === b.x + Math.floor(cushion.x * b.width)) &&
              (action?.contact !== 'front' || p.y === b.y + b.height),
          });
          // A neighbouring chair or a standing fallback would hide a broken seat.
          if (!resolved || (seat && resolved.seatId !== object.id)) continue;
          if (work && !option && chairs.has(object.id) && !resolved.seatId) continue;
          slot = option
            ? furnitureContact(resolved, object, option, assets, tile, cushion)
            : resolved;
          if (slot) break;
        }
        stops.push({
          id: [object.id, option?.prop?.id, action?.id, index].join('/'),
          object,
          label:
            (action?.label ?? (seat ? 'Sit' : 'Work')) +
            (cushions.length > 1 ? ' ' + (index + 1) : ''),
          work: work && !action,
          slot,
          out: [],
          back: [],
        });
      }
    }
  }
  return stops;
}

export function artIssues(map: Floor, assets: AssetIndex, tile: number) {
  const issues: Issue[] = [];
  for (const o of map.objects) {
    const warn = (code: string, message: string) =>
      issues.push({ code, objectId: o.id, roomId: o.roomId, severity: 'warning', message });
    if (!assets.has(o.assetId)) warn('asset', 'Missing artwork for ' + o.assetId);
    const target = o.runtime?.targetObjectId;
    if (!target) {
      if (
        (o.size?.width ?? 1) >= 2 &&
        completeOfficeDeskFront(o, assets, tile) &&
        !map.objects.some(
          (c) => c.runtime?.targetObjectId === o.id && c.runtime.role === 'surface-trim'
        )
      )
        warn('trim', 'Desk front is missing its matching section.');
      continue;
    }
    const parent = map.objects.find((p) => p.id === target && p.roomId === o.roomId);
    if (!parent) {
      warn('link', 'Attachment has no support in this room.');
      continue;
    }
    // Joined display panels are part of the supporting furniture itself.
    if (o.runtime?.role === 'surface-trim' || !/monitor|computer-screen/.test(o.assetId)) continue;
    const screen = box(o, assets.get(o.assetId), tile),
      desk = box(parent, assets.get(parent.assetId), tile);
    const x = screen.x + screen.width / 2,
      y = screen.y + screen.height;
    if (
      x < desk.x ||
      x > desk.x + desk.width ||
      y < desk.y - tile * 0.1 ||
      y > desk.y + desk.height
    )
      warn('support', 'Review the monitor base against the desk surface.');
  }
  return issues;
}

function inspectFloor(maps: Floor[], index: number, assets: AssetIndex, tile: number) {
  const map = maps[index],
    base = inspectObservatoryMap(map, assets, tile);
  const issues: Issue[] = [
    ...base.issues.map((v) => ({ ...v, code: 'placement' })),
    ...artIssues(map, assets, tile),
  ];
  const rooms = map.rooms.map((room) => ({ room, ...approaches(map, room, assets, tile) }));
  const first = map.stairs?.[0];
  const hub = first
    ? { x: first.entry.x, y: first.entry.y + 1 }
    : (rooms.find((r) => passage(r.room) && r.start) ?? rooms.find((r) => r.start))?.start;
  // Build one tree for all reversible aisles. Seats can terminate a path but
  // never connect two aisles. Flights have asymmetric exits and use live routing.
  const open = new Set(base.walkable.map(key));
  const reserved = new Set([
    ...stairTiles(map).map(key),
    ...map.objects
      .filter(isObservatorySeat)
      .map((s) => key(observatorySeatContact(s, assets, tile).point)),
  ]);
  const parent = new Map<string, Point | null>();
  const queue = hub && open.has(key(hub)) && !reserved.has(key(hub)) ? [hub] : [];
  if (queue.length) parent.set(key(queue[0]), null);
  for (const p of queue)
    for (const n of neighbours(p)) {
      const id = key(n);
      if (!open.has(id) || parent.has(id)) continue;
      parent.set(id, p);
      if (!reserved.has(id)) queue.push(n);
    }
  function walk(p?: Point) {
    const path: Point[] = [];
    if (p && parent.has(key(p)))
      for (let next: Point | null | undefined = p; next; next = parent.get(key(next)))
        path.push(next);
    return path.reverse();
  }
  const error = (
    code: string,
    message: string,
    roomId?: string,
    objectId?: string,
    stopId?: string
  ) => issues.push({ code, severity: 'error', message, roomId, objectId, stopId });
  if (!queue.length) error('hub', 'No clear arrival point on this level.');
  for (const { room, start, entrances } of rooms)
    if (!walk(start).length || entrances.some((e) => !walk(e).length))
      error('room', 'Reconnect the entrances of ' + room.name + '.', room.id);
  for (const agent of map.agents)
    if (!walk(agent.position).length)
      error(
        'home',
        'Clear the return path for ' + agent.name + '.',
        map.rooms.find((r) => pointInRoom(agent.position, r))?.id
      );
  const stops = contacts(map, assets, tile, (p) => parent.has(key(p)) && !reserved.has(key(p)));
  const traffic = new Map<string, number>();
  for (const stop of stops) {
    stop.out = walk(stop.slot?.point);
    stop.back = stop.out.slice().reverse();
    if (!stop.back.length)
      error(
        'contact',
        stop.label + ' has no clear round trip.',
        stop.object.roomId,
        stop.object.id,
        stop.id
      );
    for (const p of stop.out) traffic.set(key(p), (traffic.get(key(p)) ?? 0) + 1);
  }
  for (const message of stairIssues(maps, index)) error('stairs', message);
  const flights = (map.stairs ?? []).map((s) => {
    const out = hub ? resolveObservatoryGridPath(map, hub, s.entry, assets, [], tile) : [];
    const back = hub ? resolveObservatoryGridPath(map, s.exit, hub, assets, [], tile) : [];
    const ok = !!(
      hub &&
      out.length &&
      back.length &&
      maps.find((m) => m.id === s.destination)?.stairs?.some((t) => t.destination === map.id)
    );
    if (!ok) error('stairs', 'Clear both lanes to level ' + s.level + '.');
    return { ...s, ok, out: hub ? [hub, ...out] : [], back: [s.exit, ...back] };
  });
  return { map, hub, stops, flights, issues, traffic, disconnected: base.disconnected };
}
export function inspectBuilding(layout: Layout, assets: AssetIndex) {
  const tile = layout.world.grid.tileSize;
  const maps = navigationMaps(layout.world.maps, assets, tile);
  return { layout, tile, floors: maps.map((_, index) => inspectFloor(maps, index, assets, tile)) };
}
export type Report = ReturnType<typeof inspectBuilding>;
