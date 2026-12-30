import {
  paletteMetadata,
  paletteOrder,
  type ObservatoryFurnitureThemeId,
  type ObservatoryFurnitureRoleId,
  type ObservatoryFurnitureSortId,
} from './paletteMetadata';
import { getOfficeAssets } from './moduleFullAssetRegistry';
export {
  type ObservatoryFurnitureThemeId,
  observatoryFurnitureThemeOptions,
  type ObservatoryFurnitureRoleId,
  observatoryFurnitureRoleOptions,
  type ObservatoryFurnitureSortId,
  observatoryFurnitureSortOptions,
} from './paletteMetadata';
import { furnitureActions, type FurnitureAction } from './furnitureInteractions';
import furnitureManifest from '@/modules/observatory/assets/furnitures/furniture-manifest.generated.json';
import furnitureReviewMap from '@/modules/observatory/assets/furnitures/furniture-review-map.json';

export interface ObservatoryFurnitureManifestAsset {
  category: string;
  fileName: string;
  footprintH: number;
  footprintW: number;
  height: number;
  id: string;
  label: string;
  packId: string;
  packName: string;
  path: string;
  semanticRole: string;
  sourceCrop?: {
    height: number;
    width: number;
    x: number;
    y: number;
  };
  source: {
    kind: string;
    path: string;
  };
  tags: string[];
  visibleHeight?: number;
  visibleWidth?: number;
  width: number;
}

interface ObservatoryFurnitureManifestFolder {
  assetCount: number;
  name: string;
  path: string;
}

interface ObservatoryFurnitureManifest {
  assets?: ObservatoryFurnitureManifestAsset[];
  folders?: ObservatoryFurnitureManifestFolder[];
}

interface ObservatoryFurnitureReview {
  originalPath?: string;
  sourcePath?: string;
}

interface ObservatoryFurnitureReviewMap {
  reviews?: ObservatoryFurnitureReview[];
}

export interface ObservatoryFurniturePaletteAsset {
  interactions: readonly FurnitureAction[];
  assetId: string;
  category: string;
  fileName: string;
  footprint: {
    height: number;
    width: number;
  };
  groupId: ObservatoryFurniturePaletteGroupId;
  height: number;
  isReviewed: boolean;
  label: string;
  packName: string;
  role: string;
  roleId: ObservatoryFurnitureRoleId;
  sourceCrop?: {
    height: number;
    width: number;
    x: number;
    y: number;
  };
  sourcePath: string;
  tags: string[];
  themeId: ObservatoryFurnitureThemeId;
  width: number;
}

export type ObservatoryFurniturePaletteGroupId =
  | 'workstations'
  | 'planning'
  | 'seating'
  | 'storage'
  | 'pantry'
  | 'runtime'
  | 'screens'
  | 'desks'
  | 'other';

export interface ObservatoryFurniturePaletteGroup {
  assets: ObservatoryFurniturePaletteAsset[];
  description: string;
  id: ObservatoryFurniturePaletteGroupId;
  label: string;
}

const typedFurnitureManifest = furnitureManifest as ObservatoryFurnitureManifest;
const typedFurnitureReviewMap = furnitureReviewMap as ObservatoryFurnitureReviewMap;

const furnitureAssets = typedFurnitureManifest.assets ?? [];
const reviewedSourcePaths = new Set(
  (typedFurnitureReviewMap.reviews ?? []).flatMap((review) =>
    [review.sourcePath, review.originalPath].filter((path): path is string => Boolean(path))
  )
);
const reviewedAssetCount = furnitureAssets.reduce((count, asset) => {
  const sourcePath = asset.source.path;
  return reviewedSourcePaths.has(asset.path) || reviewedSourcePaths.has(sourcePath)
    ? count + 1
    : count;
}, 0);

const paletteGroups: Array<Omit<ObservatoryFurniturePaletteGroup, 'assets'>> = [
  {
    id: 'workstations',
    label: 'Workstations',
    description: 'Desks, consoles, printers, and computer-ready furniture for executing work.',
  },
  {
    id: 'planning',
    label: 'Planning',
    description: 'Whiteboards and planning surfaces for workflow planning states.',
  },
  {
    id: 'seating',
    label: 'Seating',
    description: 'Chairs and agent seating targets.',
  },
  {
    id: 'storage',
    label: 'Storage',
    description: 'Cabinets, shelves, racks, and display storage.',
  },
  {
    id: 'pantry',
    label: 'Pantry',
    description: 'Water coolers, bottles, and pantry props.',
  },
  {
    id: 'runtime',
    label: 'Runtime Servers',
    description: 'Server racks, terminal carts, and runtime infrastructure.',
  },
  {
    id: 'screens',
    label: 'Screens',
    description: 'Monitors, wall screens, and terminals.',
  },
  {
    id: 'desks',
    label: 'Tables',
    description: 'Tables, desks, and broad work surfaces.',
  },
  {
    id: 'other',
    label: 'Other Reviewed',
    description: 'Reviewed office props that do not fit a primary group yet.',
  },
];

export const observatoryFurnitureManifestSummary = {
  assetCount: furnitureAssets.length,
  folderCount: typedFurnitureManifest.folders?.length ?? 0,
  reviewedCount: reviewedAssetCount,
};

export function getObservatoryFurniturePaletteAssets({
  includeUnreviewed = false,
  search = '',
  role = 'all',
  sort = 'recommended',
  theme = 'all',
}: {
  includeUnreviewed?: boolean;
  role?: ObservatoryFurnitureRoleId;
  search?: string;
  sort?: ObservatoryFurnitureSortId;
  theme?: ObservatoryFurnitureThemeId;
} = {}): ObservatoryFurniturePaletteAsset[] {
  const query = search.trim().toLowerCase();

  return furnitureAssets
    .map(toPaletteAsset)
    .filter((asset) => includeUnreviewed || asset.isReviewed)
    .filter((asset) => theme === 'all' || asset.themeId === theme)
    .filter((asset) => role === 'all' || asset.roleId === role)
    .filter((asset) => {
      if (!query) {
        return true;
      }

      const haystack = [
        asset.assetId,
        asset.category,
        asset.fileName,
        asset.label,
        asset.packName,
        asset.role,
        ...asset.interactions.map((action) => action.label),
        asset.sourcePath,
        ...asset.tags,
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    })
    .sort(
      paletteOrder<ObservatoryFurniturePaletteAsset>(
        sort,
        builderPriority,
        groupSortIndex,
        (asset) => asset.packName
      )
    );
}

export function getObservatoryFurniturePaletteGroups(options?: {
  includeUnreviewed?: boolean;
  role?: ObservatoryFurnitureRoleId;
  search?: string;
  sort?: ObservatoryFurnitureSortId;
  theme?: ObservatoryFurnitureThemeId;
}): ObservatoryFurniturePaletteGroup[] {
  const assets = getObservatoryFurniturePaletteAssets(options);

  return paletteGroups
    .map((group) => ({
      ...group,
      assets: assets.filter((asset) => asset.groupId === group.id),
    }))
    .filter((group) => group.assets.length > 0);
}

export function getObservatoryFurniturePaletteAsset(assetId: string) {
  return getObservatoryFurniturePaletteAssets({ includeUnreviewed: true }).find(
    (asset) => asset.assetId === assetId
  );
}

function toPaletteAsset(
  asset: ObservatoryFurnitureManifestAsset
): ObservatoryFurniturePaletteAsset {
  const sourcePath = asset.source.path;
  const { roleId, themeId } = paletteMetadata(
    getOfficeAssets().get(asset.id) ?? {
      id: asset.id,
      category: 'furniture',
      label: asset.label,
      tags: asset.tags,
      source: { kind: 'image', uri: sourcePath },
    }
  );

  return {
    assetId: asset.id,
    interactions: furnitureActions(asset.id, asset.semanticRole),
    category: asset.category,
    fileName: asset.fileName,
    footprint: {
      height: Math.max(1, asset.footprintH),
      width: Math.max(1, asset.footprintW),
    },
    groupId: groupForFurnitureAsset(asset),
    height: asset.height,
    isReviewed: reviewedSourcePaths.has(asset.path) || reviewedSourcePaths.has(sourcePath),
    label: asset.label,
    packName: asset.packName,
    role: asset.semanticRole,
    roleId,
    sourceCrop: asset.sourceCrop,
    sourcePath,
    tags: asset.tags,
    themeId,
    width: asset.width,
  };
}

function groupForFurnitureAsset(
  asset: ObservatoryFurnitureManifestAsset
): ObservatoryFurniturePaletteGroupId {
  const text =
    `${asset.category} ${asset.semanticRole} ${asset.label} ${asset.tags.join(' ')}`.toLowerCase();

  if (/(server|runtime|rack|terminal|control-panel|server-cart)/.test(text)) {
    return 'runtime';
  }

  if (/(whiteboard|planning|chart)/.test(text)) {
    return 'planning';
  }

  if (/(monitor|screen|display|keypad)/.test(text)) {
    return 'screens';
  }

  if (/(workstation|workbench|printer|computer|laptop|keyboard|mouse|office-machine)/.test(text)) {
    return 'workstations';
  }

  if (/(chair|seating|seat|sofa|bench)/.test(text)) {
    return 'seating';
  }

  if (/(cabinet|storage|shelf|rack|display-cabinet)/.test(text)) {
    return 'storage';
  }

  if (/(pantry|water-cooler|bottle|coffee|fridge|kitchen)/.test(text)) {
    return 'pantry';
  }

  if (/(desk|table)/.test(text)) {
    return 'desks';
  }

  return 'other';
}

function groupSortIndex(groupId: ObservatoryFurniturePaletteGroupId) {
  const index = paletteGroups.findIndex((group) => group.id === groupId);
  return index === -1 ? paletteGroups.length : index;
}

function builderPriority(asset: ObservatoryFurniturePaletteAsset) {
  let score = 0;

  if (asset.isReviewed) {
    score += 50;
  }

  if (asset.themeId === 'office' || asset.themeId === 'classroom' || asset.themeId === 'museum') {
    score += 20;
  }

  if (
    asset.roleId === 'workstations' ||
    asset.roleId === 'tables' ||
    asset.roleId === 'seating' ||
    asset.roleId === 'screens'
  ) {
    score += 18;
  }

  if (asset.groupId === 'planning' || asset.groupId === 'storage') {
    score += 10;
  }

  score -= asset.footprint.width * asset.footprint.height;
  return score;
}
