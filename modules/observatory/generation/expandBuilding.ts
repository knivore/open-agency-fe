import type {
  ObservatoryLayoutDocument,
  ObservatoryMap,
  ObservatoryRoom,
} from '../engine/world/layoutTypes';
import type { AssetIndex } from '../engine/world/setupCapture';
import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import type { Resident } from '../live/activity';
import { organize, type Assignment } from '../live/organization';
import { stationKey, workstations } from '../live/stations';
import { flexible } from './buildingRooms';
import { maxLevels } from './buildingPlan';
import { planDepartments, type TeamDemand, teamDemand } from './departmentPlan';
import { navigationMaps, passage } from '../engine/world/stairs';
import { observatoryObjectVisibleBounds } from '../engine/world/objectGeometry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { inspectBuilding, type BuildingProposal } from './redesignBuilding';
import { generateBuilding, workstationSetups } from './generateBuilding';
import { furnishRoom } from './furnishRoom';
import { floorRoutes } from './floorRoutes';
import type { FloorChange } from './redesignFloor';

// Move only an unbroken exterior wall. Never translate a room, a north-wall
// fixture, a doorway or the contents of a neighbouring room.
function* extensions(map: ObservatoryMap, room: ObservatoryRoom, assets: AssetIndex, tile: number) {
  const b = room.bounds;
  if (room.recess) return;
  const fixed = [
    ...(room.wallDoors ?? []),
    ...(room.wallOpenings ?? []),
    ...(room.wallAssetOverrides ?? []).map((o) => o.point),
    ...(room.wallEdgeOpenings ?? []).map((o) => o.point),
    ...(room.wallTileOpenings ?? []).map((o) => o.point),
  ];
  for (const by of [4, 8])
    for (const side of ['east', 'south', 'west']) {
      const south = side === 'south';
      const west = side === 'west';
      if (
        fixed.some((p) =>
          south ? p.y === b.y + b.height - 1 : p.x === (west ? b.x : b.x + b.width - 1)
        )
      )
        continue;
      const x = west ? b.x - by : south ? b.x : b.x + b.width;
      const y = south ? b.y + b.height : b.y;
      const right = x + (south ? b.width : by);
      const bottom = y + (south ? by : b.height);
      if (
        x < 0 ||
        map.rooms.some(
          ({ bounds: r }) => r.x < right && r.x + r.width > x && r.y < bottom && r.y + r.height > y
        )
      )
        continue;
      if (map.agents.some(({ position: p }) => p.x >= x && p.x < right && p.y >= y && p.y < bottom))
        continue;
      if (
        map.objects.some((o) => {
          const rect = observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile);
          return (
            rect.x < right * tile &&
            rect.x + rect.width > x * tile &&
            rect.y < bottom * tile &&
            rect.y + rect.height > y * tile
          );
        })
      )
        continue;
      yield {
        ...room,
        bounds: {
          ...b,
          x: west ? x : b.x,
          width: b.width + (south ? 0 : by),
          height: b.height + (south ? by : 0),
        },
      };
    }
}

/** A desk must remain reachable at its original chair contact, even if
 * a regenerated stair, doorway or workstation happens to reuse its ID. */
export function disruptedDesk(
  before: ReturnType<typeof workstations>,
  after: ReturnType<typeof workstations>
) {
  const byKey = new Map(after.map((s) => [stationKey(s), s]));
  return before.find((station) => {
    const next = byKey.get(stationKey(station));
    return (
      !next ||
      next.room !== station.room ||
      next.position.x !== station.position.x ||
      next.position.y !== station.position.y
    );
  });
}

export function expansionNeeds(
  layout: ObservatoryLayoutDocument,
  assets: AssetIndex,
  residents: Resident[],
  saved: Assignment[],
  spare = 0
) {
  const stations = workstations(layout, assets);
  const assignments = organize(residents, stations, saved, undefined, true);
  const occupied = new Set(assignments.flatMap((a) => (a.home ? [stationKey(a.home)] : [])));
  const free = stations.filter((s) => !occupied.has(stationKey(s)));
  // A legacy shared office keeps using its communal desks after the first
  // expansion. In a department building, overflow seating in reception
  // does not eliminate a team's need for dedicated capacity.
  const previous = new Map(saved.map((a) => [a.id, a.home]));
  const sharedFloors = new Set(
    layout.world.maps.filter((m) => !m.rooms.some((r) => r.runtime?.department)).map((m) => m.id)
  );
  const byKey = new Map(stations.map((s) => [stationKey(s), s]));
  const teams = teamDemand(assignments, []).map((team) => {
    const seated = assignments.filter((a) => {
      if (a.department !== team.department || !a.home) return false;
      const key = stationKey(a.home);
      const old = previous.get(a.id);
      // New hires take a dedicated desk before a shared desk. When the
      // user requests spares, only a saved shared home will stay occupied.
      const sharedHome =
        sharedFloors.has(a.home.floor) && (!spare || (old && stationKey(old) === key));
      return sharedHome || a.pinned || byKey.get(key)?.department === team.department;
    }).length;
    const vacant = free.filter((s) => s.department === team.department).length;
    const needed = Math.max(0, team.count + spare - seated - vacant);
    return { ...team, seated, vacant, needed };
  });
  return { teams, stations, assignments, free: free.length };
}

// Score a room independently. Retain the smallest wall change that fits the
// most stations and discard every trial that would interrupt a walking route.
function fitDesks(
  layout: ObservatoryLayoutDocument,
  proposed: ObservatoryMap[],
  i: number,
  room: ObservatoryRoom,
  options: Iterable<ObservatoryRoom>,
  desks: FurnitureSetup[],
  assets: AssetIndex,
  left: number,
  variant: number
) {
  const tile = layout.world.grid.tileSize;
  const current = proposed[i];
  let best: { map: ObservatoryMap; added: string[]; name: string } | undefined;
  for (const option of options) {
    const b = option.bounds;
    const size = {
      width: Math.max(current.size.width, b.x + b.width),
      height: Math.max(current.size.height, b.y + b.height),
    };
    const candidate = {
      ...current,
      size,
      rooms: current.rooms.map((r) => (r.id === room.id ? option : r)),
    };
    const map = navigationMaps(
      proposed.map((m, j) => (i === j ? candidate : m)),
      assets,
      tile
    )[i];
    const { through, message } = floorRoutes(map, assets, tile);
    if (message) continue;
    const local = { ...layout, world: { ...layout.world, maps: [map] } };
    // During a trial placement, this map may itself be a restored floor.
    delete local.world.reserveFloors;
    const plan = furnishRoom(
      local,
      map.id,
      map.rooms.find((r) => r.id === room.id)!,
      desks,
      assets,
      Math.min(left, 6),
      { addDesks: true, variant, through }
    );
    if (plan.placed.length <= (best?.added.length ?? 0)) continue;
    // Keep derived landings and navigation links out of storage.
    best = {
      map: { ...candidate, objects: plan.layout.world.maps[0].objects },
      added: plan.placed.map((p) => p.label),
      name: option.name,
    };
    if (plan.placed.length === Math.min(left, 6)) break;
  }
  return best;
}

export async function expandBuilding(
  layout: ObservatoryLayoutDocument,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  residents: Resident[],
  saved: Assignment[],
  spare = 0,
  variant = 0,
  progress?: (message: string) => Promise<void>
): Promise<BuildingProposal> {
  const stop = (message: string): BuildingProposal => ({
    source: layout,
    layout,
    levels: [],
    message,
  });
  if (!Number.isInteger(spare) || spare < 0 || spare > 2)
    return stop('Choose 0 to 2 spare desks per department.');
  let needs = expansionNeeds(layout, assets, residents, saved, spare);
  const initial = needs;
  if (!needs.teams.some((t) => t.needed))
    return stop('There are enough workstations for the current roster.');
  const { grid, maps } = layout.world;
  const tile = grid.tileSize;
  const original = navigationMaps(maps, assets, tile);
  const proposed = maps.slice();
  const reserve = layout.world.reserveFloors?.slice() ?? [];
  // Before constructing space, reactivate the shortest prefix of saved
  // levels that meets demand. Keep their original order and contents.
  const shortage = (snapshot: ReturnType<typeof expansionNeeds>) =>
    snapshot.teams.reduce((n, t) => n + t.needed, 0);
  for (let n = 1; n <= reserve.length && maps.length + n <= maxLevels; n++) {
    const trial = [...maps, ...reserve.slice(0, n)];
    const snapshot = expansionNeeds(
      { ...layout, world: { ...layout.world, maps: trial } },
      assets,
      residents,
      saved,
      spare
    );
    if (shortage(snapshot) >= shortage(needs)) continue;
    if (inspectBuilding(navigationMaps(trial, assets, tile), assets, tile).message) continue;
    needs = snapshot;
    proposed.splice(maps.length, proposed.length - maps.length, ...reserve.slice(0, n));
    if (!shortage(snapshot)) break;
  }
  reserve.splice(0, proposed.length - maps.length);
  const changes = proposed.map(() => new Map<string, FloorChange>());
  const overflow: TeamDemand[] = [];
  for (const team of needs.teams) {
    let left = team.needed;
    if (!left) continue;
    const desks = workstationSetups(setups, team.department);
    if (!desks.length) return stop('Load the office workstation collection first.');
    // Try existing bays throughout the building before extending a wall.
    // Only empty, generically named rooms are available for reassignment.
    for (const mode of ['fill', 'extend', 'convert'] as const) {
      for (const [i, floor] of proposed.entries()) {
        for (const room of floor.rooms) {
          const reuse = mode === 'convert';
          if (
            !left ||
            (reuse ? !flexible(floor, room) : room.runtime?.department !== team.department)
          )
            continue;
          await progress?.('Checking ' + team.department + ' · ' + floor.name);
          const options =
            mode === 'extend'
              ? extensions(proposed[i], room, assets, tile)
              : [
                  reuse
                    ? {
                        ...room,
                        kind: 'workspace' as const,
                        name: team.department,
                        runtime: { role: 'team-workspace', department: team.department },
                      }
                    : room,
                ];
          const best = fitDesks(layout, proposed, i, room, options, desks, assets, left, variant);
          if (!best) continue;
          proposed[i] = best.map;
          const earlier = changes[i].get(room.id);
          changes[i].set(room.id, {
            id: room.id,
            name: best.name,
            ...(reuse ? { previousName: room.name } : {}),
            added: [...(earlier?.added ?? []), ...best.added],
            moved: [],
            decor: [],
          });
          left -= best.added.length;
        }
      }
    }
    if (left) overflow.push({ department: team.department, count: left });
  }
  if (overflow.length) {
    const available = maxLevels - proposed.length;
    if (reserve.length)
      return stop('Restore or review the remaining reserve levels before adding a new floor.');
    if (available <= 0)
      return stop('No more space on these floors. The building limit is ' + maxLevels + ' levels.');
    try {
      const { levels, desks } = planDepartments(overflow, 0, 0, 0, available, true);
      await progress?.('Planning ' + levels + ' new ' + (levels === 1 ? 'level' : 'levels') + '…');
      // Existing builder characters stay exactly where the user put them.
      const blank = { ...layout, world: { ...layout.world, maps: [] } };
      const extra = await generateBuilding(
        blank,
        setups,
        assets,
        { teams: overflow, desks, levels, arrangement: 'auto' },
        'balanced',
        variant,
        progress,
        proposed
      );
      // Grow the final building instead of silently starting another campus site.
      const building = proposed.at(-1)?.building;
      proposed.push(...extra.layout.world.maps.map((m) => (building ? { ...m, building } : m)));
      for (const level of extra.levels) changes.push(new Map(level.changes.map((c) => [c.id, c])));
    } catch (error) {
      return stop(error instanceof Error ? error.message : 'Unable to fit new levels.');
    }
  }
  const result: ObservatoryLayoutDocument = {
    ...layout,
    metadata: { ...layout.metadata, status: 'draft' },
    world: {
      ...layout.world,
      grid: proposed[0].size === maps[0]?.size ? grid : { ...grid, size: proposed[0].size },
      preserveHomes: true,
      maps: proposed,
    },
  };
  if (reserve.length) result.world.reserveFloors = reserve;
  else delete result.world.reserveFloors;
  const issue = validateObservatoryLayout(result).issues[0];
  if (issue) return stop(issue.reason);
  const final = navigationMaps(proposed, assets, tile);
  const checked = inspectBuilding(final, assets, tile);
  if (checked.message) return stop(checked.message);
  const after = expansionNeeds(result, assets, residents, saved, spare);
  const lost = disruptedDesk(initial.stations, after.stations);
  if (lost) return stop('This expansion would disrupt an existing desk in ' + lost.label + '.');
  if (after.teams.some((t) => t.needed) || after.assignments.some((a) => !a.home))
    return stop('Some teams still need reachable desks. Try another layout.');
  const levels = final.map((map, i) => ({
    after: map,
    before: original[i] ?? map,
    network: checked.networks[i],
    changes: map.rooms
      .filter((r) => !passage(r))
      .map(
        (r) => changes[i].get(r.id) ?? { id: r.id, name: r.name, added: [], moved: [], decor: [] }
      ),
  }));
  return { source: layout, layout: result, levels, message: '' };
}
