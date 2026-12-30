import type { ObservatoryAssetDefinition } from './assetRegistry';
import { officeMonitorView, vendingMachineId } from '../world/officeDisplays';

export type ObservatoryFurnitureThemeId =
  | 'all'
  | 'office'
  | 'classroom'
  | 'museum'
  | 'retail'
  | 'hospital'
  | 'home'
  | 'kitchen'
  | 'conference'
  | 'basement'
  | 'utility'
  | 'specialty';

export type ObservatoryFurnitureRoleId =
  | 'all'
  | 'tables'
  | 'seating'
  | 'storage'
  | 'displays'
  | 'screens'
  | 'decor'
  | 'utility'
  | 'partitions'
  | 'workstations';

export type ObservatoryFurnitureSortId = 'recommended' | 'alpha' | 'footprint' | 'pack';

export const observatoryFurnitureThemeOptions: Array<{
  id: ObservatoryFurnitureThemeId;
  label: string;
}> = [
  { id: 'all', label: 'All Themes' },
  { id: 'office', label: 'Office' },
  { id: 'classroom', label: 'Classroom' },
  { id: 'museum', label: 'Museum' },
  { id: 'retail', label: 'Retail' },
  { id: 'hospital', label: 'Hospital' },
  { id: 'home', label: 'Home' },
  { id: 'kitchen', label: 'Kitchen & Pantry' },
  { id: 'conference', label: 'Conference' },
  { id: 'basement', label: 'Basement & Utility' },
  { id: 'utility', label: 'General Utility' },
  { id: 'specialty', label: 'Specialty Packs' },
];

export const observatoryFurnitureRoleOptions: Array<{
  id: ObservatoryFurnitureRoleId;
  label: string;
}> = [
  { id: 'all', label: 'All Roles' },
  { id: 'tables', label: 'Tables' },
  { id: 'seating', label: 'Seating' },
  { id: 'storage', label: 'Storage' },
  { id: 'displays', label: 'Displays' },
  { id: 'screens', label: 'Screens' },
  { id: 'decor', label: 'Decor' },
  { id: 'utility', label: 'Utility' },
  { id: 'partitions', label: 'Partitions' },
  { id: 'workstations', label: 'Workstations' },
];

export const observatoryFurnitureSortOptions: Array<{
  id: ObservatoryFurnitureSortId;
  label: string;
}> = [
  { id: 'recommended', label: 'Recommended' },
  { id: 'alpha', label: 'A-Z' },
  { id: 'footprint', label: 'Smallest Footprint' },
  { id: 'pack', label: 'Pack' },
];

// Classify the same registered sprite in both catalogues. Visibility, ranking
// and grouping remain specific to each view.
export function paletteMetadata(asset: ObservatoryAssetDefinition) {
  const path = asset.catalogPath ?? asset.source.uri;
  const roleId = roleForAsset(asset, path);
  return {
    themeId: themeForAsset(asset, path),
    roleId,
    roleLabel:
      observatoryFurnitureRoleOptions.find((option) => option.id === roleId)?.label ?? 'Decor',
  };
}
function themeForAsset(
  asset: ObservatoryAssetDefinition,
  sourcePath: string
): ObservatoryFurnitureThemeId {
  const tags = (asset.tags ?? []).filter(
    (tag) => tag !== 'office-pack' && !tag.startsWith('catalog:')
  );
  const text = `${sourcePath} ${asset.label} ${tags.join(' ')}`.toLowerCase();

  if (/(museum|gallery|exhibit|artifact|display case|laser)/.test(text)) return 'museum';
  if (/(classroom|library|school|student|teacher|chalkboard)/.test(text)) return 'classroom';
  if (/(hospital|clinic|medical|ward|surgery|pharmacy)/.test(text)) return 'hospital';
  if (/(grocery|clothing|retail|store|shop|checkout|market|ice cream)/.test(text)) return 'retail';
  if (/(kitchen|pantry|fridge|coffee|canteen|oven|sink|dishwasher)/.test(text)) return 'kitchen';
  if (/(bedroom|living room|bathroom|home|condominium|interiors|japanese)/.test(text))
    return 'home';
  if (/(conference|hall|studio|television|film|meeting room|auditorium)/.test(text))
    return 'conference';
  if (/(basement|jail|shooting range|maintenance|boiler|prison)/.test(text)) return 'basement';
  if (
    /(modern office|office|workspace|approval|research|finance|audit|ops center|reception|server room)/.test(
      text
    )
  )
    return 'office';
  if (/(utility|storage|tool|workbench|rack|terminal|machine room)/.test(text)) return 'utility';
  return 'specialty';
}

function roleForAsset(
  asset: ObservatoryAssetDefinition,
  sourcePath: string
): ObservatoryFurnitureRoleId {
  if (asset.id === vendingMachineId) return 'utility';
  if (officeMonitorView(asset)) return 'screens';
  const text = `${sourcePath} ${asset.label} ${(asset.tags ?? []).join(' ')}`.toLowerCase();

  if (asset.category === 'floor') return 'decor';
  if (asset.category === 'wall') return 'partitions';
  if (asset.tags?.includes('tabletop') && asset.tags.includes('monitor')) return 'screens';
  if (/(lamp|paper|handset|bottle|poster|whiteboard|chart)/.test(text)) return 'decor';
  if (/(workstation|computer|printer|laptop|keyboard|mouse|console)/.test(text))
    return 'workstations';
  if (/(desk|table|counter|workbench)/.test(text)) return 'tables';
  if (/(chair|seating|seat|sofa|bench|stool)/.test(text)) return 'seating';
  if (/(cabinet|storage|shelf|rack|bookcase|locker)/.test(text)) return 'storage';
  if (/(display|showcase|museum|pedestal|stand)/.test(text)) return 'displays';
  if (/(monitor|screen|tv|terminal|keypad)/.test(text)) return 'screens';
  if (/(partition|divider|panel|wall)/.test(text)) return 'partitions';
  if (/(fridge|water|coffee|sink|kitchen|machine|cart|server|utility|tool|door)/.test(text))
    return 'utility';
  return 'decor';
}

const labels = new Intl.Collator(undefined, { numeric: true });
type Card = { label: string; groupId: string; footprint: { width: number; height: number } };
export function paletteOrder<T extends Card>(
  sort: ObservatoryFurnitureSortId,
  priority: (asset: T) => number,
  group: (id: T['groupId']) => number,
  pack: (asset: T) => string
) {
  return (a: T, b: T) => {
    if (sort === 'recommended') {
      const rank = priority(b) - priority(a);
      if (rank) return rank;
      if (a.groupId !== b.groupId) return group(a.groupId) - group(b.groupId);
    }
    if (sort === 'footprint') {
      const size = a.footprint.width * a.footprint.height - b.footprint.width * b.footprint.height;
      if (size) return size;
    }
    if (sort === 'pack') {
      const byPack = labels.compare(pack(a), pack(b));
      if (byPack) return byPack;
    }
    return labels.compare(a.label, b.label);
  };
}
