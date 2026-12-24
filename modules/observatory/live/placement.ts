import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { ObservatoryAgent, ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import {
  pickObservatoryRoomRoamPoint,
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
  resolveObservatoryObjectInteraction,
} from '../engine/rendering/agentBehaviorTargets';
import type { Person } from './activity';
import { connectFloors, passage } from '../engine/world/stairs';

const sprites = ['human:atlas', 'human:byte', 'human:clio', 'human:delta', 'human:echo'];

export function placeRoster(
  layout: ObservatoryLayoutDocument,
  people: Pick<Person, 'id' | 'name'>[],
  assetsById: Map<string, ObservatoryAssetDefinition>
) {
  const tileSize = layout.world.grid.tileSize;
  const floors = layout.world.maps.map((source) => {
    // The published layout supplies the furniture only. Never leak builder stand-ins into live mode.
    const map = { ...source, agents: [] as ObservatoryAgent[] };
    // Navigation and sprite preloads come only from the trusted roster here.
    delete map.stairs;
    delete map.visitorAssetIds;
    const occupiedPoints: { x: number; y: number }[] = [];
    // Use one desk per room before filling neighboring chairs. Some themed layouts
    // also have tightly clustered lounge seats which should only be used last.
    const counts = new Map<string, number>();
    const desks = map.objects
      .filter((o) => o.runtime?.role === 'workstation' || o.runtime?.role === 'activity-seat')
      .map((object) => {
        const key = object.roomId ?? '';
        const order = counts.get(key) ?? 0;
        counts.set(key, order + 1);
        return { object, order };
      })
      .sort(
        (a, b) =>
          Number(a.object.runtime?.role === 'activity-seat') -
            Number(b.object.runtime?.role === 'activity-seat') || a.order - b.order
      )
      .map(({ object }) => object);
    const seats = map.objects
      .filter(isObservatorySeat)
      .map((o) => observatorySeatContact(o, assetsById, tileSize).point);
    return { map, occupiedPoints, desks, seats };
  });
  const seats = new Map<string, { agent: ObservatoryAgent; floorId: string; room?: string }>();
  const ids = new Map<string, string>();
  // Interleave floors and reserve the actual interaction tile, which may be offset from the desk.
  for (const [index, person] of people.entries()) {
    const first = index % floors.length;
    for (const standing of [false, true]) {
      for (let offset = 0; offset < floors.length; offset++) {
        const {
          map,
          occupiedPoints,
          desks,
          seats: reserved,
        } = floors[(first + offset) % floors.length];
        const options = { assetsById, tileSize, occupiedPoints, seed: person.id };
        let position;
        let roomId: string | undefined;
        let targetObjectId: string | undefined;
        if (!standing) {
          while (desks.length) {
            const object = desks.shift()!;
            const contact = resolveObservatoryObjectInteraction(map, object, options);
            if (
              !contact ||
              map.rooms.some((r) => isObservatoryRoomTransitionPoint(r, contact.point))
            )
              continue;
            position = contact.point;
            roomId = object.roomId;
            targetObjectId = object.id;
            break;
          }
        } else {
          for (let i = 0; i < map.rooms.length; i++) {
            const room = map.rooms[(index + i) % map.rooms.length];
            if (passage(room)) continue;
            position = pickObservatoryRoomRoamPoint(map, room, {
              ...options,
              avoidTransitions: true,
              occupiedPoints: [...reserved, ...occupiedPoints],
            });
            if (position) {
              roomId = room.id;
              break;
            }
          }
        }
        if (!position) continue;
        const agent: ObservatoryAgent = {
          id:
            'agent:live-' + Array.from(person.id, (c) => c.codePointAt(0)!.toString(16)).join('-'),
          name: person.name || person.id,
          position,
          roomId,
          runtime: { targetObjectId, showNameplate: true },
          status: 'idle',
          assetId: sprites[index % sprites.length],
        };
        occupiedPoints.push(position);
        map.agents.push(agent);
        seats.set(person.id, {
          agent,
          floorId: map.id,
          room: map.rooms.find((r) => r.id === roomId)?.name,
        });
        ids.set(agent.id, person.id);
        break;
      }
      if (seats.has(person.id)) break;
    }
  }
  const maps = floors.map((f) => f.map);
  connectFloors(maps, assetsById, tileSize);
  return { maps, seats, ids };
}
