import {
  isObservatoryGridWalkable,
  isObservatorySeat,
} from '../engine/rendering/agentBehaviorTargets';
import type { AssetIndex } from '../engine/world/setupCapture';
import { placeParts, type FurnitureSetup } from '../engine/world/furnitureCombinations';
import { placeOfficeAssembly } from '../engine/world/officeAssemblies';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import { passage } from '../engine/world/stairs';
import { doorLaneIssue } from '../engine/world/doorClearance';
import { availableSpace, footprint } from './furnishingSpace';
import type {
  ObservatoryLayoutDocument,
  ObservatoryMap,
  ObservatoryRoom,
} from '../engine/world/layoutTypes';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import { approaches, aisles, key, preserved } from './furnishingRoutes';
import { furnishingOrder, completeSetup } from './furnishingNeeds';

import { rearrange, type RoomMove, type TryChange } from './rearrangeRoom';
import { decorations } from './roomDecorations';
export { roomGroups } from './furnishingNeeds';

export type FurnishingDensity = 'open' | 'balanced' | 'detailed';
export function furnishRoom(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  room: ObservatoryRoom,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  limit = 3,
  {
    style = '',
    variant = 0,
    redesign = false,
    decorateOnly = false,
    density = 'balanced',
    through,
    nearby,
    fittedOffice = false,
    addDesks = false,
  }: {
    style?: string;
    variant?: number;
    redesign?: boolean;
    decorateOnly?: boolean;
    density?: FurnishingDensity;
    through?: ReadonlySet<string>;
    nearby?: ReadonlyMap<string, number>;
    fittedOffice?: boolean;
    /** A measured shortage can exceed the usual room furnishing target. */
    addDesks?: boolean;
  } = {}
) {
  let draft = layout;
  const moved: RoomMove[] = [];
  const accents: string[] = [];
  const placed: FurnitureSetup[] = [];
  const tile = layout.world.grid.tileSize;
  const floor = () => draft.world.maps.find((m) => m.id === mapId)!;
  const initial = floor();

  const agents = initial.agents.filter((a) => a.roomId === room.id).length;
  const access = approaches(initial, room, assets, tile);
  const { entrances } = access;
  const routes: Point[][] = [];
  const result = (message = '') => ({
    layout: draft,
    source: layout,
    mapId,
    roomId: room.id,
    moved,
    accents,
    changed: draft !== layout,
    placed,
    entrances,
    routes,
    message,
  });
  if (passage(room)) return result('Keep this passage clear.');
  if (!access.start)
    return result('Open a doorway and clear its landing before furnishing this room.');
  const inspect = (map: ObservatoryMap) =>
    new Set(
      inspectObservatoryMap(map, assets, tile).issues.map((i) =>
        [i.message, i.roomId, i.objectId].join('|')
      )
    );
  let existing = inspect(initial);
  const baseline = aisles(initial, room, assets, tile, access, through);
  let before = baseline;
  // All edits, including decorative pieces, must clear the same checks.
  // Compare to both the last accepted state and the original floor to keep
  // several small detours from adding up to an unusable route.
  const accept: TryChange = (next, changed) => {
    const map = floor();
    if (access.lanes.some((l) => doorLaneIssue({ ...l, obstruction: null }, changed, assets, tile)))
      return false;
    const candidate = next.world.maps.find((m) => m.id === mapId)!;
    // In a dense draft rearranging is still allowed. Only additions
    // consume the open floor reserve, and flat artwork costs no aisle space.
    if (
      (redesign || decorateOnly) &&
      candidate.objects.length > map.objects.length &&
      changed.some((o) => o.blocksMovement || isObservatorySeat(o))
    ) {
      const open = approaches(candidate, room, assets, tile).space;
      const used = new Set(
        footprint(
          candidate.objects.filter((o) => o.roomId === room.id),
          assets,
          tile
        ).map(key)
      );
      const free = open.filter((p) => !used.has(key(p))).length;
      if (free / (free + used.size) < { open: 0.68, balanced: 0.53, detailed: 0.42 }[density])
        return false;
    }
    if (
      candidate.agents.some(
        (a) =>
          !isObservatoryGridWalkable(candidate, a.position, assets) &&
          isObservatoryGridWalkable(map, a.position, assets)
      )
    )
      return false;
    const issues = inspect(candidate);
    if ([...issues].some((id) => !existing.has(id))) return false;
    const after = aisles(candidate, room, assets, tile, access, through);
    if (!preserved(before, after) || !preserved(baseline, after)) return false;
    // Placement rekeys new parts. For moves the original IDs are retained.
    const modified =
      candidate.objects.length > map.objects.length
        ? candidate.objects.slice(map.objects.length)
        : changed;
    if (
      modified.some((o) =>
        [...after.inaccessible].some((id) => id === o.id || id.startsWith(o.id + '/'))
      )
    )
      return false;
    draft = next;
    existing = issues;
    before = after;
    return true;
  };
  // A new building reserves complete desk rows to meet a capacity brief.
  // Keep desk rows intact. Department spaces may add specialist equipment
  // but never another workstation that would skew the reserved headcount.
  if (redesign && !decorateOnly && !fittedOffice) {
    moved.push(
      ...rearrange(
        () => draft,
        mapId,
        room,
        assets,
        () => before,
        accept,
        variant
      )
    );
  }
  const roomAccess = () => (redesign ? approaches(floor(), room, assets, tile) : access);
  const additions = { open: 1, balanced: 2, detailed: 3 }[density];
  const budget = decorateOnly ? 0 : redesign ? Math.min(limit, additions) : limit;
  let checks = 0;
  const pool = setups.filter(
    (s) =>
      completeSetup(s, assets) &&
      (!fittedOffice ||
        s.group === 'Storage' ||
        (room.runtime?.department &&
          s.id.startsWith('combination:') &&
          !s.parts.some((p) => p.runtime?.role === 'workstation'))) &&
      s.parts.some((p) => p.blocksMovement || isObservatorySeat(p))
  );
  // Reassess missing functions after each addition. A single combination may
  // satisfy several needs, such as a sofa with its own reference shelf.
  while (placed.length < budget && checks < 48) {
    const map = floor();
    const items = map.objects.filter((o) => o.roomId === room.id);
    const candidates = addDesks
      ? pool
      : furnishingOrder(room, items, agents, pool, assets, style, variant + placed.length, nearby);
    if (!candidates.length) {
      if (placed.length || redesign) break;
      return result(
        'This room already has the matching facilities. Choose another style to add something different.'
      );
    }
    const spots = availableSpace(
      map,
      room,
      assets,
      tile,
      roomAccess(),
      before,
      redesign || addDesks
    );
    search: for (const setup of candidates) {
      if (checks >= 48) break;
      for (const spot of spots(setup, variant).slice(0, 8)) {
        if (checks++ >= 48) break;
        const objects = placeParts(setup, spot, tile).map((o) => ({ ...o, roomId: room.id }));
        const edit = placeOfficeAssembly(draft, mapId, objects, room.id);
        if (!edit.changed || !accept(edit.layout, objects)) continue;
        placed.push(setup);
        break search;
      }
    }
    if (map === floor()) break;
  }
  if (redesign || decorateOnly) {
    // Refresh after each placement so two accents never use the same gap.
    for (let i = 0; i < additions; i++) {
      const map = floor();
      const options = decorations(map, room, assets, tile, setups, roomAccess(), before, variant);
      for (const { object, label } of options) {
        const edit = placeOfficeAssembly(draft, mapId, [object], room.id);
        if (edit.changed && accept(edit.layout, [object])) {
          accents.push(label);
          break;
        }
      }
      if (floor() === map) break;
    }
    if (decorateOnly && layout === draft)
      return result('No safe accents fit. Check existing decorations and furniture first.');
    if (layout === draft)
      return result('No safe improvements found. Try a different density or free up more space.');
  } else if (!placed.length)
    return result(
      'No safe space for the missing furniture. Clear more floor space or try another style.'
    );
  const shifted = moved.flatMap((m) => m.ids);
  const endpoints = new Set<string>();
  for (const [id, path] of before.paths) {
    if (
      id.startsWith('entrance:') ||
      (baseline.paths.has(id) && !shifted.some((v) => id === v || id.startsWith(v + '/')))
    )
      continue;
    const end = key(path[path.length - 1]);
    if (!endpoints.has(end)) routes.push(path);
    endpoints.add(end);
  }
  return result();
}
