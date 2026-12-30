import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import { furnitureContact, furnitureOnFloor } from '../engine/rendering/furnitureContacts';
import {
  isObservatorySeat,
  isObservatoryRoomTransitionPoint,
  observatorySeatContact,
  pickObservatoryRoomRoamPoint,
  resolveObservatoryObjectInteraction,
  type ObservatoryObjectInteraction as Slot,
} from '../engine/rendering/agentBehaviorTargets';
import {
  createOfficeWalkthroughStops,
  resolveOfficeWalkthroughStop,
} from '../engine/rendering/officeWalkthrough';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { stairTiles } from '../engine/world/stairs';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';

export type Stop = { room: string; label: string; slot: Slot };
export const same = (a: Point | undefined, b: Point) => a?.x === b.x && a.y === b.y;
const assets = getOfficeAssets();

// Visit every chair separately. For accessories use one example of each
// available action per floor. Different props may borrow the same contact.
export function itinerary(map: ObservatoryMap, tile: number): Stop[] {
  const options = furnitureOnFloor(map, assets);
  const seats = map.objects.filter(isObservatorySeat);
  const reserved = [
    ...stairTiles(map),
    ...seats.map((s) => observatorySeatContact(s, assets, tile).point),
  ];
  const tour = createOfficeWalkthroughStops(map);
  const stops: Stop[] = [];
  const seen = new Set<string>();
  for (const room of map.rooms) {
    const count = stops.length;
    const add = (label: string, slot: Slot) => stops.push({ room: room.name, label, slot });
    for (const object of map.objects) {
      if (object.roomId !== room.id || object.runtime?.targetObjectId) continue;
      const chairs = seats.filter((s) => s.runtime?.targetObjectId === object.id);
      const actions = options(object);
      const assigned = tour.filter((s) => s.objectId === object.id);
      const visit = assigned[0];
      // The private catalogue can give one case several independent controls.
      // Let the engine resolve their individual layer anchors and front offsets.
      if (visit && 'appliance' in visit && visit.appliance) {
        const from = pickObservatoryRoomRoamPoint(map, room, {
          assetsById: assets,
          tileSize: tile,
          occupiedPoints: reserved,
        });
        for (const control of assigned) {
          const slot =
            from && resolveOfficeWalkthroughStop(map, control, from, assets, tile, reserved);
          if (!slot) throw Error('Unavailable control ' + control.label);
          add(control.label.split(' · ').at(-1)!, slot);
        }
        continue;
      }
      if (!visit && !chairs.length && !actions.length && !isObservatorySeat(object)) continue;
      for (const target of chairs.length ? chairs : [object]) {
        const slot = resolveObservatoryObjectInteraction(map, target, {
          assetsById: assets,
          tileSize: tile,
          acceptStandingPoint: (p, b) =>
            !reserved.some((q) => same(p, q)) &&
            !map.rooms.some((r) => isObservatoryRoomTransitionPoint(r, p)) &&
            (actions[0]?.action.contact !== 'front' || p.y === b.y + b.height),
        });
        if (isObservatorySeat(target) && slot?.seatId !== target.id)
          throw Error('Unavailable seat ' + target.id);
        if (!slot) continue;
        const before = stops.length;
        for (const option of actions) {
          const action = option.action;
          if (seen.has(action.id)) continue;
          const contact = furnitureContact(slot, object, option, assets, tile);
          if (!contact) continue;
          seen.add(action.id);
          add(action.label, contact);
        }
        if (stops.length === before && (slot.seatId || visit))
          add(visit?.label.split(' · ').at(-1) ?? target.runtime?.role ?? 'Seat', slot);
      }
    }
    if (stops.length === count) {
      const point = pickObservatoryRoomRoamPoint(map, room, {
        assetsById: assets,
        tileSize: tile,
        occupiedPoints: reserved,
      });
      if (!point) throw Error('No safe waypoint in ' + room.name);
      add('Walk through', {
        objectId: '',
        point,
        action: 'idle',
        direction: 'down',
        offsetPx: { x: 0, y: 0 },
      });
    }
  }
  if (!stops.length) throw Error('No rooms in ' + map.name);
  const home = stops.findIndex(
    (s) =>
      s.slot.seatId &&
      map.objects.find((o) => o.id === s.slot.objectId)?.runtime?.role === 'workstation'
  );
  if (home > 0) stops.unshift(...stops.splice(home, 1));
  return [...stops, { ...stops[0], label: 'Return · ' + stops[0].label }];
}
