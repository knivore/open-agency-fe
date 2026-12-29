import { rectInRoom, pointInRoom } from './roomShape';
import { instantiateCombination, type CombinationId } from './furnitureCombinations';
import { deskEquipment } from './officeDisplays';
import { assetActions } from '../assets/furnitureInteractions';
import { getObservatoryFullModuleAssetRegistry } from '../assets/moduleFullAssetRegistry';
import {
  isObservatoryGridWalkable,
  isObservatorySeat,
  observatorySeatContact,
} from '../rendering/agentBehaviorTargets';
import { isCollisionSafeRect } from '../../generation/proceduralLayoutRules';
import { cloneObservatoryLayout, type ObservatoryLayoutEditResult } from './layoutEditing';
import type { ObservatoryLayoutDocument, ObservatoryMap, ObservatoryObject } from './layoutTypes';
import type { ObservatoryGridPoint } from './grid';
import {
  observatoryAssetPlacement,
  observatoryObjectVisibleBounds,
  scaleObservatoryObject,
} from './objectGeometry';
import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';

export const officePresetOptions = [
  { id: 'desktop', label: 'Desktop workstation' },
  { id: 'laptop', label: 'Laptop workstation' },
  { id: 'dual', label: 'Dual-monitor workstation' },
  { id: 'meeting', label: 'Four-seat meeting table' },
  { id: 'lab', label: 'Engineering workbench' },
] as const;
export type OfficePresetId = (typeof officePresetOptions)[number]['id'] | CombinationId;
function isCombination(preset: OfficePresetId): preset is CombinationId {
  return preset.startsWith('combination:');
}
export type OfficePresetStyle = 'beige' | 'white';
export type OfficeSeatSide = 'above' | 'below';
const prefix = 'furniture:1-modern-office-singles-48x48:';
// Hover previews and duplicate searches can test many placements per frame.
// The asset pack is static for the lifetime of this module.
let officeAssets: Map<string, ObservatoryAssetDefinition> | undefined;
function getOfficeAssets() {
  return (officeAssets ??= new Map(
    getObservatoryFullModuleAssetRegistry().assets.map((asset) => [asset.id, asset])
  ));
}

// These exports split along a horizontal seam. The cap overlaps the unfinished
// top of the front, leaving the apron and both feet in the same floor cell.
const cappedTables = [
  ['modern-office-small-beige-desk-front', 'modern-office-small-beige-tabletop'],
  ['modern-office-small-beige-platform-front', 'modern-office-small-beige-platform-side'],
  ['modern-office-beige-table-square', 'modern-office-small-beige-platform'],
  ['modern-office-small-gray-desk-front', 'modern-office-small-gray-platform'],
  ['modern-office-small-tan-desk-front', 'modern-office-small-tan-platform'],
  ['modern-office-small-white-desk-front', 'modern-office-small-white-platform'],
  ['modern-office-low-wood-service-counter', 'modern-office-wood-drawer-cabinet-wide'],
  ['modern-office-small-tan-service-desk', 'small-wood-table-top'],
  ['modern-office-beige-platform-front', 'modern-office-small-beige-platform'],
  ['modern-office-gray-platform-front', 'modern-office-small-gray-cabinet-front'],
  ['modern-office-white-platform-front', 'modern-office-small-white-cabinet-front'],
  ['modern-office-tan-platform-front', 'modern-office-small-tan-platform'],
  // The two corner families have their open end on opposite sides.
  ['modern-office-beige-platform-corner-tall', 'modern-office-small-beige-tabletop'],
  ['modern-office-beige-platform-corner', 'modern-office-small-beige-platform'],
  ['modern-office-gray-platform-corner', 'modern-office-small-gray-platform'],
  ['modern-office-tan-platform-corner', 'modern-office-small-tan-platform'],
  ['modern-office-white-platform-corner', 'modern-office-small-white-platform'],
  ['modern-office-corner-beige-desk-front', 'modern-office-small-beige-tabletop', 48],
  ['modern-office-corner-beige-table-front', 'modern-office-small-beige-platform', 48],
  ['modern-office-corner-gray-desk-front', 'modern-office-small-gray-platform', 48],
  ['modern-office-corner-tan-desk-front', 'modern-office-small-tan-platform', 48],
  ['modern-office-corner-white-desk-front', 'modern-office-small-white-platform', 48],
] as const;

function cappedTableAssembly(
  selected: ObservatoryAssetDefinition,
  point: ObservatoryGridPoint,
  assets: Map<string, ObservatoryAssetDefinition>,
  tileSize: number
): ObservatoryObject[] | null {
  // A loose cap defaults to the first matching straight front.
  const pair = cappedTables.find(
    ([front, cap]) => selected.id === prefix + front || selected.id === prefix + cap
  );
  if (!pair) return null;
  const front = assets.get(prefix + pair[0]);
  const cap = assets.get(prefix + pair[1]);
  if (!front?.sourceCrop || !cap?.sourceCrop) return null;
  const base = observatoryAssetPlacement(front, tileSize);
  const top = observatoryAssetPlacement(cap, tileSize);
  // Service counters have a shorter front and a deep modular top. Expose just
  // the top 27 pixels up to the apron so their legs remain visible.
  const frontY = Math.max(0, 48 - front.sourceCrop.height);
  const root = {
    ...base,
    id: 'preview:asset',
    assetId: front.id,
    position: point,
    blocksMovement: true,
    render: {
      ...base.render,
      offsetPx: { x: -front.sourceCrop.x, y: frontY - front.sourceCrop.y },
    },
  };
  return [
    root,
    {
      ...top,
      id: root.id + ':top-finish',
      assetId: cap.id,
      position: { ...point },
      blocksMovement: false,
      render: {
        ...top.render,
        sourceCrop: { ...cap.sourceCrop, height: Math.min(27, cap.sourceCrop.height) },
        offsetPx: { x: (pair[2] ?? 0) - cap.sourceCrop.x, y: -cap.sourceCrop.y },
        depth: (base.render.depth ?? 18) + 0.01,
      },
      runtime: { role: 'surface-trim', targetObjectId: root.id },
    },
  ];
}

export function createOfficeAssetAssembly(
  asset: ObservatoryAssetDefinition,
  point: ObservatoryGridPoint,
  assets: Map<string, ObservatoryAssetDefinition>,
  tileSize = 48
): ObservatoryObject[] {
  const table = cappedTableAssembly(asset, point, assets, tileSize);
  if (table) return table;
  const object: ObservatoryObject = {
    ...observatoryAssetPlacement(asset, tileSize),
    id: 'preview:asset',
    assetId: asset.id,
    position: point,
  };
  const finish = completeOfficeDeskFront(object, assets, tileSize);
  return finish ? [object, finish] : [object];
}

// A loose mug or phone dropped onto a table should travel with it and use
// that table's seats, just like props captured in the published combinations.
export function attachOfficeAccessory(
  part: ObservatoryObject,
  map: ObservatoryMap,
  assets: Map<string, ObservatoryAssetDefinition>
) {
  if (part.blocksMovement !== false || part.runtime?.targetObjectId) return part;
  const asset = assets.get(part.assetId);
  const prop = asset && assetActions(asset).some((a) => a.contact === 'prop');
  const parent = map.objects.find((o) => {
    if (o.runtime?.targetObjectId) return false;
    const x = part.position.x - o.position.x;
    const y = part.position.y - o.position.y;
    if (x < 0 || y < 0 || x >= (o.size?.width ?? 1) || y >= (o.size?.height ?? 1)) return false;
    if (o.runtime?.role === 'workstation') return true;
    const base = assets.get(o.assetId);
    return (
      prop &&
      base &&
      o.blocksMovement !== false &&
      assetActions(base, o.runtime?.role).some((a) => a.contact === 'surface')
    );
  });
  return parent ? { ...part, runtime: { ...part.runtime, targetObjectId: parent.id } } : part;
}

export function completeOfficeDeskFront(
  desk: ObservatoryObject,
  assets: Map<string, ObservatoryAssetDefinition>,
  tileSize = 48
): ObservatoryObject | null {
  const finishes: Record<string, string> = {
    'modern-office-wide-beige-desk-front': 'modern-office-wide-beige-platform-with-drawer',
    'modern-office-wide-beige-table-front': 'modern-office-wide-beige-platform-front',
    'modern-office-wide-white-desk-front': 'modern-office-wide-white-platform-front',
    'modern-office-wide-gray-desk-front': 'modern-office-wide-gray-platform-front',
    'modern-office-wide-tan-desk-front': 'modern-office-wide-tan-platform-front',
  };
  const name = desk.assetId.replace(prefix, '');
  const reversePair = Object.entries(finishes).find(([, right]) => right === name);
  const finishId = finishes[name] ?? reversePair?.[0];
  const completingRightHalf = !reversePair;
  const asset = finishId ? assets.get(prefix + finishId) : undefined;
  if (!asset?.sourceCrop) return null;
  const crop = asset.sourceCrop;
  const visible = observatoryObjectVisibleBounds(desk, assets.get(desk.assetId), tileSize);
  const scale = visible.width / 96;
  // The right half includes its own tabletop edge at source row 39. Cropping
  // only the bottom 12 rows leaves the original unfinished top visible above
  // it, creating a stepped apron. Use the entire matching half below equipment.
  const sourceCrop = {
    x: crop.x + (completingRightHalf ? crop.width - 48 : 0),
    y: crop.y,
    width: 48,
    height: crop.height,
  };
  return {
    id: `${desk.id}:front-finish`,
    assetId: asset.id,
    roomId: desk.roomId,
    position: { ...desk.position },
    size: { width: 1, height: 1 },
    blocksMovement: false,
    render: {
      sourceCrop,
      sizePx: { width: (asset.width ?? 96) * scale, height: (asset.height ?? 144) * scale },
      offsetPx: {
        x:
          visible.x +
          (completingRightHalf ? visible.width - 48 * scale : 0) -
          desk.position.x * tileSize -
          sourceCrop.x * scale,
        y: visible.y - desk.position.y * tileSize - sourceCrop.y * scale,
      },
      depth: (desk.render?.depth ?? 18) + 0.01,
    },
    runtime: { role: 'surface-trim', targetObjectId: desk.id },
  };
}

export function createOfficePreset(
  preset: OfficePresetId,
  style: OfficePresetStyle,
  point: ObservatoryGridPoint,
  tileSize = 48,
  seatSide: OfficeSeatSide = 'above'
): ObservatoryObject[] {
  if (isCombination(preset)) return instantiateCombination(preset, point, tileSize);
  const assets = getOfficeAssets();
  const parts: ObservatoryObject[] = [];
  const add = (
    name: string,
    dx: number,
    dy: number,
    px = 0,
    py = 0,
    root = false,
    seat = false,
    scale = 1
  ) => {
    const assetId = name.startsWith('decor:') ? name : prefix + name;
    const asset = assets.get(assetId);
    if (!asset) throw new Error(`Preset asset missing: ${name}`);
    const placement = observatoryAssetPlacement(asset, tileSize);
    const part: ObservatoryObject = {
      ...placement,
      id: `preset:part-${parts.length}`,
      assetId: asset.id,
      position: { x: point.x + dx, y: point.y + dy },
      ...(seat ? { size: { width: 1, height: 1 } } : {}),
      blocksMovement: root,
      render: {
        ...placement.render,
        depth: root ? 18 : seat ? 24 : 26,
        offsetPx: {
          x: (placement.render.offsetPx?.x ?? 0) + px,
          y: (placement.render.offsetPx?.y ?? 0) + py,
        },
      },
      runtime: root
        ? { role: preset === 'meeting' ? 'planning-surface' : 'workstation' }
        : {
            targetObjectId: 'preset:part-0',
            ...(seat ? { role: preset === 'meeting' ? 'meeting-seat' : 'workstation-seat' } : {}),
          },
    };
    parts.push(
      scale === 1 ? part : { ...part, ...scaleObservatoryObject(part, asset, scale, tileSize) }
    );
  };
  if (preset === 'meeting') {
    // Center the 66px top in its 96px footprint so both sets of chair feet
    // land outside the table. The chair back rises above its walkable tile.
    add('large-wood-table-vertical', 0, 0, 15, 0, true);
    add('paper-stack-angled', 0, 0, 22, 16, false, false, 0.55);
    add('single-paper-sheet-angled', 0, 0, 52, 72, false, false, 0.67);
    for (const y of [0, 2]) {
      const top = y === 0 ? -24 : -48;
      add('modern-office-gray-office-chair-side-right', -1, y, 21, top, false, true);
      add('modern-office-gray-office-chair-side-left', 2, y, -9, top, false, true);
    }
  } else {
    const finish = preset === 'lab' ? 'gray' : style;
    add(`modern-office-wide-${finish}-desk-front`, 0, 0, 0, 0, true);
    // These offsets refer to visible pixels after trimming export padding. The
    // first 39px are usable desk surface. Leave a rim on both sides of the
    // keyboard and anchor each screen by its stand, even on the dual console.
    if (seatSide === 'below') {
      for (const item of deskEquipment[preset === 'lab' ? 'dual' : preset]) {
        add(item.name, 0, 0, item.x, item.y, false, false, item.scale);
      }
      const rows = parts[0].size!.height;
      add('decor:chair-rear', 0, rows, 24, 60 - rows * tileSize, false, true);
    } else {
      if (preset === 'desktop') {
        add('decor:monitor-rear', 0, 0, 28, 15, false, false, 5 / 6);
        add('low-keyboard-dark', 0, 0, 32, 3, false, false, 2 / 3);
      } else if (preset === 'laptop') add('decor:laptop-rear', 0, 0, 29, 4, false, false, 0.9);
      else add('decor:dual-monitor-rear', 0, 0, 10, 4, false, false, 0.9);
      // Tuck the casters under the desktop and leave the cushion exposed.
      const inset = 15;
      add('modern-office-gray-office-chair-back', 0, -1, 24, tileSize - 69 + inset, false, true);
      const chair = parts[parts.length - 1];
      chair.render = { ...chair.render, depth: 17, seatInsetPx: inset };
    }
  }
  const finish = completeOfficeDeskFront(parts[0], assets, tileSize);
  if (finish) parts.push(finish);
  return parts;
}

export function observatoryObjectGroup(
  map: ObservatoryMap,
  objectId: string,
  wholeSetup = true
): ObservatoryObject[] {
  const selected = map.objects.find((object) => object.id === objectId);
  if (!selected) return [];
  if (!wholeSetup) return [selected];
  let root = selected;
  const seen = new Set([root.id]);
  // Existing layouts already link seats and tabletop props to their workstation.
  // Follow those links instead of adding an incompatible editor-only schema.
  while (root.runtime?.targetObjectId) {
    const parent = map.objects.find((object) => object.id === root.runtime?.targetObjectId);
    if (!parent || seen.has(parent.id)) break;
    seen.add(parent.id);
    root = parent;
  }
  const setup = root.runtime?.setupId;
  const ids = new Set(
    setup ? map.objects.filter((o) => o.runtime?.setupId === setup).map((o) => o.id) : [root.id]
  );
  let previousSize = 0;
  while (previousSize !== ids.size) {
    previousSize = ids.size;
    map.objects.forEach((object) => {
      if (object.runtime?.targetObjectId && ids.has(object.runtime.targetObjectId))
        ids.add(object.id);
    });
  }
  return map.objects.filter((object) => ids.has(object.id));
}

export function assemblyPlacementIssue(
  map: ObservatoryMap,
  objects: ObservatoryObject[],
  ignoredIds: string[] = []
): string | null {
  const occupied = map.objects.filter((object) => !ignoredIds.includes(object.id));
  for (const object of objects) {
    const size = object.size ?? { width: 1, height: 1 };
    const { x, y } = object.position;
    if (x < 0 || y < 0 || x + size.width > map.size.width || y + size.height > map.size.height)
      return 'The whole setup must fit inside this floor.';
    const room = map.rooms.find((candidate) => candidate.id === object.roomId);
    if (room && !rectInRoom({ x, y, ...size }, room))
      return `The whole setup must fit inside ${room.name}.`;
    if (object.blocksMovement !== false) {
      // Batch duplication probes many offsets. Reject an occupied tile directly
      // instead of searching the entire floor for a replacement for every part.
      if (!isCollisionSafeRect({ x, y, ...size }, { ...map, objects: occupied }))
        return 'Furniture overlaps a wall, doorway, or another blocking object.';
    }
    occupied.push(object);
  }
  // A chair remains passable, so the blocking-rectangle check alone can miss
  // a new desk covering someone else's chair or a new seat inside a wall.
  const seats = occupied.filter(isObservatorySeat);
  if (
    seats.length &&
    map.rooms.length &&
    objects.some((o) => o.blocksMovement || isObservatorySeat(o))
  ) {
    const inserted = new Set(objects);
    const assets = getOfficeAssets();
    const proposed = { ...map, objects: occupied };
    const contacts = new Set<string>();
    for (const seat of seats) {
      const point = observatorySeatContact(seat, assets).point;
      const key = `${point.x},${point.y}`;
      if (inserted.has(seat) && contacts.has(key)) return 'Two chairs cannot share a seat tile.';
      contacts.add(key);
      if (
        (inserted.has(seat) || isObservatoryGridWalkable(map, point, assets)) &&
        !isObservatoryGridWalkable(proposed, point, assets)
      )
        return 'Leave the chair tile clear of walls and furniture.';
    }
  }
  return null;
}

function result(
  layout: ObservatoryLayoutDocument,
  message: string,
  changed: boolean,
  selectedObjectId?: string
): ObservatoryLayoutEditResult {
  if (changed)
    layout.metadata = { ...layout.metadata, status: 'draft', updatedAt: new Date().toISOString() };
  return {
    layout,
    changed,
    message,
    selectedObjectId,
    issues: changed ? [] : [{ path: 'objects', reason: message }],
  };
}

function copyWithIds(map: ObservatoryMap, objects: ObservatoryObject[]) {
  const used = new Set(map.objects.map((object) => object.id));
  const setups = new Set(map.objects.map((o) => o.runtime?.setupId));
  const ids = new Map<string, string>();
  const idPrefix = `object:setup-${map.id.replace(/:/g, '-')}-`;
  let sequence = 1;
  objects.forEach((object) => {
    while (used.has(`${idPrefix}${sequence}`) || setups.has(`${idPrefix}${sequence}`)) sequence++;
    const id = `${idPrefix}${sequence++}`;
    used.add(id);
    ids.set(object.id, id);
  });
  // A batch can contain several independently linked setups. Do not merge
  // them into one setup just because they were duplicated together.
  const copiedSetupIds = new Map<string, string>();
  for (const object of objects) {
    const setup = object.runtime?.setupId;
    if (setup && !copiedSetupIds.has(setup)) copiedSetupIds.set(setup, ids.get(object.id)!);
  }
  return objects.map((object) => ({
    ...object,
    id: ids.get(object.id)!,
    runtime: object.runtime
      ? {
          ...object.runtime,
          ...(object.runtime.setupId
            ? { setupId: copiedSetupIds.get(object.runtime.setupId) }
            : {}),
          ...(object.runtime.targetObjectId
            ? {
                targetObjectId:
                  ids.get(object.runtime.targetObjectId) ?? object.runtime.targetObjectId,
              }
            : {}),
        }
      : undefined,
  }));
}

export function placeOfficeAssembly(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  objects: ObservatoryObject[],
  roomId?: string
): ObservatoryLayoutEditResult {
  const next = cloneObservatoryLayout(layout);
  const map = next.world.maps.find((candidate) => candidate.id === mapId);
  if (!map) return result(layout, 'Floor not found.', false);
  const placed = copyWithIds(
    map,
    objects.map((object) => ({ ...object, roomId: roomId ?? object.roomId }))
  );
  const issue = assemblyPlacementIssue(map, placed);
  if (issue) return result(layout, issue, false);
  map.objects.push(...placed);
  return result(next, `Placed ${placed.length} parts together.`, true, placed[0]?.id);
}

export function selectedOfficeObjects(map: ObservatoryMap, ids: string[], wholeSetup: boolean) {
  // Overlapping selections (e.g. a desk and its lamp) count only once.
  return Array.from(new Set(ids.flatMap((id) => observatoryObjectGroup(map, id, wholeSetup))));
}

export function rotateOfficeArtwork(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  ids: string[]
): ObservatoryLayoutEditResult {
  const next = cloneObservatoryLayout(layout);
  const map = next.world.maps.find((candidate) => candidate.id === mapId);
  const targets = map?.objects.filter((object) => ids.includes(object.id));
  if (!targets?.length) return result(layout, 'Select an item to rotate.', false);
  for (const object of targets) {
    const turns = object.render?.quarterTurns ?? 0;
    object.render = { ...object.render, quarterTurns: ([1, 2, 3, 0] as const)[turns] };
  }
  return result(
    next,
    'Rotated artwork 90° clockwise. Collision tiles are unchanged.',
    true,
    ids[0]
  );
}

export function moveOfficeAssembly(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  objectId: string,
  point: ObservatoryGridPoint,
  wholeSetup = true,
  additionalIds: string[] = []
): ObservatoryLayoutEditResult {
  const next = cloneObservatoryLayout(layout);
  const map = next.world.maps.find((candidate) => candidate.id === mapId);
  const selected = map?.objects.find((object) => object.id === objectId);
  if (!map || !selected) return result(layout, 'Object not found on this floor.', false);
  const selection = [objectId, ...additionalIds];
  const group = selectedOfficeObjects(map, selection, wholeSetup);
  const moved = group.map((object) => ({
    ...object,
    position: {
      x: object.position.x + point.x - selected.position.x,
      y: object.position.y + point.y - selected.position.y,
    },
  }));
  const replacements = new Map(moved.map((object) => [object.id, object]));
  if (wholeSetup)
    for (const selectedId of selection) {
      const parts = observatoryObjectGroup(map, selectedId);
      const ids = new Set(parts.map((object) => object.id));
      const root =
        parts.find(
          (object) => !object.runtime?.targetObjectId || !ids.has(object.runtime.targetObjectId)
        ) ?? parts[0];
      if (!root) continue;
      const position = replacements.get(root.id)!.position;
      const room = map.rooms.find((candidate) =>
        pointInRoom(position, candidate)
      );
      parts.forEach((object) => {
        replacements.get(object.id)!.roomId = room?.id;
      });
    }
  const issue = assemblyPlacementIssue(
    map,
    moved,
    group.map((object) => object.id)
  );
  if (issue) return result(layout, issue, false);
  map.objects = map.objects.map((object) => replacements.get(object.id) ?? object);
  return result(
    next,
    `Moved ${group.length} part${group.length === 1 ? '' : 's'}.`,
    true,
    objectId
  );
}

export function duplicateOfficeAssembly(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  objectId: string,
  wholeSetup = true,
  additionalIds: string[] = [],
  canCopy?: (parts: ObservatoryObject[]) => boolean
): ObservatoryLayoutEditResult {
  const map = layout.world.maps.find((candidate) => candidate.id === mapId);
  if (!map) return result(layout, 'Floor not found.', false);
  const group = selectedOfficeObjects(map, [objectId, ...additionalIds], wholeSetup);
  if (!group.length) return result(layout, 'Select an item to duplicate.', false);
  // A copied desk keeps its own equipment, never the original's active work.
  const copies = group.map(object => {
    if (!object.runtime) return object;
    const runtime = { ...object.runtime };
    delete runtime.workflowId;
    delete runtime.runId;
    delete runtime.assignedWorkflows;
    delete runtime.logs;
    delete runtime.recentEvents;
    return { ...object, runtime };
  });
  const offsets: ObservatoryGridPoint[] = [];
  for (let y = -map.size.height; y < map.size.height; y++)
    for (let x = -map.size.width; x < map.size.width; x++) if (x || y) offsets.push({ x, y });
  offsets.sort((a, b) => Math.abs(a.x) + Math.abs(a.y) - Math.abs(b.x) - Math.abs(b.y));
  for (const delta of offsets) {
    const placed = copies.map((object) => ({
      ...object,
      position: { x: object.position.x + delta.x, y: object.position.y + delta.y },
    }));
    if (canCopy ? canCopy(placed) : !assemblyPlacementIssue(map, placed))
      return placeOfficeAssembly(layout, mapId, placed);
  }
  return result(
    layout,
    'No room for the complete setup. Move furniture or choose another room.',
    false
  );
}

export function deleteOfficeAssembly(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  objectId: string,
  wholeSetup = true,
  additionalIds: string[] = []
): ObservatoryLayoutEditResult {
  const next = cloneObservatoryLayout(layout);
  const map = next.world.maps.find((candidate) => candidate.id === mapId);
  if (!map) return result(layout, 'Floor not found.', false);
  const ids = new Set(
    selectedOfficeObjects(map, [objectId, ...additionalIds], wholeSetup).map((object) => object.id)
  );
  if (!ids.size) return result(layout, 'Object not found.', false);
  map.objects = map.objects.filter((object) => !ids.has(object.id));
  // Agents and surviving props must never retain a deleted interaction target.
  for (const object of [...map.objects, ...map.agents])
    if (object.runtime?.targetObjectId && ids.has(object.runtime.targetObjectId))
      delete object.runtime.targetObjectId;
  return result(next, `Deleted ${ids.size} parts.`, true);
}
