import { captureSetup, type AssetIndex } from '../engine/world/setupCapture';
import { placeParts, type FurnitureSetup } from '../engine/world/furnitureCombinations';
import { placeOfficeAssembly, observatoryObjectGroup } from '../engine/world/officeAssemblies';
import type {
  ObservatoryMap as Floor,
  ObservatoryRoom as Room,
  ObservatoryObject as Piece,
} from '../engine/world/layoutTypes';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { inspectBuilding, type Report } from './inspect';
import { regression } from './repair';
import { isObservatorySeat } from '../engine/rendering/agentBehaviorTargets';

export function assignRole(o: Piece, role: string): Piece {
  const updated = { ...o, runtime: { ...o.runtime, role: role || undefined } };
  if (role === 'workstation') {
    delete updated.runtime.targetObjectId;
    updated.blocksMovement = true;
  }
  if (isObservatorySeat(updated)) updated.blocksMovement = false;
  return updated;
}

export function design(
  parts: Piece[],
  assets: AssetIndex,
  tile: number,
  label: string,
  purpose: string
) {
  const byId = new Map(parts.map((p) => [p.id, p]));
  for (const part of parts) {
    const seen = new Set<string>();
    let cursor: Piece | undefined = part;
    while (cursor) {
      if (seen.has(cursor.id)) throw Error('Attachments cannot form a loop.');
      seen.add(cursor.id);
      cursor = byId.get(cursor.runtime?.targetObjectId ?? '');
    }
  }
  return captureSetup(parts, assets, {
    tileSize: tile,
    id: 'saved:' + crypto.randomUUID(),
    group: 'Saved',
    label,
    purpose,
  });
}

export type Template = {
  collection: string;
  setup: FurnitureSetup;
  margin: { x: number; y: number };
  groups: number[];
  width: number;
  height: number;
};

export function captureRoom(
  map: Floor,
  room: Room,
  assets: AssetIndex,
  tile: number,
  collection: string,
  label: string
): Template {
  const pieces = map.objects.filter((o) => o.roomId === room.id);
  if (!pieces.length) throw Error('Choose a furnished room.');
  const setup = design(pieces, assets, tile, label, room.name);
  const { x, y, width, height } = room.bounds;
  const margin = {
    x: Math.min(...pieces.map((o) => o.position.x)) - x,
    y: Math.min(...pieces.map((o) => o.position.y)) - y,
  };
  // Save group indices rather than source IDs. Copying a whole room should
  // still let the user move one table with just its own chairs.
  const ids = new Map<string, number>();
  for (const o of pieces)
    if (!ids.has(o.id)) {
      const group = ids.size;
      for (const part of observatoryObjectGroup(map, o.id)) ids.set(part.id, group);
    }
  return {
    collection: collection.trim() || 'My rooms',
    setup,
    margin,
    width,
    height,
    groups: pieces.map((p) => ids.get(p.id)!),
  };
}
export function applyRoom(
  before: Report,
  index: number,
  roomId: string,
  entry: Template,
  assets: AssetIndex
) {
  const { layout, tile } = before,
    map = layout.world.maps[index];
  const room = map.rooms.find((r) => r.id === roomId);
  if (!room) throw Error('Choose a destination room.');
  if (map.objects.some((o) => o.roomId === roomId))
    throw Error('Choose an empty room. Existing furniture will be kept.');
  const b = room.bounds;
  const pieces = placeParts(
    entry.setup,
    { x: b.x + entry.margin.x, y: b.y + entry.margin.y },
    tile
  );
  pieces.forEach((o, i) => {
    o.runtime = { ...o.runtime, setupId: 'group:' + entry.groups[i] };
  });
  const edit = placeOfficeAssembly(layout, map.id, pieces, roomId);
  if (!edit.changed) throw Error(edit.message);
  const checked = validateObservatoryLayout(edit.layout);
  if (!checked.layout) throw Error(checked.issues[0]?.reason ?? 'Invalid layout.');
  const after = inspectBuilding(edit.layout, assets);
  const problem = regression(before, after);
  if (problem) throw Error(problem);
  return after;
}
