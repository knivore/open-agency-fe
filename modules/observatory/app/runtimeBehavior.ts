import {
  isObservatoryGridWalkable,
  observatoryRoomInteriorBounds,
  pickObservatoryObjectAdjacentWalkablePoint,
} from '@/modules/observatory/engine/rendering/agentBehaviorTargets';
import type { ObservatoryAssetDefinition } from '@/modules/observatory/engine/assets/assetRegistry';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';

export type ObservatoryFurnitureBehaviorRole =
  | 'computer'
  | 'pantry'
  | 'planning'
  | 'runtime'
  | 'seating'
  | 'storage'
  | 'surface'
  | 'unknown';

export function isWorkingBehavior(
  behavior:
    | NonNullable<
        ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']
      >['behavior']
    | undefined
) {
  return behavior === 'working' || behavior === 'executing';
}

export function pickObjectAdjacentWalkablePoint(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  object: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number],
  agentId: string,
  fromPoint?: { x: number; y: number } | number,
  assetsById?: Map<string, ObservatoryAssetDefinition>,
  seed?: number
) {
  const resolvedFromPoint =
    typeof fromPoint === 'number' || fromPoint === undefined ? undefined : fromPoint;
  const resolvedSeed = typeof fromPoint === 'number' ? fromPoint : (seed ?? object.id);

  return pickObservatoryObjectAdjacentWalkablePoint(map, object, {
    assetsById,
    fromPoint: resolvedFromPoint,
    seed: `${agentId}:${object.id}:${resolvedSeed}`,
  });
}

export function pickRoomRoamPoint(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number],
  agentId: string,
  seed: number
) {
  const { minX, maxX, minY, maxY } = observatoryRoomInteriorBounds(room);
  const width = Math.max(1, maxX - minX + 1);
  const height = Math.max(1, maxY - minY + 1);
  const start = hashString(`${agentId}:${seed}`) % (width * height);

  for (let offset = 0; offset < width * height; offset += 1) {
    const cursor = (start + offset) % (width * height);
    const candidate = {
      x: minX + (cursor % width),
      y: minY + Math.floor(cursor / width),
    };

    if (isLayoutGridWalkable(map, candidate)) {
      return candidate;
    }
  }

  return { x: minX, y: minY };
}

export function isLayoutGridWalkable(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  point: { x: number; y: number }
) {
  return isObservatoryGridWalkable(map, point);
}

export function classifyObjectBehaviorRole(assetId: string): ObservatoryFurnitureBehaviorRole {
  const normalized = assetId.toLowerCase();

  if (/(coffee|water|pantry|bottle|fridge|kitchen|tea-service)/.test(normalized)) {
    return 'pantry';
  }

  if (/(whiteboard|chalkboard|planning|bulletin|board)/.test(normalized)) {
    return 'planning';
  }

  if (/(runtime-server|server|rack)/.test(normalized)) {
    return 'runtime';
  }

  if (
    /(runtime-screens|briefing-display|screen|monitor|workstation|computer|laptop|keyboard|mouse)/.test(
      normalized
    )
  ) {
    return 'computer';
  }

  if (/(chair|sofa|seat|bench)/.test(normalized)) {
    return 'seating';
  }

  if (/(book|cabinet|shelf|storage)/.test(normalized)) {
    return 'storage';
  }

  if (/(table|desk|podium|lectern)/.test(normalized)) {
    return 'surface';
  }

  return 'unknown';
}

export function hashString(value: string) {
  let hash = 0;

  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return hash;
}
