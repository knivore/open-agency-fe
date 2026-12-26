import { demand as pressure, type Observation } from '../world-sim/pressure';
import type {
  ObservatoryLayoutDocument as Layout,
  ObservatoryRoom,
  ObservatoryMap,
} from '../engine/world/layoutTypes';
import type { AssetIndex } from '../engine/world/setupCapture';
import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { passage, navigationMaps } from '../engine/world/stairs';
import { pointInRoom } from '../engine/world/roomShape';
import type { Resident } from '../live/activity';
import type { Assignment } from '../live/organization';
import { stationKey } from '../live/stations';
import { expansionNeeds, disruptedDesk } from './expandBuilding';
import { maxLevels } from './buildingPlan';
import { functionsOf, roomGroups } from './furnishingNeeds';
import { flexible } from './buildingRooms';
import { furnishRoom } from './furnishRoom';
import { inspectBuilding, traceWalk, type BuildingProposal } from './redesignBuilding';

export const roomKey = (floor: string, room: string) => JSON.stringify([floor, room]);
const busy = (item: { runtime?: ObservatoryRoom['runtime'] }) =>
  !!(item.runtime?.workflowId || item.runtime?.assignedWorkflows?.length || item.runtime?.runId);
function anchored(map: ObservatoryMap, r: ObservatoryRoom) {
  return (
    busy(r) ||
    map.agents.some((a) => a.roomId === r.id || pointInRoom(a.position, r)) ||
    map.objects.some((o) => o.roomId === r.id && busy(o))
  );
}

const amenities = [
  { group: 'Pantry', feature: 'kitchen', name: 'Pantry' },
  { group: 'Meetings', feature: 'meeting', name: 'Meeting room' },
  { group: 'Lounge', feature: 'sofa', name: 'Reading lounge' },
] as const;
function service(map: ObservatoryMap, room: ObservatoryRoom, assets: AssetIndex) {
  if (passage(room) || room.runtime?.role === 'team-workspace') return;
  const features = functionsOf(
    map.objects.filter((o) => o.roomId === room.id),
    assets
  );
  return amenities.find((a) => roomGroups(room)[0] === a.group && features.has(a.feature))?.group;
}

function accessReport(
  layout: Layout,
  assets: AssetIndex,
  homes: NonNullable<Assignment['home']>[]
) {
  const tile = layout.world.grid.tileSize;
  const maps = navigationMaps(layout.world.maps, assets, tile);
  const { networks, message } = inspectBuilding(maps, assets, tile);
  const levels = maps.map((m, i) => ({ before: m, after: m, changes: [], network: networks[i] }));
  const points = maps.flatMap((map, level) =>
    map.rooms
      .filter((r) => !passage(r))
      .map((r) => ({
        level,
        room: r.id,
        service: service(map, r, assets),
        staff: homes.filter((h) => h.floor === map.id && h.room === r.id).length,
      }))
  );
  const walks = message
    ? []
    : points
        .filter((p) => p.staff)
        .flatMap((from) =>
          amenities.flatMap(({ group }) => {
            const trips = points
              .filter((p) => p.service === group)
              .map((to) => traceWalk(levels, assets, tile, from, to))
              .filter((t) => !!t);
            // Keep visits in the same building when possible, then minimize stairs and indoor walking.
            const best = trips.sort(
              (a, b) => a.outdoors - b.outdoors || a.flights - b.flights || a.steps - b.steps
            )[0];
            return best
              ? [
                  {
                    steps: best.steps,
                    flights: best.flights,
                    outdoors: best.outdoors,
                    staff: from.staff,
                    group,
                  },
                ]
              : [];
          })
        );
  return {
    walks,
    covered: walks.reduce((n, w) => n + w.staff, 0),
    steps: walks.reduce((n, w) => n + w.staff * w.steps, 0),
    outdoors: walks.reduce((n, w) => n + w.staff * w.outdoors, 0),
    flights: walks.reduce((n, w) => n + w.staff * w.flights, 0),
    message,
  };
}

export function utilization(
  layout: Layout,
  assets: AssetIndex,
  residents: Resident[],
  saved: Assignment[]
) {
  const needs = expansionNeeds(layout, assets, residents, saved);
  const homes = needs.assignments.flatMap((a) => (a.home ? [a.home] : []));
  const floors = layout.world.maps.map((map) => {
    const seats = needs.stations.filter((s) => s.floor === map.id);
    const occupied = homes.filter((s) => s.floor === map.id);
    const rooms = map.rooms
      .filter((r) => !passage(r))
      .map((room) => {
        const count = occupied.filter((s) => s.room === room.id).length;
        return {
          id: room.id,
          key: roomKey(map.id, room.id),
          name: room.name,
          capacity: seats.filter((s) => s.room === room.id).length,
          occupied: count,
          protected: !!count || anchored(map, room),
        };
      });
    return { id: map.id, name: map.name, occupied: occupied.length, capacity: seats.length, rooms };
  });
  return {
    ...needs,
    floors,
    unseated: residents.length - homes.length,
    access: accessReport(layout, assets, homes),
  };
}
type Options = {
  observations?: Observation[];
  restore?: boolean;
  spare?: number;
  locks?: ReadonlySet<string>;
};
type Usage = ReturnType<typeof utilization>;
export type Optimization = BuildingProposal & { before: Usage; after: Usage };

export async function optimizeBuilding(
  layout: Layout,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  residents: Resident[],
  saved: Assignment[],
  options: Options = {}
): Promise<Optimization> {
  const before = utilization(layout, assets, residents, saved);
  const observed = new Map(options.observations?.map((o) => [o.key, pressure(o)]));
  const protectedRoom = (key: string) => options.locks?.has(key) || !!observed.get(key);
  const priority = new Map<string, Set<string>>();
  for (const floor of layout.world.maps) {
    const extra = new Set<string>();
    for (const room of floor.rooms) {
      if (observed.get(roomKey(floor.id, room.id)) !== 2) continue;
      const feature = service(floor, room, assets);
      if (feature) extra.add(feature);
    }
    priority.set(floor.id, extra);
  }
  const stop = (message: string): Optimization => ({
    layout,
    source: layout,
    levels: [],
    message,
    before,
    after: before,
  });
  const { world } = layout;
  const tile = world.grid.tileSize;
  const active = world.maps.slice(),
    reserve = world.reserveFloors?.slice() ?? [];
  const original = navigationMaps(active, assets, tile);
  const changes = new Map<string, string[]>();
  const spare = options.spare ?? 0;
  if (!Number.isInteger(spare) || spare < 0 || spare > 2)
    return stop('Choose 0 to 2 spare desks per team.');
  if (options.restore) {
    if (active.length >= maxLevels || !reserve.length)
      return stop('No reserve level can be restored.');
    active.push(reserve.shift()!);
  } else {
    if (!residents.length)
      return stop('No active agents. Refresh the roster before consolidating.');
    if (before.access.message) return stop(before.access.message);
    // Reuse released offices first. A floor-local key protects named, occupied
    // and workflow-bound rooms, even when an imported plan repeats room IDs.
    const demand = expansionNeeds(layout, assets, residents, saved, spare).teams;
    // A team can give up a whole, empty satellite office only if its
    // remaining seats cover every member and the requested spare buffer.
    const released = new Map<string, number>(
      demand.map((t) => [t.department, Math.max(0, t.seated + t.vacant - t.count - spare)])
    );
    for (const team of demand) {
      if (!team.needed) continue;
      const candidates = before.floors.flatMap((floor, i) =>
        floor.rooms.flatMap((r) => {
          const room = active[i].rooms.find((x) => x.id === r.id)!;
          const previous = room.runtime?.department;
          if (
            changes.has(r.key) ||
            r.protected ||
            !r.capacity ||
            protectedRoom(r.key) ||
            !previous ||
            room.runtime?.role !== 'team-workspace' ||
            previous === team.department
          )
            return [];
          const peers = before.assignments.filter(
            (a) => a.department === team.department && a.home?.floor === floor.id
          ).length;
          return [{ i, r, room, peers, previous }];
        })
      );
      let left = team.needed;
      while (left && candidates.length) {
        // Keep the team on one floor where possible. Prefer the smallest
        // adequate room to avoid consuming a large bank for one hire.
        candidates.sort(
          (a, b) =>
            Number(b.r.capacity >= left) - Number(a.r.capacity >= left) ||
            b.peers - a.peers ||
            Math.abs(left - a.r.capacity) - Math.abs(left - b.r.capacity) ||
            a.i - b.i
        );
        const { r, room, i, previous } = candidates.shift()!;
        const available = released.get(previous) ?? Infinity;
        if (available < r.capacity) continue;
        released.set(previous, available - r.capacity);
        const next = {
          ...room,
          name: team.department,
          runtime: { ...room.runtime, department: team.department },
        };
        active[i] = { ...active[i], rooms: active[i].rooms.map((x) => (x.id === r.id ? next : x)) };
        changes.set(r.key, []);
        left = Math.max(0, left - r.capacity);
      }
    }
    while (active.length > 1) {
      const floor = active.at(-1)!;
      const usage = before.floors[active.length - 1];
      if (
        floor.agents.length ||
        floor.rooms.some(busy) ||
        floor.objects.some(busy) ||
        usage.rooms.some((r) => r.protected || changes.has(r.key) || protectedRoom(r.key))
      )
        break;
      const lower = active.slice(0, -1);
      const services = lower.flatMap((m) => m.rooms.map((r) => service(m, r, assets)));
      if (
        floor.rooms.some((r) => {
          const group = service(floor, r, assets);
          return group && !services.includes(group);
        })
      )
        break;
      const remaining = expansionNeeds(
        { ...layout, world: { ...world, maps: lower } },
        assets,
        residents,
        saved,
        options.spare
      );
      if (remaining.teams.some((t) => t.needed) || remaining.assignments.some((a) => !a.home))
        break;
      reserve.unshift(active.pop()!);
    }
  }
  // A generic spare room can provide a missing local service. Add only a
  // complete, usable setup and keep the original room if nothing fits.
  if (!options.restore && !before.unseated) {
    for (const [i, floor] of active.entries()) {
      if (!before.floors[i].occupied) continue;
      for (const room of floor.rooms) {
        const id = roomKey(floor.id, room.id);
        if (!flexible(floor, room) || protectedRoom(id) || passage(room)) continue;
        const present = active[i].rooms.map((r) => service(active[i], r, assets));
        const nav = navigationMaps(active, assets, tile);
        const { networks } = inspectBuilding(nav, assets, tile);
        const extra = priority.get(floor.id)!;
        const ordered = [...amenities].sort(
          (a, b) => Number(extra.has(b.group)) - Number(extra.has(a.group))
        );
        for (const a of ordered) {
          const count = present.filter((v) => v === a.group).length;
          if (count >= (extra.has(a.group) ? 2 : 1)) continue;
          const next = { ...room, name: a.name + (count ? ' 2' : ''), kind: 'commons' as const };
          const map = {
            ...nav[i],
            rooms: nav[i].rooms.map((r) =>
              r.id === room.id ? { ...r, name: next.name, kind: next.kind } : r
            ),
          };
          const local = { ...layout, world: { ...world, maps: [map] } };
          const plan = furnishRoom(
            local,
            map.id,
            map.rooms.find((r) => r.id === room.id)!,
            setups,
            assets,
            2,
            { style: a.group, through: networks[i].through }
          );
          if (!plan.changed || service(plan.layout.world.maps[0], next, assets) !== a.group)
            continue;
          active[i] = {
            ...active[i],
            rooms: active[i].rooms.map((r) => (r.id === room.id ? next : r)),
            objects: plan.layout.world.maps[0].objects,
          };
          changes.set(
            id,
            plan.placed.map((p) => p.label)
          );
          break;
        }
      }
    }
  }
  if (!changes.size && active.length === world.maps.length) {
    const top = before.floors.at(-1);
    const reason = top?.occupied
      ? 'The top floor has assigned desks.'
      : top?.rooms.some((r) => r.protected || protectedRoom(r.key))
        ? 'The top floor has protected rooms.'
        : 'Existing capacity and shared facilities are still needed.';
    return stop(
      'No safe consolidation needed. ' +
        reason +
        (before.teams.some((t) => t.needed)
          ? ' Use Expand building for additional team desks.'
          : '')
    );
  }
  const result: Layout = {
    ...layout,
    metadata: { ...layout.metadata, status: 'draft' },
    world: { ...world, maps: active, reserveFloors: reserve, preserveHomes: true },
  };
  if (!reserve.length) delete result.world.reserveFloors;
  const issue = validateObservatoryLayout(result).issues[0];
  if (issue) return stop(issue.reason);
  const final = navigationMaps(active, assets, tile);
  const checked = inspectBuilding(final, assets, tile);
  if (checked.message) return stop(checked.message);
  const after = utilization(result, assets, residents, saved);
  const retained = before.stations.filter((s) => active.some((m) => m.id === s.floor));
  if (disruptedDesk(retained, after.stations) || after.unseated > before.unseated)
    return stop('A desk would lose access.');
  const byId = new Map(after.assignments.map((a) => [a.id, a.home]));
  for (const person of saved) {
    const prior = before.assignments.find((a) => a.id === person.id)?.home;
    if (!person.home || !prior || stationKey(prior) !== stationKey(person.home)) continue;
    const next = byId.get(person.id);
    if (!next || next.room !== prior.room || stationKey(next) !== stationKey(prior))
      return stop('A saved home would change.');
  }
  const levels = final.map((map, i) => ({
    before: original[i] ?? map,
    after: map,
    network: checked.networks[i],
    changes: map.rooms
      .filter((r) => !passage(r))
      .map((r) => ({
        id: r.id,
        name: r.name,
        previousName: changes.has(roomKey(map.id, r.id))
          ? world.maps[i].rooms.find((old) => old.id === r.id)?.name
          : undefined,
        added: changes.get(roomKey(map.id, r.id)) ?? [],
        decor: [],
        moved: [],
      })),
  }));
  return { source: layout, layout: result, levels, message: '', before, after };
}
