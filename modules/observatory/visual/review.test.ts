import { instantiateCombination } from '../engine/world/furnitureCombinations';
import { describe, it, expect } from 'vitest';
import { createOfficePreset } from '../engine/world/officeAssemblies';
import type {
  ObservatoryLayoutDocument,
  ObservatoryMap,
  ObservatoryObject,
} from '../engine/world/layoutTypes';
import published from '../layouts/publishedLayout.json';
import { inspectFurniture } from './furniture';
import { inspectFloor } from './review';

const office = (published as ObservatoryLayoutDocument).world.maps[0];
const fixture = (objects: ObservatoryObject[]): ObservatoryMap => ({
  ...office,
  size: { width: 12, height: 12 },
  agents: [],
  rooms: [
    { id: 'room', name: 'Lab', kind: 'workspace', bounds: { x: 0, y: 0, width: 12, height: 12 } },
  ],
  objects: objects.map((o) => ({ ...o, roomId: 'room' })),
});
const desk = () => createOfficePreset('desktop', 'white', { x: 4, y: 4 }, 48, 'below');
const codes = (parts: ObservatoryObject[]) =>
  inspectFloor(fixture(parts), 48).issues.map((f) => f.code);
describe('Visual review', () => {
  it('catches a missing partner and a displaced or cropped desk panel', () => {
    const parts = desk();
    const panel = parts.find((o) => o.runtime?.role === 'surface-trim')!;
    expect(codes(parts)).not.toContain('join');
    expect(codes(parts.filter((p) => p !== panel))).toContain('missing-panel');
    panel.render!.offsetPx!.x += 4;
    expect(codes(parts)).toContain('join');
    panel.render!.offsetPx!.x -= 4;
    panel.render!.sourceCrop!.x -= 2;
    panel.render!.offsetPx!.x += 2;
    expect(codes(parts)).toContain('join');
    panel.render!.sourceCrop!.width = 999;
    expect(codes(parts)).toContain('crop');
  });
  it('anchors a monitor by its stand, even when its screen rises beyond the surface', () => {
    const parts = desk();
    const monitor = parts.find((p) => p.assetId.endsWith('blue-screen-monitor-front'))!;
    expect(codes(parts)).not.toContain('support');
    monitor.render!.offsetPx!.y -= 42;
    expect(codes(parts)).toContain('support');
    monitor.render!.offsetPx!.y += 42;
    monitor.render!.offsetPx!.x += 96;
    expect(codes(parts)).toContain('support');
    monitor.render!.offsetPx!.x -= 96;
    monitor.runtime = undefined;
    expect(codes(parts)).toContain('unlinked');
  });
  it('checks each assigned seat instead of accepting a nearby fallback', () => {
    const parts = desk();
    const seat = parts.find((o) => o.runtime?.role === 'workstation-seat')!;
    const report = inspectFloor(fixture(parts), 48);
    expect(report.occupants).toMatchObject([{ runtime: { targetObjectId: seat.id } }]);
    expect(report.issues.filter((i) => i.objectId === seat.id)).toEqual([]);
    seat.render!.quarterTurns = 2;
    expect(codes(parts)).toContain('facing');
    seat.render!.quarterTurns = 0;
    seat.render!.offsetPx!.x += 48;
    expect(codes(parts)).toContain('centering');
  });
  it('distinguishes empty usable space, passages, and crowded rooms', () => {
    const map = fixture([]);
    expect(codes([])).toContain('sparse');
    map.rooms[0].name = 'Corridor';
    expect(inspectFloor(map, 48).issues.map((i) => i.code)).not.toContain('sparse');
    map.rooms[0].name = 'Lab';
    map.objects = [
      {
        ...desk()[0],
        roomId: 'room',
        position: { x: 1, y: 1 },
        size: { width: 10, height: 10 },
        collisionOverride: true,
      },
    ];
    expect(inspectFloor(map, 48).issues.map((i) => i.code)).toContain('crowded');
  });
});
it('detects duplicate layers and reversed depth in a joined desk', () => {
  const parts = desk();
  const panel = parts.find((p) => p.runtime?.role === 'surface-trim')!;
  const dup = { ...panel, id: 'duplicate' };
  expect(inspectFurniture([...parts, dup], 48).map((i) => i.code)).toContain('extra-panel');
  panel.render!.depth = 1;
  expect(inspectFurniture(parts, 48).map((i) => i.code)).toContain('join');
});
it('rejects linked accessories with cyclic parents', () => {
  const [base, prop] = desk();
  base.runtime = { targetObjectId: prop.id };
  expect(inspectFurniture([base, prop], 48).map((i) => i.code)).toContain('cycle');
});
it('recognises loose accessories from the furniture catalogue even without a tabletop tag', () => {
  const parts = instantiateCombination('combination:twin-operations-displays', { x: 4, y: 4 });
  const screen = parts.find((p) => p.assetId.endsWith('dual-monitor-workstation-wide'))!;
  expect(inspectFurniture(parts, 48)).toEqual([]);
  screen.runtime = undefined;
  expect(inspectFurniture(parts, 48).map((f) => f.code)).toContain('unlinked');
});
