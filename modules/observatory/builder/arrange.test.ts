import { expect, it } from 'vitest';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { furnitureGroups, type FurnitureSetup } from '../engine/world/furnitureCombinations';
import {
  moveOfficeAssembly,
  placeOfficeAssembly,
  duplicateOfficeAssembly,
  observatoryObjectGroup,
} from '../engine/world/officeAssemblies';
import type {
  ObservatoryLayoutDocument,
  ObservatoryMap,
  ObservatoryObject,
} from '../engine/world/layoutTypes';
import { arrangementGuide, commitArrangement, selectionGuide } from './arrange';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
function floor(objects: ObservatoryObject[] = []): ObservatoryMap {
  return {
    id: 'floor',
    name: 'Test',
    size: { width: 25, height: 16 },
    defaultFloorAssetId: 'floor',
    agents: [],
    objects,
    rooms: [
      {
        id: 'room',
        name: 'Studio',
        kind: 'workspace',
        bounds: { x: 0, y: 0, width: 25, height: 16 },
      },
    ],
  };
}
const doc = (map: ObservatoryMap): ObservatoryLayoutDocument => ({
  schemaVersion: 1,
  world: { id: 'w', name: 'Test', grid: { size: map.size, tileSize: 48 }, maps: [map] },
});
const part = (id: string, x: number, y: number, width = 1): ObservatoryObject => ({
  id,
  assetId: 'crate',
  roomId: 'room',
  position: { x, y },
  blocksMovement: true,
  size: { width, height: 1 },
});
const plant: FurnitureSetup = {
  id: 'plant',
  label: 'Plant',
  purpose: 'Greenery',
  tileSize: 48,
  width: 1,
  height: 1,
  group: 'Plants',
  parts: [{ ...part('pot', 0, 0), actionIds: [] }],
  actions: [],
};
const request = (setup = plant) => ({ kind: 'setup' as const, setup, label: setup.label });
const p = (x: number, y = 5) => ({ x, y });
it('measures edge gaps and snaps a whole setup to either wall or a nearby furniture edge, with exact placement available', () => {
  const map = floor([part('a', 6, 5, 2)]),
    plan = arrangementGuide(map, assets, 48);
  expect(plan(request(), p(10, 6), { snap: true })?.objects[0].position).toEqual(p(10));
  expect(plan(request(), p(10, 6), { snap: false })?.objects[0].position).toEqual(p(10, 6));
  expect(plan(request(), p(10, 6), { snap: true })?.gaps[0]).toMatchObject({ axis: 'x', gap: 2 });
  expect(plan(request(), p(2), { snap: true })?.objects[0].position).toEqual(p(1));
  expect(plan(request(), p(22), { snap: true })?.objects[0].position).toEqual(p(23));
});
it('gives a reverse vertical row independent identities and previews a walkable bypass', () => {
  const map = floor(),
    plan = arrangementGuide(map, assets, 48);
  const preview = plan(request(), p(5, 4), { from: p(5, 10), gap: 2 })!;
  expect(preview.objects.map((o) => o.position)).toEqual([p(5, 10), p(5, 7), p(5, 4)]);
  expect(preview.gaps.map((g) => g.gap)).toEqual([2, 2]);
  expect(preview.path.length).toBeGreaterThan(2);
  for (const o of preview.objects) expect(preview.path).not.toContainEqual(o.position);
});
it('rejects the entire row on an agent, stair, room recess or collision without moving any member', () => {
  const m = floor([part('a', 7, 5)]),
    layout = doc(m);
  const tryRow = () => arrangementGuide(m, assets, 48)(request(), p(9), { from: p(3), gap: 1 })!;
  let preview = tryRow();
  expect(preview.valid).toBe(false);
  expect(commitArrangement(layout, m.id, preview).layout).toBe(layout);
  m.objects = [];
  m.agents = [{ id: 'a', name: 'A', assetId: 'agent', position: p(5), status: 'idle' }];
  expect(tryRow().issue).toMatch(/agent/i);
  m.agents = [];
  m.stairs = [
    { ...p(7), width: 1, entry: p(7, 6), exit: p(7), step: 1, level: 2, destination: 'upper' },
  ];
  expect(tryRow().issue).toMatch(/stair/i);
  m.stairs = [];
  m.rooms[0].recess = { side: 'east', width: 17, depth: 11 };
  expect(tryRow().valid).toBe(false);
});
it('does not block an unframed entrance, even with another route open', () => {
  const map = floor();
  map.rooms[0].wallOpenings = [p(0, 6), p(0, 7)];
  const plan = arrangementGuide(map, assets, 48)(request(), p(7, 6), { from: p(1, 6), gap: 1 });
  expect(plan?.valid).toBe(false);
  expect(plan?.blocked).toContainEqual(p(1, 6));
});
it('does not accept an off-room row start or lose the exact anchor to auto-correction', () => {
  const map = floor([part('desk', 7, 5)]);
  const plan = arrangementGuide(map, assets, 48)(request(), p(7), { from: p(7) });
  expect(plan?.valid).toBe(false);
  expect(plan?.objects[0].position).toEqual(p(7));
});
it('rejects a row that seals the last route even when each piece alone fits', () => {
  const m = floor();
  m.size.width = 9;
  m.rooms[0].bounds.width = 9;
  const plan = arrangementGuide(m, assets, 48);
  expect(plan(request(), p(3))?.valid).toBe(true);
  expect(plan(request(), p(7), { from: p(1), gap: 0 })?.issue).toMatch(/aisle/);
});
it('distributes mixed widths between fixed edges and keeps linked props and assignments on their own setup', () => {
  const b = part('b', 7, 5, 2);
  b.runtime = { workflowId: 'order' };
  const prop = { ...part('mug', 8, 5), blocksMovement: false, runtime: { targetObjectId: 'b' } };
  const map = floor([part('a', 3, 5), b, prop, part('c', 16, 5, 2)]);
  const g = selectionGuide(map, assets, 48, ['a', 'b', 'mug', 'c'], true);
  expect(g.boxes).toHaveLength(3);
  const layout = doc(map),
    result = commitArrangement(layout, map.id, g.arrange('spaceX'));
  expect(result.changed, result.message).toBe(true);
  const next = result.layout.world.maps[0];
  expect(next.objects.map((o) => o.position.x)).toEqual([3, 9, 10, 16]);
  expect(next.objects[1].runtime?.workflowId).toBe('order');
  expect(prop.position.x).toBe(8);
  expect(g.move(p(0, 1), false).objects.map((o) => o.position.y)).toEqual([6, 6, 6, 6]);
  expect(g.arrange('alignX').valid).toBe(false);
});
it('skips an occupied stair landing while finding room for a copy and keeps its assignment on the original', () => {
  const source = part('left', 6, 5);
  source.runtime = { workflowId: 'mail', assignedWorkflows: [{ id: 'mail' }] };
  const map = floor([source, part('right', 10, 5)]);
  map.stairs = [
    {
      ...p(6, 4),
      width: 1,
      entry: p(6, 4),
      exit: p(6, 4),
      step: 1,
      level: 2,
      destination: 'upper',
    },
  ];
  const group = selectionGuide(map, assets, 48, ['left', 'right'], true);
  const result = duplicateOfficeAssembly(doc(map), map.id, 'left', true, ['right'], group.canCopy);
  expect(result.changed, result.message).toBe(true);
  const copies = result.layout.world.maps[0].objects.slice(2);
  expect(copies.map((o) => o.position)).not.toContainEqual(p(6, 4));
  expect(copies[1].position.x - copies[0].position.x).toBe(4);
  expect(copies[0].runtime?.workflowId).toBeUndefined();
  expect(copies[0].runtime?.assignedWorkflows).toBeUndefined();
  expect(source.runtime.workflowId).toBe('mail');
});

it('aligns columns to the primary and spaces vertically while ignoring pick order', () => {
  const map = floor([part('one', 4, 3), part('two', 5, 5), part('three', 7, 11)]);
  const group = selectionGuide(map, assets, 48, ['two', 'one', 'three'], true);
  expect(group.arrange('alignX').objects.map((o) => o.position.x)).toEqual([5, 5, 5]);
  expect(group.arrange('spaceY').objects.find((o) => o.id === 'two')?.position.y).toBe(7);
});
const recipes = [...furnitureGroups.flatMap((g) => g.options)];
it.each(recipes)('repeats $group / $label with independent seat and equipment links', (setup) => {
  const map = floor(),
    layout = doc(map);
  const preview = arrangementGuide(map, assets, 48)(request(setup), p(4 + setup.width + 2, 4), {
    from: p(4, 4),
    gap: 2,
  })!;
  const result = commitArrangement(layout, map.id, preview);
  expect(result.changed, result.message).toBe(true);
  const next = result.layout.world.maps[0],
    n = setup.parts.length;
  expect(next.objects).toHaveLength(2 * n);
  expect(new Set(next.objects.map((o) => o.id)).size).toBe(n * 2);
  for (const start of [0, n]) {
    const parts = next.objects.slice(start, start + n);
    expect(observatoryObjectGroup(next, parts[0].id)).toEqual(parts);
    for (const o of parts)
      if (o.runtime?.targetObjectId)
        expect(parts.some((p) => p.id === o.runtime?.targetObjectId)).toBe(true);
  }
  expect(map.objects).toHaveLength(0);
});

it('direct moves and drops also protect the final walking tile', () => {
  const row = [1, 2, 3, 5, 6, 7].map((x) => part('desk' + x, x, 5));
  const map = floor(row);
  map.size.width = map.rooms[0].bounds.width = 9;
  const before = doc(map);
  expect(placeOfficeAssembly(before, map.id, [part('plant', 4, 5)]).changed).toBe(false);
  map.objects.push(part('plant', 4, 8));
  expect(moveOfficeAssembly(before, map.id, 'plant', p(4)).changed).toBe(false);
  expect(moveOfficeAssembly(before, map.id, 'plant', p(4, 9)).changed).toBe(true);
  expect(map.objects.at(-1)?.position).toEqual(p(4, 8));
});

it('keeps untouched floors shared across edits without mutating the undo snapshot', () => {
  const map = floor([part('plant', 4, 5)]),
    layout = doc(map);
  const other = { ...floor(), id: 'other' };
  layout.world.maps.push(other);
  const moved = moveOfficeAssembly(layout, map.id, 'plant', p(5, 5));
  expect(moved.changed).toBe(true);
  expect(moved.layout.world.maps[1]).toBe(other);
  expect(map.objects[0].position).toEqual(p(4, 5));
  expect(moved.layout.world.maps[0].objects[0].position).toEqual(p(5, 5));
});
