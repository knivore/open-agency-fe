import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import {
  isObservatorySeat,
  objectCollisionGridRect,
  resolveObservatoryObjectInteraction,
} from '../engine/rendering/agentBehaviorTargets';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import type {
  ObservatoryAgent,
  ObservatoryMap,
  ObservatoryObject,
} from '../engine/world/layoutTypes';
import { passage } from '../engine/world/stairs';
import { pointInRoom } from '../engine/world/roomShape';
import { pointInGridRect } from '../engine/world/grid';
import { bounds, inspectFurniture, setups, type Finding } from './furniture';
import { roomBands } from './matrix';

const assets = getOfficeAssets();
const facing = new Map(
  setups.flatMap((s) =>
    s.parts.flatMap((p) => (p.seatFacing ? [[p.assetId, p.seatFacing] as const] : []))
  )
);
const directions = ['up', 'right', 'down', 'left'];

function inspectSeats(map: ObservatoryMap, tile: number, issues: Finding[]) {
  const occupants: ObservatoryAgent[] = [];
  for (const seat of map.objects.filter(isObservatorySeat)) {
    const flag = (code: string, message: string) =>
      issues.push({ code, message, severity: 'error', roomId: seat.roomId, objectId: seat.id });
    const contact = resolveObservatoryObjectInteraction(map, seat, {
      assetsById: assets,
      tileSize: tile,
    });
    if (!contact || contact.seatId !== seat.id) {
      flag('seat', 'The selected seat has no direct interaction');
      continue;
    }
    const direction = facing.get(seat.assetId);
    if (
      direction &&
      directions[(directions.indexOf(direction) + (seat.render?.quarterTurns ?? 0)) % 4] !==
        contact.direction
    )
      flag('facing', 'Seat artwork must face ' + contact.direction);
    const desk = map.objects.find((p) => p.id === contact.objectId);
    if (desk && seat.runtime?.role === 'workstation-seat' && desk !== seat) {
      const chair = bounds(seat, tile),
        surface = bounds(desk, tile);
      if (Math.abs(chair.x + chair.width / 2 - surface.x - surface.width / 2) > tile / 12)
        flag('centering', 'Align the chair with the workstation centre');
    }
    // Exercise every chair with the same neutral character. Target the seat itself
    // so a multi-seat table cannot silently resolve every occupant to seat one.
    occupants.push({
      id: 'check:' + seat.id,
      assetId: 'human:atlas',
      name: '',
      roomId: seat.roomId,
      status: 'idle',
      position: contact.point,
      runtime: { targetObjectId: seat.id },
    });
  }
  return occupants;
}

function composition(
  map: ObservatoryMap,
  walkable: ObservatoryObject['position'][],
  issues: Finding[]
) {
  const blocks = map.objects
    .filter((p) => p.blocksMovement)
    .map((p) => objectCollisionGridRect(p, assets));
  return map.rooms.map((room) => {
    const aisle = passage(room);
    const area = roomBands(room).reduce((n, b) => n + b.width * b.height, 0);
    const open = walkable.filter((p) => pointInRoom(p, room)).length;
    let filled = 0,
      central = 0;
    const b = room.bounds;
    for (let y = 0; y < b.height; y++)
      for (let x = 0; x < b.width; x++) {
        const p = { x: x + b.x, y: y + b.y };
        if (!pointInRoom(p, room) || !blocks.some((r) => pointInGridRect(p, r))) continue;
        filled++;
        if (
          Math.abs((y + 0.5) / b.height - 0.5) < 0.25 &&
          Math.abs((x + 0.5) / b.width - 0.5) < 0.25
        )
          central++;
      }
    const usable = open + filled;
    // Aesthetic prompts are advisory. Keep entrances and deliberately open halls clear.
    const warn = (code: string, message: string) =>
      issues.push({ code, message, roomId: room.id, severity: 'warning' });
    if (!aisle && area >= 20) {
      if (!usable || open / usable < 0.3)
        warn('crowded', 'Check clearance between furniture groups');
      else if (filled / usable < 0.06) warn('sparse', 'Review unused space and the room purpose');
      else if (!central && filled >= 6 && area >= 80)
        warn('perimeter', 'Check whether the centre is reserved for circulation');
    }
    return { id: room.id, name: room.name, area, open, filled, central, aisle };
  });
}

export function inspectFloor(map: ObservatoryMap, tile: number) {
  const navigation = inspectObservatoryMap(map, assets, tile);
  const issues: Finding[] = inspectFurniture(map.objects, tile);
  for (const item of navigation.issues) issues.push({ ...item, code: 'navigation' });
  const occupants = inspectSeats(map, tile, issues);
  const rooms = composition(map, navigation.walkable, issues);
  return {
    issues,
    occupants,
    rooms,
    workstations: navigation.workstations,
    reachable: navigation.reachableWorkstations,
  };
}
