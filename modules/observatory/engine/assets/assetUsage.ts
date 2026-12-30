import {
  filterObservatoryAssetRegistry,
  type ObservatoryValidatedAssetRegistry,
} from '@/modules/observatory/engine/assets/assetRegistry';
import type { ObservatoryMap } from '@/modules/observatory/engine/world/layoutTypes';

// This attendant is part of the entrance scene, independent of the live roster.
// Copies of the counter elsewhere should remain ordinary assignable desks.
export const receptionistAsset = 'human:clio';
export function receptionSeat(map: Pick<ObservatoryMap, 'objects'>) {
  const counter = map.objects.find(
    (o) => o.id === 'object:level-1-reception-counter' && o.assetId === 'decor:reception-counter'
  );
  if (!counter) return;
  return map.objects.find(
    (o) =>
      o.roomId === counter.roomId &&
      o.runtime?.targetObjectId === counter.id &&
      o.runtime.role === 'workstation-seat' &&
      o.position.y < counter.position.y
  );
}

export function collectObservatoryMapAssetIds(map: ObservatoryMap): Set<string> {
  const assetIds = new Set<string>();
  if (receptionSeat(map)) assetIds.add(receptionistAsset);
  // A visitor can arrive without reloading the current scene.
  for (const id of map.visitorAssetIds ?? []) assetIds.add(id);

  if (map.defaultFloorAssetId) {
    assetIds.add(map.defaultFloorAssetId);
  }

  for (const room of map.rooms) {
    if (room.floorAssetId) {
      assetIds.add(room.floorAssetId);
    }
    for (const override of room.floorAssetOverrides ?? []) {
      assetIds.add(override.assetId);
    }
    if (room.wallAssetId) {
      assetIds.add(room.wallAssetId);
    }
    for (const override of room.wallAssetOverrides ?? []) {
      assetIds.add(override.assetId);
    }
  }

  for (const object of map.objects) {
    assetIds.add(object.assetId);
  }

  for (const agent of map.agents) {
    assetIds.add(agent.assetId);
  }

  return assetIds;
}

export function filterObservatoryRegistryForMap(
  registry: ObservatoryValidatedAssetRegistry,
  map: ObservatoryMap
): ObservatoryValidatedAssetRegistry {
  const assetIds = collectObservatoryMapAssetIds(map);

  for (const asset of registry.assets) {
    if (asset.tags?.includes('runtime-overlay')) {
      assetIds.add(asset.id);
    }
  }

  return filterObservatoryAssetRegistry(registry, assetIds);
}
