import catalog from '../../assets/furnitures/furniture-combinations.generated.json';
import interactions from '../../assets/furnitures/furniture-interactions.json';
import type { ObservatoryGridPoint } from './grid';
import type { ObservatoryObject } from './layoutTypes';

export type CombinationId = `combination:${string}`;
export type Part = ObservatoryObject & {
  actionIds: string[];
  seatFacing?: 'left' | 'right' | 'up' | 'down';
};
export type Combination = {
  id: string;
  group: string;
  label: string;
  purpose: string;
  width: number;
  height: number;
  parts: Part[];
};

export type FurnitureSetup = Combination & { actions: string[]; tileSize: number };
const actions = new Map(Object.entries(interactions.actions));
const combinations = (catalog.combinations as Combination[]).map((c) => ({
  ...c,
  id: `combination:${c.id}` as CombinationId,
  tileSize: catalog.tileSize,
  actions: [...new Set(c.parts.flatMap((p) => p.actionIds))].map((id) => actions.get(id)!.label),
}));
export const furnitureGroups = [...new Set(combinations.map((c) => c.group))].map((group) => ({
  group,
  options: combinations.filter((c) => c.group === group),
}));

export function furnitureCombination(id: string) {
  return combinations.find((c) => c.id === id);
}

// Template IDs are local to this preview. The placement transaction rekeys
// both the group and its table/seat relationships together on every copy.
export function instantiateCombination(
  id: string,
  origin: ObservatoryGridPoint,
  tileSize = 48
): ObservatoryObject[] {
  const combination = furnitureCombination(id);
  if (!combination) return [];
  return placeParts(combination, origin, tileSize);
}

export function placeParts(
  combination: FurnitureSetup,
  origin: ObservatoryGridPoint,
  tileSize = 48
): ObservatoryObject[] {
  const scale = tileSize / combination.tileSize;
  return combination.parts.map((part) => {
    const render = part.render && structuredClone(part.render);
    // Source crop is in texture pixels. Only destination measurements scale.
    if (render && scale !== 1) {
      if (render.sizePx)
        render.sizePx = {
          width: render.sizePx.width * scale,
          height: render.sizePx.height * scale,
        };
      if (render.offsetPx)
        render.offsetPx = { x: render.offsetPx.x * scale, y: render.offsetPx.y * scale };
      if (render.seatInsetPx) render.seatInsetPx *= scale;
    }
    return {
      id: part.id,
      assetId: part.assetId,
      position: { x: origin.x + part.position.x, y: origin.y + part.position.y },
      size: part.size && { ...part.size },
      render,
      blocksMovement: part.blocksMovement,
      runtime: { ...part.runtime, setupId: combination.id },
    };
  });
}
