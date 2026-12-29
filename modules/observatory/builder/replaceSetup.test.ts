import { expect, it } from 'vitest';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import {
  furnitureCombination,
  placeParts,
} from '../engine/world/furnitureCombinations';
import type { ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import published from '../layouts/publishedLayout.json';
import { replaceSetup } from './replaceSetup';

const assets = new Map(
  getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a])
);
const desk = furnitureCombination('combination:reception-phone-desk')!;
const table = furnitureCombination('combination:visitor-sign-in-table')!;
function draft() {
  const layout = structuredClone(published) as ObservatoryLayoutDocument;
  const floor = layout.world.maps[0];
  const room = floor.rooms[0];
  floor.objects = placeParts(table, {
    x: room.bounds.x + 2,
    y: room.bounds.y + 3,
  }).map((o) => ({ ...o, roomId: room.id }));
  floor.agents = [];
  return { layout, floor };
}

it('swaps the complete linked setup in one edit even when the chair was selected', () => {
  const { layout, floor } = draft();
  const before = structuredClone(layout);
  const result = replaceSetup(
    layout,
    floor.id,
    floor.objects[1].id,
    desk,
    assets
  );
  expect(result.changed, result.message).toBe(true);
  expect(layout).toEqual(before);
  const next = result.layout.world.maps[0].objects;
  expect(next.map((o) => o.assetId)).toEqual(desk.parts.map((p) => p.assetId));
  expect(new Set(next.map((o) => o.runtime?.setupId)).size).toBe(1);
  expect(next.every((o) => o.roomId === floor.rooms[0].id)).toBe(true);
  expect(result.layout.world.maps[1]).toEqual(layout.world.maps[1]);
});

it('preserves the old setup on a blocked swap or when an agent targets it', () => {
  const { layout, floor } = draft();
  const root = floor.objects[0];
  const blocked = replaceSetup(
    layout,
    floor.id,
    root.id,
    {
      ...desk,
      parts: desk.parts.map((p) => ({ ...p, position: { x: 100, y: 100 } })),
    },
    assets
  );
  expect(blocked.changed).toBe(false);
  expect(blocked.layout).toBe(layout);
  floor.agents.push({
    id: 'a',
    name: 'A',
    assetId: 'agent',
    position: { x: 1, y: 1 },
    status: 'idle',
    runtime: { targetObjectId: root.id },
  });
  const assigned = replaceSetup(layout, floor.id, root.id, desk, assets);
  expect(assigned.changed).toBe(false);
  expect(assigned.layout).toBe(layout);
});
