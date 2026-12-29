import { it, expect } from 'vitest';
import { draft, assets } from './fixtures';
import { captureRoom, applyRoom, design, assignRole } from './rooms';
import { checkpoint, restore, changes, readShelf, saveShelf } from './history';
import { inspectBuilding } from './inspect';
import { furnitureGroups } from '../engine/world/furnitureCombinations';
it('makes an added chair a passable meeting seat and supports a new workstation', () => {
  const layout = draft(),
    map = layout.world.maps[0];
  const chair = map.objects.find((o) => o.runtime?.role === 'workstation-seat')!;
  expect(assignRole({ ...chair, blocksMovement: true }, 'meeting-seat').blocksMovement).toBe(false);
  expect(assignRole({ ...chair, blocksMovement: true }, 'meeting-seat').runtime?.role).toBe(
    'meeting-seat'
  );
  expect(assignRole(chair, 'workstation').runtime?.targetObjectId).toBeUndefined();
});
it('rejects invalid asset references in saved checkpoints', () => {
  const l = draft(),
    snap = checkpoint(l, 'Missing');
  snap.layout.world.maps[0].objects[0].assetId = 'unavailable:sprite';
  expect(() => restore(l, snap, assets)).toThrow(/Missing asset/);
});
it('copies a collection without workflow identities or merged setups, refuses an occupied room', () => {
  const l = draft(),
    m = l.world.maps[0],
    r = m.rooms.find((r) =>
      m.objects.some((o) => o.roomId === r.id && o.runtime?.role === 'workstation')
    )!;
  const objects = m.objects.filter((o) => o.roomId === r.id);
  objects[0].runtime = { ...objects[0].runtime, workflowId: 'never-copy' };
  const entry = captureRoom(m, r, assets, l.world.grid.tileSize, 'Teams', 'Pod');
  expect(JSON.stringify(entry)).not.toContain('never-copy');
  expect(() => applyRoom(inspectBuilding(l, assets), 0, r.id, entry, assets)).toThrow();
  m.objects = m.objects.filter((o) => o.roomId !== r.id);
  const result = applyRoom(inspectBuilding(l, assets), 0, r.id, entry, assets);
  const placed = result.layout.world.maps[0].objects.filter((o) => o.roomId === r.id);
  expect(placed).toHaveLength(objects.length);
  expect(
    placed.every(
      (o) => !o.runtime?.targetObjectId || placed.some((p) => p.id === o.runtime!.targetObjectId)
    )
  ).toBe(true);
  expect(new Set(placed.map((o) => o.runtime?.setupId)).size).toBeGreaterThan(1);
  expect(result.layout.world.maps[0].rooms).toEqual(m.rooms);
});
it('keeps designs independent and rejects circular attachment chains', () => {
  const setup = furnitureGroups[0].options[0],
    parts = structuredClone(setup.parts);
  parts[0].position.x += 1;
  expect(design(parts, assets, 48, 'Test', 'Study').label).toBe('Test');
  parts[0].runtime = { targetObjectId: parts[0].id };
  expect(() => design(parts, assets, 48, 'Test', 'Study')).toThrow();
});
it('round trips checkpoints, compares by floor, strips events and refuses an unrelated world', () => {
  const l = draft(),
    o = l.world.maps[0].objects[0];
  o.runtime = { ...o.runtime, logs: ['private-event'] };
  const snap = checkpoint(l, 'Before');
  expect(JSON.stringify(snap)).not.toContain('private-event');
  o.position.x++;
  const copy = restore(l, snap, assets);
  expect(changes(l, copy)[0].changed).toBe(1);
  expect(copy.metadata?.status).toBe('draft');
  expect(copy.world.maps[0].objects[0].position.x).toBe(o.position.x - 1);
  l.world.id = 'other';
  expect(() => restore(l, snap, assets)).toThrow();
});
it('handles damaged storage and refuses to overwrite a newer shelf', () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  const a = readShelf(storage, 'one', assets);
  saveShelf(storage, 'one', a, { ...a, versions: [checkpoint(draft(), 'Test')] });
  expect(readShelf(storage, 'two', assets).versions).toEqual([]);
  expect(() => saveShelf(storage, 'one', a, a)).toThrow();
  store.set('one', 'not-json');
  expect(() => readShelf(storage, 'one', assets)).toThrow();
});
