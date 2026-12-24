import {
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
  objectCollisionGridRect,
  observatoryRoomInteriorBounds,
  resolveObservatoryObjectInteraction,
} from '../engine/rendering/agentBehaviorTargets';
import type { AssetIndex } from '../engine/world/setupCapture';
import { placeParts, type FurnitureSetup } from '../engine/world/furnitureCombinations';
import { assemblyPlacementIssue, placeOfficeAssembly } from '../engine/world/officeAssemblies';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import { passage } from '../engine/world/stairs';
import { observatoryObjectVisibleBounds } from '../engine/world/objectGeometry';
import { assetActions } from '../engine/assets/furnitureInteractions';
import type {
  ObservatoryLayoutDocument,
  ObservatoryMap,
  ObservatoryRoom,
} from '../engine/world/layoutTypes';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';

const key = ({ x, y }: Point) => x + ',' + y;
const neighbours = ({ x, y }: Point) => [
  { x: x - 1, y },
  { x: x + 1, y },
  { x, y: y - 1 },
  { x, y: y + 1 },
];

// An empty seat may be walkable. A furnished room still needs an aisle when
// every chair is occupied. Compare components so existing isolated pockets in
// a draft do not hide new cuts or prevent work in a different room.
function aisles(map: ObservatoryMap, assets: AssetIndex, tile: number) {
  const seats = map.objects
    .filter(isObservatorySeat)
    .map((s) => observatorySeatContact(s, assets, tile).point);
  const taken = new Set(seats.map(key));
  const open = new Map<string, Point>();
  for (let y = 0; y < map.size.height; y++)
    for (let x = 0; x < map.size.width; x++) {
      const p = { x, y };
      if (!taken.has(key(p)) && isObservatoryGridWalkable(map, p, assets)) open.set(key(p), p);
    }
  const component = new Map<string, number>();
  let n = 0;
  for (const [id, p] of open) {
    if (component.has(id)) continue;
    const queue = [p];
    component.set(id, ++n);
    for (const step of queue)
      for (const next of neighbours(step)) {
        const k = key(next);
        if (open.has(k) && !component.has(k)) {
          queue.push(next);
          component.set(k, n);
        }
      }
  }
  const inaccessible = new Set<string>();
  for (const p of seats) if (!neighbours(p).some((v) => open.has(key(v)))) inaccessible.add(key(p));
  for (const o of map.objects) {
    if (o.runtime?.targetObjectId || !o.blocksMovement) continue;
    const asset = assets.get(o.assetId);
    const action = asset && assetActions(asset, o.runtime?.role)[0];
    if (!action) continue;
    const target = resolveObservatoryObjectInteraction(map, o, {
      assetsById: assets,
      tileSize: tile,
      acceptStandingPoint: (p, bounds) =>
        open.has(key(p)) &&
        (action.contact !== 'front' || p.y === bounds.y + bounds.height) &&
        !map.rooms.some((r) => isObservatoryRoomTransitionPoint(r, p)),
    });
    if (!target) inaccessible.add(o.id);
  }
  return { component, inaccessible };
}
function preserved(before: ReturnType<typeof aisles>, after: ReturnType<typeof aisles>) {
  const remap = new Map<number, number>();
  for (const [p, next] of after.component) {
    const original = before.component.get(p);
    if (original === undefined) continue;
    if (remap.has(original) && remap.get(original) !== next) return false;
    remap.set(original, next);
  }
  return [...after.inaccessible].every((id) => before.inaccessible.has(id));
}

const defaults: Record<string, string[]> = {
  workspace: ['Workstations', 'Meetings', 'Storage'],
  runtime: ['Technology', 'Workstations', 'Storage'],
  commons: ['Lounge', 'Meetings', 'Pantry'],
};
export function roomGroups(room: ObservatoryRoom) {
  if (/pantry|kitchen|café/i.test(room.name)) return ['Pantry', 'Lounge'];
  if (/meeting|conference|planning/i.test(room.name)) return ['Meetings', 'Storage', 'Lounge'];
  if (/reception|welcome/i.test(room.name)) return ['Welcome', 'Lounge'];
  return defaults[room.kind];
}

export function furnishRoom(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  room: ObservatoryRoom,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  limit = 3
) {
  let draft = layout;
  const placed: FurnitureSetup[] = [];
  const tile = layout.world.grid.tileSize;
  const interior = observatoryRoomInteriorBounds(room);
  if (passage(room)) return { layout, placed };
  const floor = () => draft.world.maps.find((m) => m.id === mapId)!;
  const pool = setups.filter((s) => s.parts.some((p) => p.blocksMovement || isObservatorySeat(p)));
  let before = aisles(floor(), assets, tile);
  let checks = 0;
  const inspect = (map: ObservatoryMap) =>
    new Set(
      inspectObservatoryMap(map, assets, tile).issues.map((i) =>
        [i.message, i.roomId, i.objectId].join('|')
      )
    );
  let existing = inspect(floor());
  // Try distinct compatible alternatives in preference order. Only
  // commit the complete accepted proposal as one undoable draft change.
  for (const setup of pool) {
    if (placed.length >= limit || checks >= 48) break;
    const map = floor();
    const visible = map.objects
      .filter((o) => o.roomId === room.id && (o.render?.depth ?? 18) > 2)
      .map((o) => observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile));
    const occupied = new Set<string>(map.agents.map((a) => key(a.position)));
    for (const o of map.objects) {
      if (isObservatorySeat(o)) occupied.add(key(observatorySeatContact(o, assets, tile).point));
      if (!o.blocksMovement) continue;
      const rect = objectCollisionGridRect(o, assets);
      for (let i = 0; i < rect.width; i++)
        for (let j = 0; j < rect.height; j++) occupied.add(key({ x: rect.x + i, y: rect.y + j }));
    }
    for (const f of map.stairs ?? []) {
      occupied.add(key(f.entry));
      occupied.add(key(f.exit));
      for (let x = f.x; x < f.x + f.width; x++) occupied.add(key({ x, y: f.y }));
    }
    const spots = [];
    const b = room.bounds;
    for (let y = b.y; y + setup.height <= b.y + b.height; y++)
      for (let x = b.x + 1; x + setup.width <= b.x + b.width - 1; x++) {
        const objects = placeParts(setup, { x, y }, tile).map((o) => ({ ...o, roomId: room.id }));
        const cells: Point[] = [];
        for (const o of objects) {
          if (isObservatorySeat(o)) cells.push(observatorySeatContact(o, assets, tile).point);
          else if (o.blocksMovement) {
            const rect = objectCollisionGridRect(o, assets);
            for (let i = 0; i < rect.width; i++)
              for (let j = 0; j < rect.height; j++) cells.push({ x: rect.x + i, y: rect.y + j });
          }
        }
        if (
          cells.some(
            (p) =>
              occupied.has(key(p)) ||
              p.x < interior.minX ||
              p.x > interior.maxX ||
              p.y < interior.minY ||
              p.y > interior.maxY ||
              isObservatoryRoomTransitionPoint(room, p)
          )
        )
          continue;
        // Test the complete silhouette separately from the floor footprint.
        // A 1-tile printer can otherwise cover a monitor on the row behind it.
        if (
          objects.some((o) => {
            if ((o.render?.depth ?? 18) <= 2) return false;
            const v = observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile);
            return visible.some(
              (w) =>
                v.x < w.x + w.width + 2 &&
                w.x < v.x + v.width + 2 &&
                v.y < w.y + w.height + 2 &&
                w.y < v.y + v.height + 2
            );
          })
        )
          continue;
        const centre =
          Math.abs(x + (setup.width - b.width) / 2 - b.x) +
          Math.abs(y + (setup.height - b.height) / 2 - b.y);
        const gap = cells.flatMap(neighbours).filter((p) => occupied.has(key(p))).length;
        // Keep tall fixtures by the rear wall and vary the centres of islands.
        const back = objects.some(
          (o) => o.render?.depth === 12 || o.runtime?.role === 'pantry-fridge'
        );
        const wallDistance = Math.min(x - b.x - 1, b.x + b.width - 1 - x - setup.width, y - b.y);
        const score =
          gap * 5 + (back ? y - b.y : setup.group === 'Storage' ? wallDistance * 2 : centre);
        spots.push({ score, objects });
      }
    for (const { objects } of spots.sort((a, b) => a.score - b.score)) {
      if (checks >= 48) break;
      if (assemblyPlacementIssue(map, objects)) continue;
      const result = placeOfficeAssembly(draft, mapId, objects, room.id);
      if (!result.changed) continue;
      checks++;
      const candidate = result.layout.world.maps.find((m) => m.id === mapId)!;
      if (
        candidate.agents.some(
          (a) =>
            !isObservatoryGridWalkable(candidate, a.position, assets) &&
            isObservatoryGridWalkable(map, a.position, assets)
        )
      )
        continue;
      const issues = inspect(candidate);
      if ([...issues].some((id) => !existing.has(id))) continue;
      const after = aisles(candidate, assets, tile);
      if (!preserved(before, after)) continue;
      draft = result.layout;
      existing = issues;
      before = after;
      placed.push(setup);
      break;
    }
  }
  return { layout: draft, placed };
}
