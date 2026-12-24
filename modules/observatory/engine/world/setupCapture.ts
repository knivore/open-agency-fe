import { assetActions } from '../assets/furnitureInteractions';
import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import { observatoryObjectGroup } from './officeAssemblies';
import type { FurnitureSetup, Part } from './furnitureCombinations';
import type { ObservatoryMap, ObservatoryObject } from './layoutTypes';
import {
  isObservatorySeat,
  objectCollisionGridRect,
  observatorySeatContact,
} from '../rendering/agentBehaviorTargets';

export type AssetIndex = Map<string, ObservatoryAssetDefinition>;

// Treat a complete linked surface as a unit when collecting e.g. desks and
// cabinets. Overlapping selections must never duplicate a chair or trim.
export function expandSelection(map: ObservatoryMap, ids: string[]) {
  const chosen = new Set(ids.flatMap((id) => observatoryObjectGroup(map, id)));
  return map.objects.filter((o) => chosen.has(o));
}

export function captureSetup(
  objects: ObservatoryObject[],
  assets: AssetIndex,
  meta: Pick<FurnitureSetup, 'id' | 'label' | 'purpose' | 'group' | 'tileSize'>
): FurnitureSetup {
  if (!objects.length || new Set(objects.map((o) => o.roomId)).size !== 1)
    throw Error('Choose pieces from a single room.');
  if (!meta.label.trim() || !Number.isFinite(meta.tileSize) || meta.tileSize <= 0)
    throw Error('This setup needs a name and a valid grid.');
  const x = Math.min(...objects.map((o) => o.position.x)),
    y = Math.min(...objects.map((o) => o.position.y));
  const byId = new Map(objects.map((o, i) => [o.id, { part: 'part:' + i, o }]));
  if (byId.size !== objects.length) throw Error('Duplicate furniture in selection.');
  const labels = new Set<string>();
  const parts = objects.map((o): Part => {
    const asset = assets.get(o.assetId);
    if (!asset) throw Error('Missing furniture in this pack.');
    const role = o.runtime?.role;
    const target = o.runtime?.targetObjectId;
    const parent = target ? byId.get(target) : undefined;
    if (target && !parent) throw Error('Include the parent of each chair and prop.');
    let seatFacing: Part['seatFacing'];
    if (isObservatorySeat(o)) {
      if (parent) {
        const p = observatorySeatContact(o, assets, meta.tileSize).point;
        const table = objectCollisionGridRect(parent.o, assets);
        seatFacing =
          p.x < table.x
            ? 'right'
            : p.x >= table.x + table.width
              ? 'left'
              : p.y < table.y
                ? 'down'
                : 'up';
      } else seatFacing = 'down';
    }
    const actions = assetActions(asset, role);
    actions.forEach((action) => labels.add(action.label));
    // Only carry placement and interaction metadata. Workflow IDs, runtime
    // logs, agents and personal assignments must never enter a saved pack.
    return {
      id: byId.get(o.id)!.part,
      assetId: o.assetId,
      position: { x: o.position.x - x, y: o.position.y - y },
      size: o.size && { ...o.size },
      render: o.render && structuredClone(o.render),
      blocksMovement: o.blocksMovement,
      runtime: { role, targetObjectId: parent?.part },
      seatFacing,
      actionIds: actions.map((a) => a.id),
    };
  });
  const width = Math.max(...parts.map((o) => o.position.x + (o.size?.width ?? 1)));
  const height = Math.max(...parts.map((o) => o.position.y + (o.size?.height ?? 1)));
  return {
    ...meta,
    label: meta.label.trim(),
    purpose: meta.purpose.trim(),
    width,
    height,
    parts,
    actions: [...labels],
  };
}

// Rebuild cached actions from the current pack on load. Ignore invalid or
// unavailable entries individually so one missing sprite cannot hide the rest.
export function loadSetups(raw: string | null, assets: AssetIndex): FurnitureSetup[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw Error('Invalid setup library.');
  return parsed.flatMap((s) => {
    try {
      if (
        !s.id?.startsWith('saved:') ||
        !Array.isArray(s.parts) ||
        !s.parts.every(
          (p: Part) => Number.isInteger(p.position.x) && Number.isInteger(p.position.y)
        )
      )
        return [];
      return [
        captureSetup(s.parts, assets, {
          id: s.id,
          group: 'Saved',
          label: s.label,
          purpose: s.purpose,
          tileSize: s.tileSize,
        }),
      ];
    } catch {
      return [];
    }
  });
}
