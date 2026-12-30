import { departments, type Department } from './departments';
import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { ObservatoryLayoutDocument, ObservatoryMap } from '../engine/world/layoutTypes';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import { pointInRoom } from '../engine/world/roomShape';
import { mainAisle, navigationMaps, passage, stairTiles } from '../engine/world/stairs';
import {
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
  resolveObservatoryObjectInteraction,
} from '../engine/rendering/agentBehaviorTargets';

type Assets = Map<string, ObservatoryAssetDefinition>;
export type Station = {
  floor: string;
  room: string;
  desk: string;
  label: string;
  level: string;
  number: number;
  team: boolean;
  department?: Department;
  position: Point;
};
export const executiveDeskId = 'object:level-1-executive-primary-desk';
export const stationKey = (s: Pick<Station, 'floor' | 'desk'>) => JSON.stringify([s.floor, s.desk]);
const key = (p: Point) => p.x + ',' + p.y;

function floorStations(map: ObservatoryMap, assets: Assets, tile: number): Station[] {
  const seats = map.objects.filter(isObservatorySeat);
  const linked = new Map(
    seats.flatMap((s) =>
      s.runtime?.role === 'workstation-seat' && s.runtime.targetObjectId
        ? [[s.runtime.targetObjectId, s] as const]
        : []
    )
  );
  const desks = map.objects.filter((o) => o.runtime?.role === 'workstation' && linked.has(o.id));
  if (!desks.length) return [];
  const reserved = stairTiles(map, true);
  const taken = new Set(
    [...stairTiles(map), ...seats.map((s) => observatorySeatContact(s, assets, tile).point)].map(
      key
    )
  );
  const open = new Set<string>();
  for (let y = 0; y < map.size.height; y++)
    for (let x = 0; x < map.size.width; x++) {
      if (!taken.has(key({ x, y })) && isObservatoryGridWalkable(map, { x, y }, assets))
        open.add(key({ x, y }));
    }
  const aisle = mainAisle(open);
  const result: Station[] = [];
  for (const desk of desks.sort(
    (a, b) => a.position.y - b.position.y || a.position.x - b.position.x
  )) {
    const room = map.rooms.find((r) => r.id === desk.roomId);
    if (!room || passage(room)) continue;
    // Some desks have an additional guest chair. Always use the staff side.
    const chair = linked.get(desk.id);
    const contact = resolveObservatoryObjectInteraction(map, chair ?? desk, {
      assetsById: assets,
      tileSize: tile,
      occupiedPoints: reserved,
      seed: desk.id,
    });
    if (!contact || contact.objectId !== desk.id || contact.seatId !== chair?.id) continue;
    const { point: position } = contact;
    if (
      !pointInRoom(position, room) ||
      map.rooms.some((r) => isObservatoryRoomTransitionPoint(r, position))
    )
      continue;
    const { x, y } = position;
    if (
      ![
        key({ x: x + 1, y }),
        key({ x: x - 1, y }),
        key({ x, y: y + 1 }),
        key({ x, y: y - 1 }),
      ].some((k) => aisle.has(k))
    )
      continue;
    reserved.push(position);
    const department =
      room.runtime?.role === 'team-workspace'
        ? departments.find((d) => d === room.runtime?.department)
        : undefined;
    result.push({
      ...(department && { department }),
      floor: map.id,
      room: room.id,
      desk: desk.id,
      label: room.name,
      level: map.name.split(' - ')[0],
      number: result.filter((s) => s.room === room.id).length + 1,
      team: room.runtime?.role === 'team-workspace',
      position,
    });
  }
  return result;
}

export function workstations(layout: ObservatoryLayoutDocument, assets: Assets) {
  const tile = layout.world.grid.tileSize;
  return navigationMaps(layout.world.maps, assets, tile).flatMap((m) =>
    floorStations(m, assets, tile)
  );
}
