import { isObservatoryGridWalkable } from '../rendering/agentBehaviorTargets';
import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import type { ObservatoryMap } from './layoutTypes';
import type { ObservatoryGridPoint as Point } from './grid';
import { pointInRoom } from './roomShape';
import { placementParts, type ObservatoryPlacementRequest } from './placementPreview';
import { placementCheck } from './placementRules';

export function placementGuide(
  map: ObservatoryMap,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number,
  check = placementCheck(map, assets, tile)
) {
  return (request: ObservatoryPlacementRequest, origin: Point) => {
    const room = map.rooms.find((r) => pointInRoom(origin, r));
    const probe = (point: Point) => {
      const objects = placementParts(request, point, map, assets, tile).map((o) => ({
        ...o,
        roomId: room?.id,
      }));
      if (!objects.length) return null;
      const result = check(objects, point);
      const aligned = point !== origin;
      return {
        ...result,
        point,
        objects,
        valid: !result.issue,
        aligned,
        hint:
          result.issue ??
          (aligned ? 'Aligned to ' : 'Clear at ') + '(' + point.x + ', ' + point.y + ')',
      };
    };
    const exact = probe(origin);
    // A deliberate drop on a protected doorway or stair must stay blocked
    // until the user chooses another tile, even when a neighbour is empty.
    if (!exact || exact.valid || !room || exact.protectedTile) return exact;
    // Never skip over a wall or switch rooms. Diagonals would move both axes
    // unexpectedly, so try only the four immediately adjacent anchors.
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const point = { x: origin.x + dx, y: origin.y + dy };
      if (!pointInRoom(point, room) || !isObservatoryGridWalkable(map, point, assets)) continue;
      const next = probe(point);
      if (next?.valid) return next;
    }
    return exact;
  };
}
