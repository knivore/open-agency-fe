import { expect, it } from 'vitest';
import { getObservatoryFullModuleAssetRegistry } from '../assets/moduleFullAssetRegistry';
import type { ObservatoryMap } from './layoutTypes';
import type { ObservatoryPlacementRequest } from './placementPreview';
import { placementGuide } from './placementGuide';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const room = {
  id: 'one',
  name: 'Studio',
  kind: 'workspace' as const,
  bounds: { x: 0, y: 0, width: 11, height: 9 },
};
const map: ObservatoryMap = {
  id: 'floor',
  name: 'Office',
  size: { width: 11, height: 9 },
  rooms: [room],
  agents: [],
  objects: [],
  defaultFloorAssetId: 'floor',
};
const piece = {
  id: 'test',
  assetId: 'small-planter',
  position: { x: 0, y: 0 },
  size: { width: 1, height: 1 },
  blocksMovement: true,
  actionIds: [],
};
const request: ObservatoryPlacementRequest = {
  kind: 'setup',
  label: 'Plant',
  setup: {
    id: 'plant',
    group: 'plants',
    purpose: 'Decorate',
    label: 'Plant',
    width: 1,
    height: 1,
    tileSize: 48,
    parts: [piece],
    actions: [],
  },
};
it('keeps an exact drop and aligns a blocked preview one tile away without mutating the floor', () => {
  const existing = { ...piece, position: { x: 4, y: 4 } };
  const floor = { ...map, objects: [existing] };
  const test = placementGuide(floor, assets, 48);
  const p = { x: 5, y: 4 };
  expect(test(request, p)).toMatchObject({ valid: true, point: p, aligned: false });
  const aligned = test(request, existing.position)!;
  expect(aligned).toMatchObject({ valid: true, aligned: true });
  expect(aligned.objects[0].position).toEqual(aligned.point);
  expect(aligned.objects[0].roomId).toBe('one');
  expect(test(request, existing.position)).toEqual(aligned);
  expect(floor.objects).toEqual([existing]);
  expect(test(request, { x: -1, y: 3 })?.valid).toBe(false);
});
it('does not seal a narrow aisle and explains when no same-room correction exists', () => {
  const objects = [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((x) =>
    [3, 5].map((y) => ({ ...piece, id: x + '-' + y, position: { x, y } }))
  );
  const test = placementGuide({ ...map, objects }, assets, 48);
  const preview = test(request, { x: 5, y: 4 })!;
  expect(preview.valid).toBe(false);
  expect(preview.issue).toMatch(/aisle|walking|access/i);
  expect(preview.blocked).toContainEqual({ x: 5, y: 4 });
});
it('protects the reception aisle and suggests a reachable spot on the same floor', () => {
  // Pin the reception desk and waiting area footprints. The published office
  // changes independently of the aisle and one-tile correction rules.
  const floor: ObservatoryMap = {
    ...map,
    size: { width: 7, height: 9 },
    rooms: [{ ...room, name: 'Reception', bounds: { ...room.bounds, width: 7 } }],
    objects: [
      [3, 4], [4, 4], [1, 4],
      [1, 6], [3, 6], [4, 6], [5, 6],
      [5, 2],
    ].map(([x, y]) => ({ ...piece, id: x + '-' + y, position: { x, y } })),
  };
  const test = placementGuide(floor, assets, 48);
  const assetId = Array.from(assets.keys()).find((id) => id.endsWith('small-office-plant'))!;
  const plant = { kind: 'asset' as const, assetId, label: 'plant' };
  expect(test(plant, { x: 4, y: 3 })).toMatchObject({
    aligned: true,
    valid: true,
    point: { x: 5, y: 3 },
  });
  expect(test(plant, { x: 2, y: 5 })?.issue).toMatch(/aisle/);
});
