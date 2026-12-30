import type { ObservatoryMap, ObservatoryObject } from '../engine/world/layoutTypes';
import { bounds, inspectFurniture, setups } from './furniture';
import { placeParts } from '../engine/world/furnitureCombinations';
import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import { createOfficeAssetAssembly } from '../engine/world/officeAssemblies';
import { fixtures } from './matrix';

const assets = getOfficeAssets();
const tile = 48;
const combinations = setups.map((s) => ({
  id: s.id,
  label: s.label,
  parts: placeParts(s, { x: 0, y: 0 }, tile),
}));
const assemblies = fixtures.map((f) => {
  const parts = createOfficeAssetAssembly(assets.get(f.select[0])!, { x: 0, y: 0 }, assets);
  if (parts.length !== f.layers.length || parts.some((p, i) => p.assetId !== f.layers[i].assetId))
    throw Error(f.id + ' has incomplete layers');
  return { id: f.id, label: f.id, parts };
});
export const catalogue = [...combinations, ...assemblies].map((s) => ({
  id: s.id,
  issues: inspectFurniture(s.parts, tile),
}));

// Pack by visible extents, not collision cells. This also shows upper cabinets
// and overhanging panels in the diff even when they extend above a fixture's origin.
export function gallery(template: ObservatoryMap) {
  const sheets: Record<string, ObservatoryMap> = {};
  const limit = 32;
  for (const [group, items] of [
    ['setups', combinations],
    ['fixtures', assemblies],
  ] as const) {
    let x = 0,
      y = 0,
      row = 0,
      index = 1;
    for (const setup of items) {
      const boxes = setup.parts.map((o) => bounds(o, tile));
      const span = (axis: 'x' | 'y', extent: 'width' | 'height') => {
        const start = Math.min(...boxes.map((b) => b[axis]));
        const end = Math.max(...boxes.map((b) => b[axis] + b[extent]));
        const size = Math.ceil((end - start + 36) / tile);
        if (size > limit) throw Error('Enlarge the review sheet for ' + setup.id);
        return { size, offset: Math.round((size * tile - start - end) / 2) };
      };
      const { size: width, offset: dx } = span('x', 'width'),
        { size: height, offset: dy } = span('y', 'height');
      if (x + width > limit) {
        x = 0;
        y += row;
        row = 0;
      }
      if (y + height > limit) {
        index++;
        x = 0;
        y = 0;
        row = 0;
      }
      const key = group + '-' + index;
      const map: ObservatoryMap = (sheets[key] ??= {
        id: key,
        name: group,
        agents: [],
        rooms: [],
        objects: [],
        defaultFloorAssetId: template.defaultFloorAssetId,
        size: { width: limit, height: 0 },
      });
      map.size.height = Math.max(map.size.height, y + height);
      map.rooms.push({
        id: setup.id,
        kind: 'workspace',
        name: setup.label,
        bounds: { x, y, width, height },
      });
      const id = (key: string) => setup.id + '/' + key;
      for (const p of setup.parts) {
        const offset = p.render?.offsetPx;
        const part: ObservatoryObject = {
          ...p,
          id: id(p.id),
          roomId: setup.id,
          position: { x: x + p.position.x, y: y + p.position.y },
          runtime: {
            ...p.runtime,
            targetObjectId: p.runtime?.targetObjectId && id(p.runtime.targetObjectId),
          },
          render: { ...p.render, offsetPx: { x: dx + (offset?.x ?? 0), y: dy + (offset?.y ?? 0) } },
        };
        map.objects.push(part);
      }
      row = Math.max(row, height);
      x += width;
    }
  }
  return sheets;
}
