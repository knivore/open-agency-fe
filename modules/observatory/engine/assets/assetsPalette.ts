import {
  paletteMetadata,
  paletteOrder,
  type ObservatoryFurnitureThemeId,
  type ObservatoryFurnitureRoleId,
  type ObservatoryFurnitureSortId,
} from './paletteMetadata';
import { assetActions, type FurnitureAction } from './furnitureInteractions';
import { officeMonitorView, vendingMachineId } from '../world/officeDisplays';
import { getOfficeAssets } from '@/modules/observatory/engine/assets/moduleFullAssetRegistry';
import type { ObservatoryAssetDefinition } from '@/modules/observatory/engine/assets/assetRegistry';
import { observatoryAssetCatalogEntries } from '@/modules/observatory/engine/assets/assetCatalog';
import { observatoryAssetPlacement } from '@/modules/observatory/engine/world/objectGeometry';

export type ObservatoryPaletteThemeId = ObservatoryFurnitureThemeId;
export type ObservatoryPaletteRoleId = ObservatoryFurnitureRoleId;
export type ObservatoryPaletteSortId = ObservatoryFurnitureSortId;
export {
  observatoryFurnitureThemeOptions as observatoryPaletteThemeOptions,
  observatoryFurnitureRoleOptions as observatoryPaletteRoleOptions,
  observatoryFurnitureSortOptions as observatoryPaletteSortOptions,
} from './paletteMetadata';
export type ObservatoryPaletteGroupId = 'furniture' | 'animations' | 'floors' | 'walls' | 'decor';
export type ObservatoryPaletteSurfaceType =
  | 'none'
  | 'a2-ground'
  | 'a4-wall'
  | 'normal-floor-sheet'
  | 'normal-wall-sheet';

export interface ObservatoryPaletteAsset {
  interactions?: readonly FurnitureAction[];
  assetId: string;
  category: ObservatoryAssetDefinition['category'];
  footprint: {
    height: number;
    width: number;
  };
  groupId: ObservatoryPaletteGroupId;
  isAnimated: boolean;
  isReviewedFurniture: boolean;
  label: string;
  previewUri: string;
  previewCrop?: {
    height: number;
    sourceHeight: number;
    sourceWidth: number;
    width: number;
    x: number;
    y: number;
  };
  roleId: ObservatoryPaletteRoleId;
  roleLabel: string;
  sourcePath: string;
  surfaceType: ObservatoryPaletteSurfaceType;
  tags: string[];
  themeId: ObservatoryPaletteThemeId;
}

export interface ObservatoryPaletteGroup {
  assets: ObservatoryPaletteAsset[];
  description: string;
  id: ObservatoryPaletteGroupId;
  label: string;
}

export const observatoryAssetsPaletteSummary = (() => {
  const assets = Array.from(getOfficeAssets().values()).filter(
    (asset) => asset.category !== 'human'
  );
  const reviewedFurnitureCount = assets.filter((asset) =>
    asset.tags?.includes('manifest-backed')
  ).length;

  return {
    assetCount: assets.length,
    reviewedFurnitureCount,
  };
})();

const paletteGroups: Array<Omit<ObservatoryPaletteGroup, 'assets'>> = [
  {
    id: 'furniture',
    label: 'Furniture',
    description: 'Desks, chairs, storage, tables, and room props.',
  },
  {
    id: 'animations',
    label: 'Animations',
    description: 'Animated props and looping decor from the animation packs.',
  },
  {
    id: 'floors',
    label: 'Floors',
    description: 'Floor tiles and floor sheets for maps and rooms.',
  },
  {
    id: 'walls',
    label: 'Walls',
    description: 'Wall tiles, partitions, and boundary surfaces for rooms.',
  },
  {
    id: 'decor',
    label: 'Decor',
    description: 'Non-furniture decor and utility assets from the registry.',
  },
];

const catalogDimensionsByPath = new Map(
  observatoryAssetCatalogEntries.map((entry) => [
    entry.path,
    { width: entry.width, height: entry.height },
  ])
);

// Visibility filters and search operate on normalized, static cards.
const paletteEntries = Array.from(getOfficeAssets().values())
  .filter((asset) => asset.category !== 'human' && !asset.tags?.includes('builder-hidden'))
  .map(toPaletteAsset);
export function getObservatoryPaletteAssets({
  includeUnreviewed = false,
  role = 'all',
  search = '',
  sort = 'recommended',
  theme = 'all',
}: {
  includeUnreviewed?: boolean;
  role?: ObservatoryPaletteRoleId;
  search?: string;
  sort?: ObservatoryPaletteSortId;
  theme?: ObservatoryPaletteThemeId;
} = {}): ObservatoryPaletteAsset[] {
  const query = search.trim().toLowerCase();
  return paletteEntries
    .filter(
      (asset) => includeUnreviewed || asset.isReviewedFurniture || asset.category !== 'furniture'
    )
    .filter((asset) => theme === 'all' || asset.themeId === theme)
    .filter((asset) => role === 'all' || asset.roleId === role)
    .filter((asset) => {
      if (!query) {
        return true;
      }

      const haystack = [
        asset.assetId,
        asset.label,
        asset.roleLabel,
        ...(asset.interactions?.map((action) => action.label) ?? []),
        asset.sourcePath,
        ...asset.tags,
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    })
    .sort(
      paletteOrder<ObservatoryPaletteAsset>(sort, builderPriority, groupSortIndex, (asset) =>
        packNameFromPath(asset.sourcePath)
      )
    );
}

export function getObservatoryPaletteGroups(options?: {
  includeUnreviewed?: boolean;
  role?: ObservatoryPaletteRoleId;
  search?: string;
  sort?: ObservatoryPaletteSortId;
  theme?: ObservatoryPaletteThemeId;
}) {
  const assets = getObservatoryPaletteAssets(options);

  return paletteGroups
    .map((group) => ({
      ...group,
      assets: assets.filter((asset) => asset.groupId === group.id),
    }))
    .filter((group) => group.assets.length > 0);
}

function toPaletteAsset(asset: ObservatoryAssetDefinition): ObservatoryPaletteAsset {
  const sourcePath = asset.catalogPath ?? asset.source.uri;
  const officeLabel =
    asset.id === vendingMachineId ? 'Drinks vending machine' : officeMonitorView(asset)?.label;
  const footprint = footprintForAsset(asset);

  return {
    assetId: asset.id,
    interactions: assetActions(asset),
    category: asset.category,
    footprint,
    groupId: groupForAsset(asset, sourcePath),
    isAnimated: Boolean(asset.animation || asset.animations?.length),
    isReviewedFurniture: Boolean(asset.tags?.includes('manifest-backed')),
    label: officeLabel ?? asset.label,
    previewCrop: previewCropForAsset(asset, sourcePath),
    previewUri: asset.source.uri,
    ...paletteMetadata(asset),
    sourcePath,
    surfaceType: surfaceTypeForAsset(asset, sourcePath),
    tags: officeLabel ? [...(asset.tags ?? []), asset.label] : (asset.tags ?? []),
  };
}

function previewCropForAsset(asset: ObservatoryAssetDefinition, sourcePath: string) {
  const dimensions = catalogDimensionsByPath.get(sourcePath);

  if (!dimensions?.width || !dimensions.height) {
    return undefined;
  }

  if (asset.autotile) {
    const tileSize = asset.autotile.tileSize;
    if (asset.autotile.kind === 'rpgmaker-a4-wall') {
      const previewRowOffset = resolveA4WallPreviewRowOffset(asset.autotile.set.height);
      const sourceLayout = asset.autotile.sourceLayout;
      return {
        x: (sourceLayout?.x ?? 0) + asset.autotile.set.x * tileSize,
        y: sourceLayout?.faceY ?? (asset.autotile.set.y + previewRowOffset) * tileSize,
        width: tileSize,
        height: tileSize,
        sourceWidth: dimensions.width,
        sourceHeight: dimensions.height,
      };
    }

    const previewWidth =
      asset.autotile.kind === 'rpgmaker-a2-ground' ? tileSize : asset.autotile.set.width * tileSize;
    const previewHeight =
      asset.autotile.kind === 'rpgmaker-a2-ground'
        ? tileSize
        : asset.autotile.set.height * tileSize;
    return {
      x: asset.autotile.set.x * tileSize,
      y: asset.autotile.set.y * tileSize,
      width: previewWidth,
      height: previewHeight,
      sourceWidth: dimensions.width,
      sourceHeight: dimensions.height,
    };
  }

  const previewCrop = officeMonitorView(asset)?.crop ?? asset.previewCrop ?? asset.sourceCrop;

  if (previewCrop) {
    return {
      ...previewCrop,
      sourceWidth: dimensions.width,
      sourceHeight: dimensions.height,
    };
  }

  if (asset.source.kind === 'spritesheet' && asset.source.frameWidth && asset.source.frameHeight) {
    const columns = Math.max(1, Math.floor(dimensions.width / asset.source.frameWidth));
    const frame = Math.max(0, asset.frame ?? 0);

    return {
      x: (frame % columns) * asset.source.frameWidth,
      y: Math.floor(frame / columns) * asset.source.frameHeight,
      width: asset.source.frameWidth,
      height: asset.source.frameHeight,
      sourceWidth: dimensions.width,
      sourceHeight: dimensions.height,
    };
  }

  return undefined;
}

function resolveA4WallPreviewRowOffset(setHeight: number) {
  if (setHeight <= 2) {
    return 0;
  }

  if (setHeight <= 3) {
    return 1;
  }

  return 3;
}

function footprintForAsset(asset: ObservatoryAssetDefinition) {
  if (
    asset.source.kind === 'image' &&
    (asset.sourceCrop ||
      asset.previewCrop ||
      asset.tags?.includes('pantry-fixture') ||
      asset.tags?.includes('low-fixture'))
  ) {
    return observatoryAssetPlacement(asset).size;
  }
  const frameWidth = asset.source.frameWidth ?? asset.width ?? 48;
  const frameHeight = asset.source.frameHeight ?? asset.height ?? 48;

  if (asset.width || asset.height) {
    return {
      width: Math.max(1, Math.ceil((asset.width ?? frameWidth) / 48)),
      height: Math.max(1, Math.ceil((asset.height ?? frameHeight) / 48)),
    };
  }

  if (asset.collision) {
    return {
      width: Math.max(1, Math.round(asset.collision.width)),
      height: Math.max(1, Math.round(asset.collision.height)),
    };
  }

  return {
    width: Math.max(1, Math.ceil(frameWidth / 48)),
    height: Math.max(1, Math.ceil(frameHeight / 48)),
  };
}

function groupForAsset(
  asset: ObservatoryAssetDefinition,
  sourcePath: string
): ObservatoryPaletteGroupId {
  if (asset.category === 'floor') {
    return 'floors';
  }
  if (asset.category === 'wall') {
    return 'walls';
  }
  if (asset.category === 'furniture') {
    return 'furniture';
  }
  if (sourcePath.startsWith('animations/') || asset.animation || asset.animations?.length) {
    return 'animations';
  }
  return 'decor';
}

function surfaceTypeForAsset(
  asset: ObservatoryAssetDefinition,
  sourcePath: string
): ObservatoryPaletteSurfaceType {
  if (asset.category === 'floor') {
    if (asset.autotile?.kind === 'rpgmaker-a2-ground' || sourcePath.startsWith('floors/')) {
      return 'a2-ground';
    }

    return 'normal-floor-sheet';
  }

  if (asset.category === 'wall') {
    if (asset.autotile?.kind === 'rpgmaker-a4-wall' || sourcePath.startsWith('walls/')) {
      return 'a4-wall';
    }

    return 'normal-wall-sheet';
  }

  return 'none';
}

function builderPriority(asset: ObservatoryPaletteAsset) {
  let score = 0;
  if (asset.isReviewedFurniture) score += 40;
  if (asset.groupId === 'furniture') score += 18;
  if (asset.groupId === 'floors' || asset.groupId === 'walls') score += 16;
  if (asset.groupId === 'animations') score += 14;
  if (asset.themeId === 'office' || asset.themeId === 'classroom' || asset.themeId === 'museum')
    score += 12;
  if (
    asset.roleId === 'workstations' ||
    asset.roleId === 'tables' ||
    asset.roleId === 'seating' ||
    asset.roleId === 'screens'
  )
    score += 10;
  score -= asset.footprint.width * asset.footprint.height;
  return score;
}

function groupSortIndex(groupId: ObservatoryPaletteGroupId) {
  const index = paletteGroups.findIndex((group) => group.id === groupId);
  return index === -1 ? paletteGroups.length : index;
}

function packNameFromPath(path: string) {
  const segments = path.split('/');
  return segments.length > 1 ? (segments[1] ?? path) : path;
}
