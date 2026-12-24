import {
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
  objectCollisionGridRect,
  observatoryRoomInteriorBounds,
} from '../engine/rendering/agentBehaviorTargets';
import { stairTiles } from '../engine/world/stairs';
import type { AssetIndex } from '../engine/world/setupCapture';
import { placeParts, type FurnitureSetup } from '../engine/world/furnitureCombinations';
import { observatoryObjectVisibleBounds } from '../engine/world/objectGeometry';
import type {
  ObservatoryMap,
  ObservatoryRoom,
  ObservatoryObject,
} from '../engine/world/layoutTypes';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import { type approaches, type aisles, key, neighbours } from './furnishingRoutes';

// Score a candidate against the *whole* room. A point in a large empty
// patch matters more than a point already next to another desk. Door lanes
// are excluded from the sampling area so they never look like wasted space.
function coverageScore(free: Point[], existing: Point[], capacity: number) {
  const samples = free.map((p) => {
    let distance = capacity;
    for (const q of existing)
      distance = Math.min(distance, Math.abs(p.x - q.x) + Math.abs(p.y - q.y));
    return { p, distance };
  });
  return (points: Point[]) => {
    let gain = 0;
    for (const { p, distance } of samples) {
      if (distance <= 1) continue;
      let nearest = distance;
      for (const q of points)
        nearest = Math.min(nearest, Math.abs(p.x - q.x) + Math.abs(p.y - q.y));
      gain += distance * distance - nearest * nearest;
    }
    return gain / Math.max(1, samples.length);
  };
}
export function footprint(objects: ObservatoryObject[], assets: AssetIndex, tile: number) {
  const cells: Point[] = [];
  for (const o of objects) {
    if (isObservatorySeat(o)) cells.push(observatorySeatContact(o, assets, tile).point);
    if (!o.blocksMovement) continue;
    const rect = objectCollisionGridRect(o, assets);
    for (let i = 0; i < rect.width; i++)
      for (let j = 0; j < rect.height; j++) cells.push({ x: rect.x + i, y: rect.y + j });
  }
  return cells;
}

export function availableSpace(
  map: ObservatoryMap,
  room: ObservatoryRoom,
  assets: AssetIndex,
  tile: number,
  access: ReturnType<typeof approaches>,
  network: ReturnType<typeof aisles>,
  balance = false
) {
  const occupied = new Set(footprint(map.objects, assets, tile).map(key));
  for (const a of map.agents) occupied.add(key(a.position));
  for (const p of stairTiles(map, true)) occupied.add(key(p));
  // Keep through routes intact even in suites where a furnished room
  // doubles as the only corridor to its neighbours.
  for (const p of network.through ?? []) occupied.add(p);
  const interior = observatoryRoomInteriorBounds(room);
  const free = new Set(
    access.space
      .filter(
        (p) =>
          !occupied.has(key(p)) &&
          p.x >= interior.minX &&
          p.x <= interior.maxX &&
          p.y >= interior.minY &&
          p.y <= interior.maxY &&
          !isObservatoryRoomTransitionPoint(room, p)
      )
      .map(key)
  );
  for (const lane of access.lanes) for (const p of lane.passage) free.delete(key(p));
  if (access.start) free.delete(key(access.start));
  const routes = new Set([...network.paths.values()].flat().map(key));
  const boxes = (objects: ObservatoryObject[]) =>
    objects
      .filter((o) => (o.render?.depth ?? 18) > 2)
      .map((o) => observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile));
  const existing = map.objects.filter((o) => o.roomId === room.id);
  const visible = boxes(existing);
  const rugs = existing
    .filter((o) => (o.render?.depth ?? 18) <= 2)
    .map((o) => observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile));
  const chairs = new Set(
    existing
      .filter(isObservatorySeat)
      .map((o) => key(observatorySeatContact(o, assets, tile).point))
  );
  const b = room.bounds;
  const anchors = balance ? footprint(existing, assets, tile) : [];
  // A bounded sample keeps scoring large custom maps interactive.
  const stride = Math.max(1, Math.ceil(access.space.length / 200));
  const gain = balance
    ? coverageScore(
        access.space.filter((p, i) => i % stride === 0 && free.has(key(p))),
        anchors,
        Math.min(10, Math.max(4, Math.round((b.width + b.height) / 4)))
      )
    : undefined;

  return (setup: FurnitureSetup, variant: number, anchor?: Point) => {
    // Measure once in local coordinates. Translate only the shortlisted spots
    // into full assemblies, which may contain many linked and cropped sprites.
    const template = placeParts(setup, { x: 0, y: 0 }, tile);
    const cells = footprint(template, assets, tile);
    const art = boxes(template);
    const seats = template
      .filter(isObservatorySeat)
      .map((o) => observatorySeatContact(o, assets, tile).point);
    const storage =
      setup.group === 'Storage' ||
      template.some((o) => o.runtime?.role === 'filing' || o.runtime?.role === 'print-bench');
    const desk = template.find((o) => o.runtime?.role === 'workstation');
    const rowAnchors = existing.filter((o) => o.runtime?.role === 'workstation');
    const wall = template.some((o) => o.render?.depth === 12);
    const accent = setup.group === 'Decoration';
    const edge =
      balance &&
      !desk &&
      template.some(
        (o) =>
          o.blocksMovement &&
          /plant|fern|lamp|locker|cabinet|shelf|bookcase|statue|vase|cooler|server-rack|storage/.test(
            o.assetId
          )
      );
    const fixture =
      template.some((o) =>
        [
          'pantry-fridge',
          'pantry-counter',
          'server-rack',
          'presentation',
          'filing',
          'reference',
          'sofa',
        ].includes(o.runtime?.role ?? '')
      ) || setup.group === 'Storage';
    const spots: { x: number; y: number; score: number }[] = [];
    for (let y = b.y; y + setup.height <= b.y + b.height; y++) {
      if (wall && y !== b.y) break;
      for (let x = b.x + 1; x + setup.width <= b.x + b.width - 1; x++) {
        const points = cells.map((p) => ({ x: x + p.x, y: y + p.y }));
        if (points.some((p) => !free.has(key(p)))) continue;
        // Chairs need elbow room. A storage unit should not occupy the
        // space directly beside a seat or stand on a conversation rug.
        if (
          balance &&
          storage &&
          points.some(
            (p) =>
              neighbours(p).some((n) => chairs.has(key(n))) ||
              rugs.some(
                (box) =>
                  (p.x + 0.5) * tile >= box.x &&
                  (p.x + 0.5) * tile < box.x + box.width &&
                  (p.y + 0.5) * tile >= box.y &&
                  (p.y + 0.5) * tile < box.y + box.height
              )
          )
        )
          continue;
        // A printer's collision tile alone won't catch it hiding a monitor.
        if (
          art.some((v) =>
            visible.some(
              (w) =>
                v.x + x * tile < w.x + w.width + 2 &&
                w.x < v.x + x * tile + v.width + 2 &&
                v.y + y * tile < w.y + w.height + 2 &&
                w.y < v.y + y * tile + v.height + 2
            )
          )
        )
          continue;
        const dx = x + (setup.width - b.width) / 2 - b.x;
        const dy = y + (setup.height - b.height) / 2 - b.y;
        const wallDistance = Math.min(x - b.x - 1, b.x + b.width - 1 - x - setup.width, y - b.y);
        const gap = points.flatMap(neighbours).filter((p) => occupied.has(key(p))).length;
        const detour = points.filter((p) => routes.has(key(p))).length;
        // Keep related terminals aligned across an aisle, with a gap for the chairs.
        const aligned = desk && rowAnchors.some((o) => o.position.y === y + desk.position.y);
        const score =
          gap * 5 +
          detour * 4 -
          (aligned ? 2 : 0) +
          (anchor
            ? Math.abs(x - anchor.x) + Math.abs(y - anchor.y)
            : fixture
              ? wallDistance * 3 + Math.abs(dx) * 0.25
              : Math.abs(dx) + Math.abs(dy));
        // A reading lamp belongs beside a sofa or bookcase. A plant
        // takes an unused edge, not the middle of a workstation island.
        const edgeDistance = Math.min(
          wallDistance,
          b.y + b.height - 1 - y - setup.height,
          y - b.y - 2
        );
        const beside =
          (accent || edge) &&
          existing.some(
            (o) =>
              ['sofa', 'reference', 'reading-table'].includes(o.runtime?.role ?? '') &&
              Math.abs(o.position.y - y) <= 1 &&
              (o.position.x === x + 1 || o.position.x + (o.size?.width ?? 1) === x)
          );
        const spacing = gain ? gain(points) : 0;
        const elbowRoom = seats
          .flatMap((p) => neighbours({ x: x + p.x, y: y + p.y }))
          .filter((n) => occupied.has(key(n))).length;
        if (balance && setup.group !== 'Existing' && elbowRoom > 0) continue;
        const cost =
          accent || edge
            ? Math.max(0, edgeDistance) * 5 +
              detour * 5 +
              gap * 0.5 -
              (beside ? 4 : 0) -
              spacing * 0.8
            : gain
              ? score * 0.55 + elbowRoom * 2 - spacing * 3
              : score;
        spots.push({ x, y, score: cost });
      }
    }
    const ranked = spots.sort((a, b) => a.score - b.score);
    // Vary near ties only. Trying again should never weaken the safety checks.
    const count = ranked.filter((s) => s.score <= ranked[0].score + 1).length;
    return count ? ranked.slice(variant % count).concat(ranked.slice(0, variant % count)) : ranked;
  };
}
