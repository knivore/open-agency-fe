import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { ObservatoryAgent, ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import {
  pickObservatoryRoomRoamPoint,
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
  resolveObservatoryObjectInteraction,
  resolveObservatoryGridPath,
} from '../engine/rendering/agentBehaviorTargets';
import type { Person } from './activity';
import { navigationMaps, passage, stairTiles } from '../engine/world/stairs';

const sprites = ['human:atlas', 'human:byte', 'human:clio', 'human:delta', 'human:echo'];

export function placeRoster(
  layout: ObservatoryLayoutDocument,
  people: Pick<Person, 'id' | 'name'>[],
  assetsById: Map<string, ObservatoryAssetDefinition>
) {
  const tileSize = layout.world.grid.tileSize;
  // Reserve the same landings seen in the builder before a live agent
  // can claim a standing point on a flight or its approach.
  const maps = navigationMaps(layout.world.maps, assetsById, tileSize);
  const floors = maps.map((map) => {
    map.agents = [];
    const occupiedPoints = stairTiles(map, true);
    // Use one desk per room before filling neighboring chairs. Some themed layouts
    // also have tightly clustered lounge seats which should only be used last.
    const counts = new Map<string, number>();
    // Fill the capacity requested in a generated building before assigning
    // a receptionist, activity counter or shared equipment as a home.
    const team = new Set(
      map.rooms.filter((r) => r.runtime?.role === 'team-workspace').map((r) => r.id)
    );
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
          Number(team.has(b.object.roomId ?? '')) - Number(team.has(a.object.roomId ?? '')) ||
          Number(a.object.runtime?.role === 'activity-seat') -
            Number(b.object.runtime?.role === 'activity-seat') ||
          a.order - b.order
      )
      .map(({ object }) => object);
    const seats = map.objects
      .filter(isObservatorySeat)
      .map((o) => observatorySeatContact(o, assetsById, tileSize).point);
    // Once every desk is taken, standing homes must leave a connected
    // aisle from each resident to the stairs and between both landings.
    // Compute these paths only if the roster actually overflows the desks.
    const lanes = new Map<string, ObservatoryAgent['position']>();
    let started = false;
    const reserve = (home: ObservatoryAgent['position']) => {
      const first = map.stairs?.[0];
      if (!first) return true;
      const path = resolveObservatoryGridPath(
        map,
        home,
        first.entry,
        assetsById,
        map.agents.filter((a) => a.position !== home).map((a) => a.position),
        tileSize
      );
      for (const p of path) lanes.set(p.x + ',' + p.y, p);
      return path.length > 0;
    };
    function standingSpot(room: (typeof map.rooms)[number], seed: string) {
      if (!started) {
        started = true;
        for (const agent of map.agents) reserve(agent.position);
        for (const flight of map.stairs?.slice(1) ?? []) reserve(flight.exit);
      }
      const avoid = [...seats, ...occupiedPoints, ...lanes.values()];
      while (true) {
        const p = pickObservatoryRoomRoamPoint(map, room, {
          assetsById,
          tileSize,
          seed,
          avoidTransitions: true,
          occupiedPoints: avoid,
        });
        if (!p || reserve(p)) return p;
        avoid.push(p);
      }
    }
    return { map, occupiedPoints, desks, standingSpot };
  });
  const seats = new Map<string, { agent: ObservatoryAgent; floorId: string; room?: string }>();
  const ids = new Map<string, string>();
  // Interleave floors and reserve the actual interaction tile, which may be offset from the desk.
  for (const [index, person] of people.entries()) {
    const first = index % floors.length;
    for (const standing of [false, true]) {
      for (let offset = 0; offset < floors.length; offset++) {
        const { map, occupiedPoints, desks, standingSpot } =
          floors[(first + offset) % floors.length];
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
            position = standingSpot(room, person.id);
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
  const visitors = [...new Set(maps.flatMap((m) => m.agents.map((a) => a.assetId)))];
  for (const map of maps) if (map.stairs?.length) map.visitorAssetIds = visitors;
  return { maps, seats, ids };
}
