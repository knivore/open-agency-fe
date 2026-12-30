import type { ObservatoryMap, ObservatoryRoom } from '../engine/world/layoutTypes';
import { pointInRoom } from '../engine/world/roomShape';
import type { FurnitureSetup } from '../engine/world/furnitureCombinations';

// This product has only the published office. Additional packs stay in their own checkout.
export const extraFloors: Record<string, ObservatoryMap> = {};
export function roomBands(room: ObservatoryRoom) {
  const { x, y, width, height } = room.bounds;
  if (!room.recess) return [room.bounds];
  return Array.from({ length: height }, (_, dy) => {
    const cells = Array.from({ length: width }, (_, dx) => x + dx).filter((x) =>
      pointInRoom({ x, y: y + dy }, room)
    );
    return { x: cells[0], y: y + dy, width: cells.length, height: 1 };
  });
}
export const extraSetups: FurnitureSetup[] = [];
export const fixtures: { id: string; select: string[]; layers: { assetId: string }[] }[] = [];
export const toppings = new Map<string, Set<number>>();
