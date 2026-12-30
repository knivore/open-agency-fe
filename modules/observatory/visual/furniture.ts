import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import { assetActions } from '../engine/assets/furnitureInteractions';
import {
  completeOfficeDeskFront,
  createOfficeAssetAssembly,
} from '../engine/world/officeAssemblies';
import {
  observatoryAssetSourceSize,
  observatoryObjectVisibleBounds,
} from '../engine/world/objectGeometry';
import type { ObservatoryObject as Part } from '../engine/world/layoutTypes';
import { furnitureGroups } from '../engine/world/furnitureCombinations';
import { extraSetups, fixtures, toppings } from './matrix';

export type Finding = {
  code: string;
  message: string;
  objectId?: string;
  roomId?: string;
  severity: 'error' | 'warning';
};
const assets = getOfficeAssets();
export const setups = [...furnitureGroups.flatMap((g) => g.options), ...extraSetups];
// Some displays have no interaction tag. Derive their need for a support
// from the authored setups so new equipment needs no asset-name allowlist.
const accessories = new Set<string>();
const standalone = new Set<string>();
for (const setup of setups) {
  for (const part of setup.parts) {
    if (part.blocksMovement || part.runtime?.role) continue;
    (part.runtime?.targetObjectId ? accessories : standalone).add(part.assetId);
  }
}
for (const id of standalone) accessories.delete(id);

const trim = (o: Part) => o.runtime?.role === 'surface-trim';
const edges = ['x', 'y', 'width', 'height'] as const;
export const bounds = (o: Part, tile: number) =>
  observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile);

// A shared base (e.g. drawers) can support several different fixture recipes.
// Resolve the variant from the attached layers, never from the label alone.
const variants = new Map<string, (typeof fixtures)[number][]>();
for (const f of fixtures) {
  const key = f.layers[0].assetId;
  variants.set(key, [...(variants.get(key) ?? []), f]);
}
function recipe(root: Part, children: Part[], tile: number) {
  const source = assets.get(root.assetId)!;
  const candidates = variants.get(root.assetId);
  const linked = children
    .filter(trim)
    .map((p) => p.assetId)
    .sort();
  const best = candidates?.find((f) => {
    const ids = f.layers
      .slice(1)
      .map((l) => l.assetId)
      .sort();
    return ids.length === linked.length && ids.every((id, i) => id === linked[i]);
  });
  // Some stacked assemblies share a non-selectable cabinet as their root.
  const fallback = candidates?.find((f) => f.select.includes(source.id)) ?? candidates?.[0];
  const selected = (best ?? fallback)?.select[0] ?? source.id;
  const parts = createOfficeAssetAssembly(assets.get(selected)!, root.position, assets, tile);
  if (parts[0].assetId !== root.assetId) return [];
  return parts;
}
function checkJoin(
  root: Part,
  children: Part[],
  tile: number,
  report: (code: string, message: string, part: Part) => void
) {
  const panels = children.filter(trim);
  for (const prop of panels) {
    const surface = toppings.get(root.assetId + '/' + prop.assetId);
    if (surface === undefined) continue;
    const base = bounds(root, tile),
      item = bounds(prop, tile);
    const dx = item.x + item.width / 2 - base.x - base.width / 2;
    if (
      Math.abs(dx) > 1 ||
      ![...surface].some((h) => Math.abs(item.y + item.height - base.y - (h * tile) / 48) <= 1)
    )
      report('support', 'Match the authored height on ' + root.id, prop);
    // The fixture is a stand-alone surface here, even if other recipes use it as a cabinet base.
    if (panels.length === 1) return;
  }
  const parts = recipe(root, children, tile);
  if (parts.length < 2) return;
  const base = bounds(root, tile),
    model = bounds(parts[0], tile);
  const scale = base.width / model.width;
  const remaining = panels;
  for (const expected of parts.slice(1)) {
    const pos = remaining.findIndex((item) => item.assetId === expected.assetId);
    if (pos < 0) {
      report('missing-panel', 'Missing ' + expected.assetId, root);
      continue;
    }
    const [actual] = remaining.splice(pos, 1);
    const a = bounds(actual, tile),
      b = bounds(expected, tile);
    const crop = expected.render?.sourceCrop;
    const differentCrop = edges.some((k) => crop?.[k] !== actual.render?.sourceCrop?.[k]);
    // Compare in root-local pixels. A whole setup can be moved or scaled together.
    const offsetX = a.x - base.x - (b.x - model.x) * scale;
    const offsetY = a.y - base.y - (b.y - model.y) * scale;
    const behind = (p: Part, base: Part) => (p.render?.depth ?? 18) < (base.render?.depth ?? 18);
    if (
      behind(actual, root) !== behind(expected, parts[0]) ||
      differentCrop ||
      actual.roomId !== root.roomId ||
      Math.max(
        Math.abs(offsetX),
        Math.abs(offsetY),
        Math.abs(a.width - b.width * scale),
        Math.abs(a.height - b.height * scale)
      ) > 1
    )
      report('join', 'Panel crop or seam differs from ' + root.id, actual);
  }
  for (const extra of remaining)
    report('extra-panel', 'Unexpected duplicate or mismatched panel', extra);
}

export function inspectFurniture(objects: Part[], tile: number) {
  const issues: Finding[] = [];
  const report = (code: string, message: string, p: Part) =>
    issues.push({ code, message, objectId: p.id, roomId: p.roomId, severity: 'error' });
  const byId = new Map(objects.map((p) => [p.id, p]));
  const children = new Map<string, Part[]>();
  for (const p of objects) {
    const id = p.runtime?.targetObjectId;
    if (id) children.set(id, [...(children.get(id) ?? []), p]);
  }
  for (const p of objects) {
    const asset = assets.get(p.assetId);
    if (!asset) {
      report('asset', 'Unknown asset ' + p.assetId, p);
      continue;
    }
    const crop = p.render?.sourceCrop;
    const size = observatoryAssetSourceSize(asset);
    if (
      crop &&
      (crop.x < 0 ||
        crop.y < 0 ||
        crop.width <= 0 ||
        crop.height <= 0 ||
        crop.x + crop.width > size.width ||
        crop.y + crop.height > size.height)
    )
      report('crop', 'Artwork crop exceeds the source image', p);
    const parentId = p.runtime?.targetObjectId;
    if (!parentId) {
      checkJoin(p, children.get(p.id) ?? [], tile, report);
      if (
        trim(p) ||
        (!p.blocksMovement &&
          !p.runtime?.role &&
          (asset.tags?.includes('tabletop') ||
            assetActions(asset).some((a) => a.contact === 'prop') ||
            accessories.has(p.assetId)))
      )
        report('unlinked', 'Link this piece to its support', p);
      continue;
    }
    const parent = byId.get(parentId);
    if (!parent || parent.roomId !== p.roomId) {
      report('link', 'Parent missing or in another room', p);
      continue;
    }
    const visited = new Set([p.id]);
    let ancestor: Part | undefined = parent;
    while (ancestor) {
      if (visited.has(ancestor.id)) {
        report('cycle', 'Circular furniture link', p);
        break;
      }
      visited.add(ancestor.id);
      ancestor = byId.get(ancestor.runtime?.targetObjectId ?? '');
    }
    if (p.runtime?.role || p.blocksMovement) continue;
    // The wall hutch is linked for group movement, above the whole kitchenette.
    if (p.assetId === 'decor:pantry-hutch') {
      const wall = bounds(p, tile),
        unit = bounds(parent, tile);
      if (Math.abs(wall.x - unit.x) > 1 || Math.abs(wall.y + wall.height - unit.y) > 1)
        report('wall', 'Align cupboard and kitchenette', p);
      continue;
    }
    const base = bounds(parent, tile),
      item = bounds(p, tile);
    const finish = completeOfficeDeskFront(parent, assets, tile);
    // Equipment can project above the desk. Check its foot, not its bounding box.
    // A wide desk has 39 usable rows out of the 96px wide source.
    const top = Math.min(
      base.y,
      ...(children.get(parent.id) ?? []).filter(trim).map((o) => bounds(o, tile).y)
    );
    const bottom = finish ? base.y + (39 * base.width) / 96 : base.y + base.height;
    const foot = item.y + item.height,
      center = item.x + item.width / 2;
    const tolerance = tile / 16;
    if (
      center < base.x ||
      center > base.x + base.width ||
      foot < top - tolerance ||
      foot > bottom + tolerance ||
      (p.render?.depth ?? 18) < (parent.render?.depth ?? 18)
    )
      report('support', 'Check surface height, offset and depth on ' + parent.id, p);
  }
  return issues;
}
