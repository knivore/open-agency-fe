import { workstations } from '../live/stations';
import type { ObservatoryLayoutDocument, ObservatoryRoom } from '../engine/world/layoutTypes';
import { placeParts, type FurnitureSetup } from '../engine/world/furnitureCombinations';
import { placeOfficeAssembly } from '../engine/world/officeAssemblies';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import {
  isObservatoryRoomTransitionPoint,
  observatorySeatContact,
} from '../engine/rendering/agentBehaviorTargets';
import type { AssetIndex } from '../engine/world/setupCapture';
import { buildingSize, planLevel, type Brief } from './buildingPlan';
import { redesignBuilding, type BuildingProposal } from './redesignBuilding';
import type { FurnishingDensity } from './furnishRoom';
import { aisles, approaches } from './furnishingRoutes';

const equipment: Record<string, RegExp> = {
  Engineering: /terminal|dual-screen/,
  'Quality Assurance': /dual-screen|task-desk/,
  Operations: /terminal|dual-screen/,
  Leadership: /executive/,
  Support: /phone/,
  Healthcare: /phone/,
  Research: /writing|laptop/,
  People: /flowers|phone/,
  Creative: /flowers|writing/,
  Marketing: /laptop|phone/,
  Finance: /terminal|laptop/,
};

export function workstationSetups(setups: FurnitureSetup[], department?: string) {
  const choices = setups.filter(
    (s) =>
      s.group === 'Workstations' &&
      s.id.startsWith('combination:') &&
      s.parts.some((o) => o.runtime?.role === 'workstation-seat')
  );
  const preference = equipment[department ?? ''];
  if (!preference) return choices;
  return choices.sort((a, b) => Number(preference.test(b.id)) - Number(preference.test(a.id)));
}

// Desk banks have their own circulation space. Opposing rows share a central
// aisle, leaving the outside edge clear even with a side entrance.
function deskPositions({ bounds: b }: ObservatoryRoom, count: number) {
  const rows = count > 3 ? 2 : 1;
  const columns = Math.ceil(count / rows);
  const positions = [];
  for (let j = 0; j < count; j++) {
    const row = Math.floor(j / columns);
    const width = Math.min(columns, count - row * columns);
    positions.push({
      x: b.x + Math.floor((b.width - (width * 3 - 1)) / 2) + (j % columns) * 3,
      y: b.y + (rows === 1 ? Math.floor((b.height - 2) / 2) : row ? b.height - 5 : 3),
      above: rows === 2 ? !!row : undefined,
    });
  }
  return positions;
}

export function residentsOf(layout: ObservatoryLayoutDocument) {
  return layout.world.maps.flatMap((m) => m.agents);
}

export async function generateBuilding(
  source: ObservatoryLayoutDocument,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  brief: Brief,
  density: FurnishingDensity = 'balanced',
  variant = 0,
  progress?: (name: string, index: number) => Promise<void>,
  appendTo?: ObservatoryLayoutDocument['world']['maps']
): Promise<BuildingProposal> {
  const residents = residentsOf(source);
  const { desks, levels, programs } = buildingSize(brief, residents.length);
  // Use the real level number for upper-floor facilities and allocate IDs
  // before making room, furniture and chair links. Imported IDs may collide.
  const offset = appendTo?.length ?? 0;
  const plans = Array.from({ length: levels }, (_, index) => {
    const level = offset + index;
    let id = 'map:built-' + (level + 1);
    for (let n = 2; appendTo?.some((m) => m.id === id); n++)
      id = 'map:built-' + (level + 1) + '-' + n;
    return planLevel(brief, level, levels + offset, desks, variant, programs?.[index], id);
  });
  const grid = { ...source.world.grid, size: plans[0].floor.size };
  // A fresh design replaces active and reserve floors together. Reused
  // generated IDs must be free during incremental placement validation.
  const world = { ...source.world, grid };
  delete world.reserveFloors;
  delete world.grounds;
  delete world.preserveHomes;
  const tile = grid.tileSize;
  const banks = new Map<string, string[]>();
  const shells = plans.map(({ floor, desks: reserved }, index) => {
    let draft = { ...source, world: { ...world, maps: [floor] } };
    // Only use reviewed linked desks for capacity. A saved setup can have
    // several seats or a larger footprint than its nominal desk.
    const choices = workstationSetups(setups);
    for (const room of floor.rooms) {
      const count = reserved.get(room.id);
      if (!count) continue;
      const labels: string[] = [];
      for (const [j, { x, y, above }] of deskPositions(room, count).entries()) {
        const face = above ?? (variant + index) % 2 === 1;
        const styles = choices.filter((s) =>
          s.parts.some(
            (p) => p.runtime?.role === 'workstation-seat' && (p.position.y === 0) === face
          )
        );
        const preference = equipment[room.runtime?.department ?? ''];
        const matches = preference ? styles.filter((s) => preference.test(s.id)) : [];
        const options = matches.length ? matches : styles;
        const setup = options[(variant + index + j) % options.length];
        if (!setup) throw Error('Load the office workstation collection first.');
        const result = placeOfficeAssembly(
          draft,
          floor.id,
          placeParts(setup, { x, y }, tile),
          room.id
        );
        if (!result.changed) throw Error(floor.name + ' · ' + result.message);
        draft = result.layout;
        labels.push(setup.label);
      }
      banks.set(room.id, labels);
    }
    return draft.world.maps[0];
  });
  // Re-seat authored builder agents in floor order. Live dashboard identities
  // are supplied separately by placeRoster and never written into the draft.
  const homes = shells.map((m) => m.objects.filter((o) => o.runtime?.role === 'workstation-seat'));
  const usedIds = new Set<string>();
  for (const [j, resident] of residents.entries()) {
    // Department rooms can have unequal capacities and shared floors may have none.
    let index = j % levels;
    for (let offset = 1; offset < levels && !homes[index].length; offset++)
      index = (j + offset) % levels;
    const floor = shells[index],
      chair = homes[index].shift();
    if (!chair) throw Error('No seat available on ' + floor.name);
    const position = observatorySeatContact(chair, assets, tile).point;
    if (floor.rooms.some((r) => isObservatoryRoomTransitionPoint(r, position)))
      throw Error('Desk blocks an entrance in ' + floor.name);
    // Imported floors may reuse a local agent ID. Only disambiguate collisions
    // when merging those agents onto the same new level.
    let id = resident.id;
    for (let n = 2; usedIds.has(index + '/' + id); n++) id = resident.id + '-' + n;
    usedIds.add(index + '/' + id);
    floor.agents.push({
      ...resident,
      id,
      position,
      roomId: chair.roomId,
      runtime: { ...resident.runtime, targetObjectId: chair.runtime?.targetObjectId },
    });
  }
  const empty: ObservatoryLayoutDocument = {
    ...source,
    metadata: { ...source.metadata, status: 'draft' },
    world: { ...world, maps: shells },
  };
  // Whole-building replacement starts a fresh seating policy.
  const plan = await redesignBuilding(
    empty,
    setups,
    assets,
    density,
    variant,
    progress,
    new Set(banks.keys())
  );
  if (!plan.levels.length) throw Error(plan.message);
  // Reject a partial building even when a geometry-only draft would validate.
  // Linked seats, facilities and themed stations must all have approaches.
  for (const level of plan.levels) {
    const map = level.after;
    const issue = inspectObservatoryMap(map, assets, tile).issues[0];
    if (issue) throw Error(map.name + ' · ' + issue.message);
    for (const change of level.changes) {
      change.added.unshift(...(banks.get(change.id) ?? []));
      const room = map.rooms.find((r) => r.id === change.id)!;
      if (!change.added.length)
        throw Error('No matching setup fits in ' + room.name + '. Try another layout.');
      const access = approaches(map, room, assets, tile);
      if (aisles(map, room, assets, tile, access).inaccessible.size)
        throw Error('A station in ' + room.name + ' needs a clearer approach.');
    }
  }
  const invalid = validateObservatoryLayout(plan.layout).issues[0];
  if (invalid) throw Error(invalid.path + ' · ' + invalid.reason);
  if (programs) {
    // Validate the finished layout with the same linked-chair and aisle rules
    // as live seating. A decorative chair or a reception desk cannot count.
    const stations = workstations(plan.layout, assets);
    for (const { floor, desks } of plans) {
      for (const room of floor.rooms) {
        const needed = desks.get(room.id);
        if (!needed) continue;
        const accessible = stations.filter(
          (s) =>
            s.floor === floor.id && s.room === room.id && s.department === room.runtime?.department
        );
        if (accessible.length < needed)
          throw Error(room.name + ' needs ' + needed + ' reachable desks. Try a different layout.');
      }
    }
  }
  return { ...plan, source, message: '' };
}
