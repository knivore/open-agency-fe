import published from '../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
export const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
export function draft() {
  return structuredClone(validateObservatoryLayout(published).layout!);
}
