import { expect, it, describe } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import bundled from '../../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../assets/moduleFullAssetRegistry';
import { validateObservatoryLayout } from './layoutValidation';
import { captureSetup, expandSelection, loadSetups } from './setupCapture';
import { buildSetupPack } from './setupPack';
import { placeParts, furnitureGroups } from './furnitureCombinations';
import { placeOfficeAssembly } from './officeAssemblies';
import { furnishRoom, roomGroups } from '../../generation/furnishRoom';
import { passage } from './stairs';
import { inspectObservatoryMap } from './layoutInspection';
import type { ObservatoryMap } from './layoutTypes';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const layout = validateObservatoryLayout(bundled).layout!;
const tile = layout.world.grid.tileSize;
const combos = furnitureGroups.flatMap((g) => g.options);
const meta = {
  id: 'saved:1',
  label: 'Studio',
  group: 'Saved',
  purpose: 'Research',
  tileSize: tile,
};
const desk = combos.find((c) => c.parts.some((p) => p.seatFacing && p.runtime?.targetObjectId))!;
const studio: ObservatoryMap = {
  ...layout.world.maps[0],
  objects: [],
  agents: [],
  rooms: [
    {
      id: 'studio',
      name: 'Studio',
      kind: 'workspace',
      bounds: { x: 0, y: 0, width: 22, height: 16 },
    },
  ],
  size: { width: 22, height: 16 },
};
function plan(map: ObservatoryMap) {
  return { ...layout, world: { ...layout.world, maps: [map] } };
}
function selection() {
  const objects = placeParts(desk, { x: 3, y: 3 }).map((o) => ({
    ...o,
    roomId: 'studio',
    runtime: { ...o.runtime, runId: 'secret-run', logs: ['secret-log'] },
  }));
  const map = { ...studio, objects };
  return expandSelection(map, [objects.at(-1)!.id, objects[0].id]);
}
describe('builder setup library', () => {
  it('saves linked pieces once, reloads from local data and rekeys each placed copy', () => {
    const setup = captureSetup(selection(), assets, meta);
    expect(setup.parts).toHaveLength(desk.parts.length);
    expect(JSON.stringify(setup)).not.toContain('secret-');
    expect(setup.parts.map((p) => p.seatFacing)).toEqual(desk.parts.map((p) => p.seatFacing));
    const raw = JSON.stringify([
      { ...setup, parts: [{ ...setup.parts[0], assetId: 'missing' }] },
      { ...setup, actions: ['obsolete'] },
    ]);
    const loaded = loadSetups(raw, assets);
    expect(loaded).toEqual([setup]);
    let draft = plan(studio);
    for (const x of [3, 13]) {
      const result = placeOfficeAssembly(
        draft,
        studio.id,
        placeParts(loaded[0], { x, y: 4 }),
        'studio'
      );
      expect(result.changed, result.message).toBe(true);
      draft = result.layout;
    }
    const { objects } = draft.world.maps[0];
    expect(new Set(objects.map((o) => o.runtime?.setupId)).size).toBe(2);
    for (const o of objects.filter((o) => o.runtime?.targetObjectId))
      expect(objects.find((p) => p.id === o.runtime?.targetObjectId)?.runtime?.setupId).toBe(
        o.runtime?.setupId
      );
  });
  it('rejects partial links and cross-room selections', () => {
    const parts = selection(),
      child = parts.find((o) => o.runtime?.targetObjectId)!;
    expect(() => captureSetup([child], assets, meta)).toThrow(/parent/);
    expect(() => captureSetup([...parts, { ...child, roomId: 'outside' }], assets, meta)).toThrow(
      /single room/
    );
  });
  it('exports one relative art file per texture and only the actions used', async () => {
    const setup = captureSetup(selection(), assets, meta);
    const packet = await buildSetupPack(
      [setup, { ...setup, id: 'saved:2' }],
      assets,
      async () => new Uint8Array([1, 2])
    );
    const files = unzipSync(packet);
    const raw = strFromU8(files['furniture.json']);
    expect(raw).not.toContain('secret-');
    const data = JSON.parse(raw);
    const textures = new Set(setup.parts.map((p) => assets.get(p.assetId)!.source.uri));
    expect(data.schemaVersion).toBe(1);
    expect(data.setups).toHaveLength(2);
    expect(Object.keys(files).filter((k) => k.startsWith('art/'))).toHaveLength(textures.size);
    for (const a of data.assets) {
      expect(a.source.uri).toBeUndefined();
      expect([...files[a.source.path]]).toEqual([1, 2]);
    }
    expect(new Set(Object.keys(data.actions))).toEqual(
      new Set(setup.parts.flatMap((p) => p.actionIds))
    );
    await expect(buildSetupPack([setup], new Map())).rejects.toThrow(/artwork/);
  });
  for (const source of layout.world.maps)
    for (const room of source.rooms.filter((r) => !passage(r)))
      it('fills a cleared room without disturbing other rooms or routes in ' + room.name, () => {
        const preferences = roomGroups(room);
        const map = {
          ...source,
          objects: source.objects.filter((o) => o.roomId !== room.id),
          agents: source.agents.filter((a) => a.roomId !== room.id),
        };
        const original = structuredClone(map);
        const result = furnishRoom(
          plan(map),
          map.id,
          room,
          combos.filter((c) => preferences.includes(c.group)),
          assets
        );
        expect(result.placed.length).toBeGreaterThan(0);
        const after = result.layout.world.maps[0];
        expect(map).toEqual(original);
        expect(after.objects.slice(0, map.objects.length)).toEqual(map.objects);
        expect(after.objects.slice(map.objects.length).every((o) => o.roomId === room.id)).toBe(
          true
        );
        const before = inspectObservatoryMap(map, assets, tile).issues;
        for (const issue of inspectObservatoryMap(after, assets, tile).issues)
          expect(before).toContainEqual(issue);
        expect(
          furnishRoom(plan(map), map.id, { ...room, name: 'Corridor' }, combos, assets).placed
        ).toEqual([]);
      });
  it('leaves a blocked floor untouched', () => {
    const closed = {
      ...studio,
      objects: [
        {
          id: 'solid',
          assetId: desk.parts[0].assetId,
          position: { x: 0, y: 0 },
          size: studio.size,
          blocksMovement: true,
          roomId: 'studio',
        },
      ],
    };
    const draft = plan(closed);
    expect(furnishRoom(draft, closed.id, closed.rooms[0], [desk], assets).layout).toBe(draft);
  });
});
