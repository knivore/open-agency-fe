import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import type { ObservatoryLayoutDocument, ObservatoryMap } from '../engine/world/layoutTypes';
import type { AssetIndex } from '../engine/world/setupCapture';
import { navigationMaps, passage, stairIssues } from '../engine/world/stairs';
import { furnishRoom, type FurnishingDensity } from './furnishRoom';
import { floorRoutes } from './floorRoutes';
import { resolveObservatoryGridPath } from '../engine/rendering/agentBehaviorTargets';
import { functionsOf } from './furnishingNeeds';
import { key } from './furnishingRoutes';

export type FloorChange = {
  id: string;
  name: string;
  previousName?: string;
  moved: string[];
  added: string[];
  decor: string[];
};

export type FloorProposal = {
  source: ObservatoryLayoutDocument;
  layout: ObservatoryLayoutDocument;
  mapId: string;
  before: ObservatoryMap;
  after: ObservatoryMap;
  changes: FloorChange[];
  network?: ReturnType<typeof floorRoutes>;
  message: string;
};

// The floor is a single draft transaction. Only the active floor's objects
// can change. Generated stair halls are navigation geometry, never saved rooms.
export function redesignFloor(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  density: FurnishingDensity = 'balanced',
  variant = 0
): FloorProposal {
  const { maps, grid } = layout.world;
  const tile = grid.tileSize;
  const index = maps.findIndex((m) => m.id === mapId);
  if (index < 0) throw Error('Select an existing floor.');
  const building = navigationMaps(maps, assets, tile);
  const before = building[index];
  const stop = (message: string): FloorProposal => ({
    source: layout,
    layout,
    mapId,
    before,
    after: before,
    changes: [],
    message,
  });
  const rooms = before.rooms.filter((r) => !passage(r));
  if (!rooms.length) return stop('Add a room to this floor first.');
  for (const [i, floor] of building.entries()) {
    const issue = stairIssues(building, i)[0];
    if (issue) return stop(issue);
    if (i !== index) {
      const other = floorRoutes(floor, assets, tile);
      if (other.message) return stop(other.message);
    }
  }
  const initial = floorRoutes(before, assets, tile);
  if (initial.message) return stop(initial.message);
  const { objects, metadata, changes, destinations } = planFloorContents(
    layout,
    before,
    initial,
    setups,
    assets,
    density,
    variant
  );
  const changed = objects !== before.objects;
  const result = changed
    ? {
        ...layout,
        metadata,
        world: {
          ...layout.world,
          maps: maps.map((floor, i) => (i === index ? { ...floor, objects } : floor)),
        },
      }
    : layout;
  // Rebuild from exactly what Apply will store. New furniture must never
  // invalidate a generated landing or move the only opening to a suite.
  const final = navigationMaps(result.world.maps, assets, tile);
  const after = final[index];
  const problem = stairIssues(final, index)[0];
  if (problem) return stop(problem);
  const network = floorRoutes(after, assets, tile);
  if (network.message) return stop(network.message);
  const { hub } = network;
  if (
    hub &&
    destinations.some(
      (p) =>
        key(p) !== key(hub) && !resolveObservatoryGridPath(after, hub, p, assets, [], tile).length
    )
  )
    return stop('A new station would be unreachable. Try a different density.');
  return {
    source: layout,
    layout: result,
    mapId,
    before,
    after,
    changes,
    network,
    message: changed ? '' : 'All rooms are connected. No safe improvements found at this density.',
  };
}

export function planFloorContents(
  layout: ObservatoryLayoutDocument,
  before: ObservatoryMap,
  initial: ReturnType<typeof floorRoutes>,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  density: FurnishingDensity,
  variant: number,
  used = new Set<string>(),
  nearby?: Map<string, number>,
  fittedOffices?: ReadonlySet<string>
) {
  const rooms = before.rooms.filter((r) => !passage(r));
  const mapId = before.id;
  // Limit the editor's deep copies to one map. Keep the complete set of
  // routes in the scoring pass, including corridors through neighbouring rooms.
  let draft = { ...layout, world: { ...layout.world, maps: [before] } };
  const changes: FloorChange[] = [];

  const destinations = [];
  for (const [i, room] of rooms.entries()) {
    // Rotate equally useful setups across rooms. Preserve the original
    // collection when it is the only match for a specialist room.
    const catalog = used.size
      ? [...setups.filter((s) => !used.has(s.id)), ...setups.filter((s) => used.has(s.id))]
      : setups;
    const plan = furnishRoom(draft, mapId, room, catalog, assets, 3, {
      redesign: true,
      density,
      variant: variant + i,
      through: initial.through,
      nearby,
      fittedOffice: fittedOffices?.has(room.id),
    });
    for (const setup of plan.placed) {
      used.add(setup.id);
      if (nearby) for (const service of functionsOf(setup.parts, assets)) nearby.set(service, 0);
    }
    changes.push({
      id: room.id,
      name: room.name,
      moved: plan.moved.map((m) => m.label),
      added: plan.placed.map((s) => s.label),
      decor: plan.accents,
    });
    for (const route of plan.routes) destinations.push(route[route.length - 1]);
    draft = plan.layout;
  }
  return { objects: draft.world.maps[0].objects, metadata: draft.metadata, destinations, changes };
}
