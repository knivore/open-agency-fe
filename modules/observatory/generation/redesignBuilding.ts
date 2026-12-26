import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import type { ObservatoryLayoutDocument, ObservatoryMap } from '../engine/world/layoutTypes';
import type { AssetIndex } from '../engine/world/setupCapture';
import { navigationMaps, passage, stairIssues } from '../engine/world/stairs';
import { crossings, walkToStairs } from '../engine/world/stairJourney';
import { resolveObservatoryGridPath } from '../engine/rendering/agentBehaviorTargets';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import type { FurnishingDensity } from './furnishRoom';
import { planFloorContents, type FloorChange } from './redesignFloor';
import { floorRoutes } from './floorRoutes';
import { functionsOf } from './furnishingNeeds';
import { distributeRooms } from './buildingRooms';
import { key } from './furnishingRoutes';

export type BuildingLevel = {
  before: ObservatoryMap;
  after: ObservatoryMap;
  changes: FloorChange[];
  network: ReturnType<typeof floorRoutes>;
};

export type BuildingProposal = {
  source: ObservatoryLayoutDocument;
  layout: ObservatoryLayoutDocument;
  levels: BuildingLevel[];
  message: string;
};

export function inspectBuilding(maps: ObservatoryMap[], assets: AssetIndex, tile: number) {
  const networks = maps.map((m) => floorRoutes(m, assets, tile));
  for (const [i, map] of maps.entries()) {
    const message = stairIssues(maps, i)[0] || networks[i].message;
    if (message) return { message, networks };
    if (!map.rooms.some((r) => !passage(r)) && maps.length === 1)
      return { message: 'Add a room to this floor first.', networks };
  }
  // Every threshold and seat already connects to the local hub. Trace the
  // entire spine in both directions using the exact entry/exit lanes taken by
  // visitors, including a direct crossing of every intermediate landing.
  if (maps.length > 1)
    for (const start of [0, maps.length - 1]) {
      const end = maps.length - 1 - start;
      const chain = crossings(maps, maps[start], maps[end]);
      if (chain.length !== maps.length - 1)
        return { networks, message: 'Connect every pair of neighbouring floors first.' };
      const legs = walkToStairs(chain, networks[start].hub!, (map, a, b) =>
        resolveObservatoryGridPath(
          map,
          a,
          b,
          assets,
          map.agents.map((agent) => agent.position),
          tile
        )
      );
      for (const { map, start, depart, path } of legs) {
        if (!path.length)
          return {
            networks,
            message:
              map.name +
              ' · Clear the approach to level ' +
              depart.level +
              ' while the desks are occupied.',
          };
        const net = networks[maps.indexOf(map)];
        for (const p of [start, ...path]) net.through.add(key(p));
        if (map !== maps[0] && map !== maps.at(-1)) net.routes.push([start, ...path]);
      }
    }
  return { networks, message: '' };
}

// Yield between floors so a large draft can show progress and be cancelled.
// No intermediate floor ever becomes an editor history entry.
export async function redesignBuilding(
  layout: ObservatoryLayoutDocument,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  density: FurnishingDensity = 'balanced',
  variant = 0,
  progress?: (name: string, index: number) => Promise<void>,
  fittedOffices?: ReadonlySet<string>
): Promise<BuildingProposal> {
  const stop = (message: string): BuildingProposal => ({
    source: layout,
    layout,
    levels: [],
    message,
  });
  const { maps, grid } = layout.world;
  const tile = grid.tileSize;
  if (!maps.length) return stop('Add a floor first.');
  const original = navigationMaps(maps, assets, tile);
  const initial = inspectBuilding(original, assets, tile);
  if (initial.message) return stop(initial.message);
  const allocations = distributeRooms(original, initial.networks);
  const services = maps.map((m) => functionsOf(m.objects, assets));
  const used = new Set<string>();
  const contents: ReturnType<typeof planFloorContents>[] = [];
  const proposed = maps.slice();
  let metadata = layout.metadata;
  for (const [i, map] of maps.entries()) {
    await progress?.(map.name, i);
    const nearby = new Map<string, number>();
    for (const [level, available] of services.entries())
      for (const service of available) {
        nearby.set(service, Math.min(nearby.get(service) ?? Infinity, Math.abs(i - level)));
      }
    const assignments = allocations[i];
    const rooms = original[i].rooms.map((room) => assignments.get(room.id) ?? room);
    const plan = planFloorContents(
      layout,
      { ...original[i], rooms },
      initial.networks[i],
      setups,
      assets,
      density,
      variant + i,
      used,
      nearby,
      fittedOffices
    );
    contents.push(plan);

    // A tight slot can reject every usable setup. Do not rename a room just
    // because an accent happened to fit it.
    const savedRooms = map.rooms.map((room) => {
      const assigned = assignments.get(room.id);
      if (!assigned) return room;
      const change = plan.changes.find((c) => c.id === room.id)!;
      if (!change.added.length) {
        change.name = room.name;
        return room;
      }
      change.previousName = room.name;
      return assigned;
    });
    if (plan.objects === map.objects) continue;
    metadata = plan.metadata;
    proposed[i] = { ...map, objects: plan.objects, rooms: savedRooms };
    services[i] = functionsOf(plan.objects, assets);
  }
  const changed = proposed.some((m, i) => m !== maps[i]);
  const result = changed
    ? { ...layout, metadata, world: { ...layout.world, maps: proposed } }
    : layout;
  const issue = validateObservatoryLayout(result).issues[0];
  if (issue) return stop(issue.path + ' · ' + issue.reason);
  // Derive stairs again from the actual saved geometry. The preview must
  // also work after a reload with no cached links or virtual halls.
  const final = navigationMaps(proposed, assets, tile);
  const checked = inspectBuilding(final, assets, tile);
  if (checked.message) return stop(checked.message);
  const levels: BuildingLevel[] = [];
  for (const [i, after] of final.entries()) {
    const network = checked.networks[i],
      hub = network.hub!;
    for (const p of contents[i].destinations) {
      if (
        key(p) !== key(hub) &&
        !resolveObservatoryGridPath(after, hub, p, assets, [], tile).length
      )
        return stop(after.name + ' · A station lost its approach. Try a lower density.');
    }
    levels.push({ before: original[i], after, changes: contents[i].changes, network });
  }
  return {
    source: layout,
    layout: result,
    levels,
    message: changed ? '' : 'All rooms are connected. No safe improvements found at this density.',
  };
}

// Trace from room threshold to threshold. A level change has no grid length,
// so report flights separately from the horizontal walk on each floor.
export function traceWalk(
  levels: BuildingLevel[],
  assets: AssetIndex,
  tile: number,
  from: { level: number; room: string },
  to: { level: number; room: string }
) {
  const maps = levels.map((l) => l.after);
  const origin = levels[from.level]?.network.thresholds.get(from.room);
  const goal = levels[to.level]?.network.thresholds.get(to.room);
  if (!origin || !goal) return;
  const first = maps[from.level],
    last = maps[to.level];
  const chain = crossings(maps, first, last);
  if (first !== last && !chain.length) return;
  const legs = walkToStairs(chain, origin, (map, start, end) =>
    resolveObservatoryGridPath(map, start, end, assets, [], tile)
  );
  if (legs.some((l) => !l.path.length)) return;
  const start = chain.at(-1)?.arrive.exit ?? origin;
  const path = resolveObservatoryGridPath(last, start, goal, assets, [], tile);
  if (!path.length && key(start) !== key(goal)) return;
  const sections = new Map(legs.map((l) => [l.map.id, [l.start, ...l.path]]));
  sections.set(last.id, [start, ...path]);
  return {
    sections,
    steps: legs.reduce((n, l) => n + l.path.length, path.length),
    flights: chain.filter((c) => !c.depart.outdoor).length,
    outdoors: chain.filter((c) => c.depart.outdoor).length,
  };
}
