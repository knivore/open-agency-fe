import type {
  ObservatoryMap,
  ObservatoryObject,
  ObservatoryRoom,
} from '../engine/world/layoutTypes';
import type { AssetIndex } from '../engine/world/setupCapture';
import {
  furnitureGroups,
  placeParts,
  type FurnitureSetup,
} from '../engine/world/furnitureCombinations';
import {
  observatoryObjectVisibleBounds,
  observatoryAssetPlacement,
} from '../engine/world/objectGeometry';
import { isObservatoryRoomTransitionPoint } from '../engine/rendering/agentBehaviorTargets';
import { availableSpace } from './furnishingSpace';
import { type aisles, type approaches, key } from './furnishingRoutes';

type Accent = { object: ObservatoryObject; label: string };

function officeAccents(
  room: ObservatoryRoom,
  assets: AssetIndex,
  tile: number,
  items: ObservatoryObject[]
) {
  const choices: Accent[] = [];
  const meeting = /meeting|conference|planning|boardroom|war room/i.test(room.name);
  const social = /reception|waiting|pantry|lounge|break|library/i.test(room.name);
  const hasReadingArea = items.some((o) =>
    ['sofa', 'reading-table', 'reference'].includes(o.runtime?.role ?? '')
  );
  const display = (id: string, role: string) => {
    const asset = assets.get(id);
    if (!asset) return;
    const placement = observatoryAssetPlacement(asset, 48);
    const scale = tile / 48;
    const { width, height } = placement.render.sizePx!;
    const rug = role === 'floor-covering';
    const size = placement.size;
    const ratio = rug ? 0.94 : 1;
    const object: ObservatoryObject = {
      id: 'accent',
      assetId: id,
      position: { x: room.bounds.x + 1, y: room.bounds.y },
      size,
      blocksMovement: false,
      render: {
        depth: rug ? 2 : 12,
        sizePx: { width: width * scale * ratio, height: height * scale * ratio },
        offsetPx: {
          x: (size.width * tile - width * scale * ratio) / 2,
          y: (size.height * tile - height * scale * ratio) / 2,
        },
      },
      runtime: { role },
    };
    choices.push({ object, label: asset.label });
  };
  if (meeting && !items.some((o) => /board|presentation/.test(o.assetId + ' ' + o.runtime?.role)))
    display('decor:project-board', 'project-board');
  if (social || meeting) display('decor:woven-rug', 'floor-covering');
  if (social) display('decor:hill-print', 'wall');
  if (!items.some((o) => /clock/.test(o.assetId))) display('decor:office-clock', 'wall');
  // Borrow the reviewed crop, base tile and scale from this pack's lounge
  // setups. Only standalone accents can leave their original combination.
  const lounge = furnitureGroups.find((g) => g.group === 'Lounge')?.options ?? [];
  const add = (id: string, match: RegExp, label: string) => {
    if (items.some((o) => match.test(o.assetId))) return;
    const setup = lounge.find((s) => s.id === 'combination:' + id);
    if (!setup) return;
    const part = placeParts(setup, { x: 0, y: 0 }, tile).find(
      (o) => match.test(o.assetId) && !o.runtime?.targetObjectId
    );
    if (part && assets.has(part.assetId))
      choices.push({ object: { ...part, runtime: { role: 'scenery' } }, label });
  };
  if (hasReadingArea) add('reading-shelf-and-lamp', /lamp/, 'Reading lamp');
  add('library-sofa-and-plant', /plant|fern/, 'Potted plant');
  return choices;
}

export function decorations(
  map: ObservatoryMap,
  room: ObservatoryRoom,
  assets: AssetIndex,
  tile: number,
  setups: FurnitureSetup[],
  access: ReturnType<typeof approaches>,
  network: ReturnType<typeof aisles>,
  variant: number
) {
  const items = map.objects.filter((o) => o.roomId === room.id);
  if (!items.some((o) => o.blocksMovement)) return [];
  const options = officeAccents(room, assets, tile, items);
  if (network.through) {
    // Across a floor, favour accents not already repeated in the other rooms.
    const counts = new Map<string, number>();
    for (const o of map.objects)
      if (o.roomId !== room.id) counts.set(o.assetId, (counts.get(o.assetId) ?? 0) + 1);
    options.sort(
      (a, b) => (counts.get(a.object.assetId) ?? 0) - (counts.get(b.object.assetId) ?? 0)
    );
  }
  const b = room.bounds;
  const lanes = new Set(access.lanes.flatMap((l) => l.passage.map(key)));
  const choices: { object: ObservatoryObject; label: string }[] = [];
  const hasRug = items.some((o) => (o.render?.depth ?? 18) <= 2);
  const anchors = items.filter((o) =>
    ['planning-surface', 'break-table', 'sofa', 'reading-table', 'visitor-desk'].includes(
      o.runtime?.role ?? ''
    )
  );
  for (const { object, label } of options) {
    if (items.some((o) => o.assetId === object.assetId)) continue;
    const { width, height } = object.size ?? { width: 1, height: 1 };
    const add = (x: number, y: number) =>
      choices.push({ object: { ...object, position: { x, y }, roomId: room.id }, label });
    if (object.render?.depth === 12) {
      if (
        items
          .filter((o) => o.render?.depth === 12)
          .reduce((sum, o) => sum + (o.size?.width ?? 1), 0) +
          width >
        b.width - 2
      )
        continue;
      // Short wall artwork can cover a door even when it has no collision box.
      const columns = Array.from(
        { length: Math.max(0, b.width - width - 1) },
        (_, i) => i + b.x + 1
      );
      const center = b.x + (b.width - width) / 2;
      const target =
        object.assetId === 'decor:office-clock' ? b.x + b.width - 2 : object.position.x;
      // Center the board on the planning table, and art above the seating
      // group. The door and visible-bounds checks below still have veto power.
      const focal = anchors.find(
        (o) =>
          o.runtime?.role ===
          (object.runtime?.role === 'project-board' ? 'planning-surface' : 'sofa')
      );
      const order =
        focal && object.assetId !== 'decor:office-clock'
          ? focal.position.x + ((focal.size?.width ?? 1) - width) / 2
          : object.runtime?.role === 'project-board'
            ? center
            : target;
      const art = items
        .filter((o) => (o.render?.depth ?? 18) > 2)
        .map((o) => observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile));
      for (const x of columns.sort((a, b) => Math.abs(a - order) - Math.abs(b - order))) {
        const p = { x, y: b.y };
        if (
          Array.from({ length: width }, (_, j) => ({ x: x + j, y: p.y })).some(
            (v) => isObservatoryRoomTransitionPoint(room, v) || lanes.has(key(v))
          )
        )
          continue;
        const box = observatoryObjectVisibleBounds(
          { ...object, position: p },
          assets.get(object.assetId),
          tile
        );
        if (
          art.some(
            (w) =>
              box.x < w.x + w.width + 3 &&
              w.x < box.x + box.width + 3 &&
              box.y < w.y + w.height + 3 &&
              w.y < box.y + box.height + 3
          )
        )
          continue;
        add(x, b.y);
        break;
      }
    } else if (object.render?.depth === 2) {
      if (hasRug) continue;
      // Centre a rug around a real seating group, never on an entrance.
      const anchor = anchors[0];
      if (!anchor && object.runtime?.role !== 'rug') continue;
      const x = anchor
        ? Math.round(anchor.position.x + ((anchor.size?.width ?? 1) - width) / 2)
        : object.position.x;
      const y = anchor
        ? Math.round(anchor.position.y + ((anchor.size?.height ?? 1) - height) / 2)
        : object.position.y;
      const left = Math.max(b.x + 1, Math.min(b.x + b.width - width - 1, x));
      const top = Math.max(b.y + 2, Math.min(b.y + b.height - height - 1, y));
      if (left + width >= b.x + b.width || top + height >= b.y + b.height) continue;
      // A rug pulled away from a wall can end up under a neighbouring
      // server or cabinet. Leave that seating area bare if it cannot fit.
      if (
        object.runtime?.role === 'floor-covering' &&
        anchor &&
        (left !== x ||
          top !== y ||
          (anchor.size?.height ?? 1) > height ||
          items.some(
            (o) =>
              o.blocksMovement &&
              o.id !== anchor.id &&
              o.runtime?.targetObjectId !== anchor.id &&
              o.position.x < left + width &&
              o.position.x + (o.size?.width ?? 1) > left &&
              o.position.y < top + height &&
              o.position.y + (o.size?.height ?? 1) > top
          ))
      )
        continue;
      if (
        access.lanes.some((l) =>
          l.passage.some(
            (p) => p.x >= left && p.x < left + width && p.y >= top && p.y < top + height
          )
        )
      )
        continue;
      add(left, top);
    } else {
      const setup: FurnitureSetup = {
        id: 'accent',
        label,
        group: 'Decoration',
        purpose: '',
        tileSize: tile,
        actions: [],
        width,
        height,
        parts: [{ ...object, position: { x: 0, y: 0 }, actionIds: [] }],
      };
      const spots = availableSpace(map, room, assets, tile, access, network, true)(setup, variant);
      for (const spot of spots.slice(0, 3)) add(spot.x, spot.y);
    }
  }
  return choices;
}
