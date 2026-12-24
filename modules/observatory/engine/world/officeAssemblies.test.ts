import { describe, expect, it } from 'vitest';
import published from '../../layouts/publishedLayout.json';
import type { ObservatoryLayoutDocument } from './layoutTypes';
import { cloneObservatoryLayout, createBlankObservatoryLayout } from './layoutEditing';
import {
  createOfficePreset,
  createOfficeAssetAssembly,
  deleteOfficeAssembly,
  duplicateOfficeAssembly,
  moveOfficeAssembly,
  observatoryObjectGroup,
  officePresetOptions,
  placeOfficeAssembly,
  rotateOfficeArtwork,
  selectedOfficeObjects,
} from './officeAssemblies';
import { getObservatoryFullModuleAssetRegistry } from '../assets/moduleFullAssetRegistry';
import { observatoryObjectVisibleBounds } from './objectGeometry';
import { resolveObservatoryObjectInteraction } from '../rendering/agentBehaviorTargets';

function fixture() {
  const layout = cloneObservatoryLayout(published as ObservatoryLayoutDocument);
  const map = layout.world.maps[0];
  map.objects = [];
  map.agents = [];
  map.rooms = [
    {
      id: 'room',
      name: 'Office',
      kind: 'workspace',
      bounds: { x: 0, y: 0, width: 24, height: 16 },
    },
  ];
  return layout;
}
describe('office assemblies', () => {
  it('edits several setups atomically without merging independent duplicates', () => {
    const layout = fixture();
    const map = layout.world.maps[0];
    map.objects = [2, 8].flatMap((x, i) =>
      ['base', 'top'].map((part, j) => ({
        id: part + i,
        assetId: 'plant',
        position: { x, y: 5 },
        blocksMovement: !j,
        runtime: { setupId: 'setup' + i, targetObjectId: j ? 'base' + i : undefined },
      }))
    );
    const ids = ['top0', 'base1'];
    expect(selectedOfficeObjects(map, ['base0', ...ids], true)).toHaveLength(4);
    const move = (x: number) => moveOfficeAssembly(layout, map.id, 'base0', { x, y: 5 }, true, ids);
    expect(move(23).layout).toBe(layout);
    expect(move(3).layout.world.maps[0].objects.map((o) => o.position.x)).toEqual([3, 3, 9, 9]);
    const duplicate = duplicateOfficeAssembly(layout, map.id, 'base0', true, ids);
    expect(duplicate.changed, duplicate.message).toBe(true);
    const next = duplicate.layout.world.maps[0];
    expect(next.objects).toHaveLength(8);
    expect(observatoryObjectGroup(next, next.objects[4].id)).toHaveLength(2);
    expect(next.objects[7].runtime?.targetObjectId).toBe(next.objects[6].id);
    expect(
      deleteOfficeAssembly(layout, map.id, 'base0', true, ids).layout.world.maps[0].objects
    ).toEqual([]);
  });

  it('turns cropped art around its visible centre without moving the collision grid', () => {
    let layout = fixture();
    const map = layout.world.maps[0];
    map.objects = [
      {
        id: 'a',
        assetId: 'plant',
        position: { x: 3, y: 4 },
        render: { sourceCrop: { x: 2, y: 6, width: 20, height: 32 } },
      },
    ];
    const before = observatoryObjectVisibleBounds(map.objects[0], undefined);
    for (let i = 1; i <= 4; i++) {
      layout = rotateOfficeArtwork(layout, map.id, ['a']).layout;
      const rotated = layout.world.maps[0].objects[0];
      expect(rotated.position).toEqual(map.objects[0].position);
      expect(rotated.render?.quarterTurns).toBe(i % 4);
      const bounds = observatoryObjectVisibleBounds(rotated, undefined);
      expect(bounds.width).toBe(i % 2 ? 32 : 20);
      expect(bounds.x + bounds.width / 2).toBe(before.x + before.width / 2);
    }
    expect(map.objects[0].render?.quarterTurns).toBeUndefined();
  });
  it('places the four meeting preset seats on distinct accessible tiles outside the tabletop', () => {
    const map = fixture().world.maps[0];
    const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
    map.objects = createOfficePreset('meeting', 'white', { x: 4, y: 4 });
    const seats = map.objects.filter((part) => part.runtime?.role === 'meeting-seat');
    expect(seats).toHaveLength(4);
    for (const seat of seats) {
      const target = resolveObservatoryObjectInteraction(map, seat, { assetsById: assets });
      expect(target?.point).toEqual(seat.position);
      expect(target?.direction).toBe(seat.position.x === 3 ? 'right' : 'left');
      expect(target?.action).toBe('sit');
    }
  });
  it('completes a wide desk placed directly from the asset palette', () => {
    const assets = new Map(
      getObservatoryFullModuleAssetRegistry().assets.map((asset) => [asset.id, asset])
    );
    const desk = assets.get(
      'furniture:1-modern-office-singles-48x48:modern-office-wide-white-desk-front'
    )!;
    const parts = createOfficeAssetAssembly(desk, { x: 4, y: 4 }, assets);
    expect(parts).toHaveLength(2);
    expect(parts[1].runtime).toEqual({ role: 'surface-trim', targetObjectId: parts[0].id });
    expect(parts[1].render?.sourceCrop?.width).toBe(48);
    expect(parts[1].render?.sourceCrop?.height).toBe(57);
    expect(placeOfficeAssembly(fixture(), 'map:level-1', parts, 'room').changed).toBe(true);
  });
  it.each([
    ['modern-office-small-beige-desk-front', 'modern-office-small-beige-tabletop'],
    ['modern-office-small-tan-desk-front', 'modern-office-small-tan-platform'],
    ['modern-office-small-gray-desk-front', 'modern-office-small-gray-platform'],
    ['modern-office-small-white-desk-front', 'modern-office-small-white-platform'],
    ['modern-office-low-wood-service-counter', 'modern-office-wood-drawer-cabinet-wide'],
    ['modern-office-small-tan-service-desk', 'small-wood-table-top'],
  ])('joins either palette piece of %s within one row', (front, top) => {
    const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
    const prefix = 'furniture:1-modern-office-singles-48x48:';
    for (const name of [front, top]) {
      const [base, cap] = createOfficeAssetAssembly(
        assets.get(prefix + name)!,
        { x: 4, y: 4 },
        assets
      );
      expect(base.assetId).toBe(prefix + front);
      expect(cap.assetId).toBe(prefix + top);
      expect(cap.runtime).toEqual({ role: 'surface-trim', targetObjectId: base.id });
      expect(cap.blocksMovement).toBe(false);
      const body = observatoryObjectVisibleBounds(base, assets.get(base.assetId));
      const edge = observatoryObjectVisibleBounds(cap, assets.get(cap.assetId));
      expect(edge).toMatchObject({ x: body.x, y: 4 * 48, width: body.width });
      expect(body.y + body.height).toBe(5 * 48);
      expect(edge.y + edge.height).toBeLessThanOrEqual(4 * 48 + 27);
    }
  });
  it.each([
    ['modern-office-corner-white-desk-front', 48],
    ['modern-office-white-platform-corner', 0],
  ] as const)('closes the open end of %s', (name, offset) => {
    const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
    const asset = assets.get('furniture:1-modern-office-singles-48x48:' + name)!;
    const [, cap] = createOfficeAssetAssembly(asset, { x: 4, y: 4 }, assets);
    expect(observatoryObjectVisibleBounds(cap, assets.get(cap.assetId))).toEqual({
      x: 4 * 48 + offset,
      y: 4 * 48,
      width: 48,
      height: 24,
    });
  });
  it.each([
    ['modern-office-wide-beige-desk-front', 'modern-office-wide-beige-platform-with-drawer'],
    ['modern-office-wide-beige-table-front', 'modern-office-wide-beige-platform-front'],
    ['modern-office-wide-white-desk-front', 'modern-office-wide-white-platform-front'],
    ['modern-office-wide-gray-desk-front', 'modern-office-wide-gray-platform-front'],
    ['modern-office-wide-tan-desk-front', 'modern-office-wide-tan-platform-front'],
  ])('completes either half of %s without a stepped tabletop edge', (left, right) => {
    const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
    for (const [name, expectedOffset] of [
      [left, 48],
      [right, 0],
    ] as const) {
      const asset = assets.get(`furniture:1-modern-office-singles-48x48:${name}`)!;
      const parts = createOfficeAssetAssembly(asset, { x: 4, y: 4 }, assets);
      const root = observatoryObjectVisibleBounds(parts[0], asset);
      const half = observatoryObjectVisibleBounds(parts[1], assets.get(parts[1].assetId));
      expect(half).toEqual({
        x: root.x + expectedOffset,
        y: root.y,
        width: 48,
        height: root.height,
      });
      expect(parts[1].render!.depth).toBeLessThan(26);
    }
  });
  it.each(officePresetOptions)('places the complete $label with valid parent links', ({ id }) => {
    const layout = fixture();
    const map = layout.world.maps[0];
    const result = placeOfficeAssembly(
      layout,
      map.id,
      createOfficePreset(id, 'white', { x: 4, y: 4 }),
      'room'
    );
    expect(result.changed).toBe(true);
    expect(
      observatoryObjectGroup(result.layout.world.maps[0], result.selectedObjectId!).length
    ).toBeGreaterThan(1);
    expect(map.objects).toHaveLength(0);
    if (id !== 'meeting') {
      const parts = result.layout.world.maps[0].objects;
      const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
      const surface = observatoryObjectVisibleBounds(parts[0], assets.get(parts[0].assetId));
      const seat = parts.find((o) => o.runtime?.role === 'workstation-seat')!;
      const chair = observatoryObjectVisibleBounds(seat, assets.get(seat.assetId));
      expect(chair.y + chair.height - seat.render!.seatInsetPx!).toBe(surface.y);
      expect(chair.x + chair.width / 2).toBe(surface.x + surface.width / 2);
      expect(
        resolveObservatoryObjectInteraction(result.layout.world.maps[0], parts[0], {
          assetsById: assets,
        })
      ).toMatchObject({
        seatId: seat.id,
        direction: 'down',
        point: { x: 5, y: 3 },
      });
      for (const part of parts.filter((o) => o.runtime?.targetObjectId && !o.runtime.role)) {
        const bounds = observatoryObjectVisibleBounds(part, assets.get(part.assetId));
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(surface.y + 39);
      }
    }
  });
  it.each(['desktop', 'dual', 'lab', 'laptop'] as const)(
    'faces the screen toward the lower chair for %s',
    (id) => {
      const layout = fixture();
      const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
      const parts = createOfficePreset(id, 'white', { x: 4, y: 4 }, 48, 'below');
      const result = placeOfficeAssembly(layout, layout.world.maps[0].id, parts, 'room');
      expect(result.changed).toBe(true);
      const map = result.layout.world.maps[0];
      const seat = map.objects.find((o) => o.runtime?.role === 'workstation-seat')!;
      expect(assets.get(seat.assetId)?.tags).toContain('north-facing');
      expect(
        map.objects.some((o) =>
          /blue-screen-monitor|tower-terminal-front|dual-monitor-workstation-wide/.test(o.assetId)
        )
      ).toBe(true);
      const chair = observatoryObjectVisibleBounds(seat, assets.get(seat.assetId));
      const surface = observatoryObjectVisibleBounds(
        map.objects[0],
        assets.get(map.objects[0].assetId)
      );
      expect(chair.y - surface.y - surface.height).toBe(3);
      expect(chair.x + chair.width / 2).toBe(surface.x + surface.width / 2);
      expect(
        resolveObservatoryObjectInteraction(map, map.objects[0], { assetsById: assets })
      ).toMatchObject({
        seatId: seat.id,
        direction: 'up',
        point: { x: 5, y: 6 },
      });
    }
  );
  it('reserves a clear approach for the chair above a new desk', () => {
    const layout = fixture();
    const map = layout.world.maps[0];
    const place = (y: number) =>
      placeOfficeAssembly(
        layout,
        map.id,
        createOfficePreset('desktop', 'white', { x: 4, y }),
        'room'
      );
    expect(place(2).changed).toBe(false);
    expect(place(3).changed).toBe(true);
    map.objects.push({
      id: 'cabinet',
      assetId: 'decor:reference-bookcase',
      blocksMovement: true,
      position: { x: 5, y: 3 },
      size: { width: 2, height: 1 },
      roomId: 'room',
    });
    expect(place(4).changed).toBe(false);
  });

  it('rejects a workstation if only the lower chair would cross the room wall', () => {
    const layout = fixture();
    const place = (y: number) =>
      placeOfficeAssembly(
        layout,
        layout.world.maps[0].id,
        createOfficePreset('desktop', 'white', { x: 4, y }, 48, 'below'),
        'room'
      );
    expect(place(12).changed).toBe(true);
    expect(place(13).changed).toBe(false);
  });
  it('moves all linked parts atomically and rolls back an invalid move', () => {
    const layout = fixture();
    const mapId = layout.world.maps[0].id;
    const placed = placeOfficeAssembly(
      layout,
      mapId,
      createOfficePreset('desktop', 'beige', { x: 4, y: 4 }),
      'room'
    );
    const moved = moveOfficeAssembly(placed.layout, mapId, placed.selectedObjectId!, {
      x: 7,
      y: 4,
    });
    expect(moved.changed).toBe(true);
    expect(moved.layout.world.maps[0].objects.map((object) => object.position.x)).toEqual([
      7, 7, 7, 7, 7,
    ]);
    const invalid = moveOfficeAssembly(moved.layout, mapId, placed.selectedObjectId!, {
      x: -1,
      y: 4,
    });
    expect(invalid.changed).toBe(false);
    expect(invalid.layout).toEqual(moved.layout);
  });
  it('places and clears only the selected floor while preserving map order', () => {
    const layout = fixture();
    const first = JSON.stringify(layout.world.maps[0]);
    const second = layout.world.maps[1];
    second.objects = [];
    second.agents = [];
    second.rooms = [
      {
        id: 'room:second',
        name: 'Second office',
        kind: 'workspace',
        bounds: { x: 0, y: 0, width: 24, height: 16 },
      },
    ];
    const placed = placeOfficeAssembly(
      layout,
      second.id,
      createOfficePreset('desktop', 'white', { x: 4, y: 4 }),
      'room:second'
    );
    expect(placed.changed).toBe(true);
    expect(JSON.stringify(placed.layout.world.maps[0])).toBe(first);
    expect(placed.layout.world.maps.map((map) => map.id)).toEqual(
      layout.world.maps.map((map) => map.id)
    );
    const blank = createBlankObservatoryLayout(placed.layout, second.id);
    expect(JSON.stringify(blank.world.maps[0])).toBe(first);
    expect(blank.world.maps[1].objects).toEqual([]);
    expect(blank.world.maps[1].rooms).toEqual([]);
  });
  it('rewires duplicates and clears agent targets when deleting a setup', () => {
    const layout = fixture();
    const mapId = layout.world.maps[0].id;
    const placed = placeOfficeAssembly(
      layout,
      mapId,
      createOfficePreset('laptop', 'beige', { x: 4, y: 4 }),
      'room'
    );
    const duplicate = duplicateOfficeAssembly(placed.layout, mapId, placed.selectedObjectId!);
    expect(duplicate.changed).toBe(true);
    const group = observatoryObjectGroup(
      duplicate.layout.world.maps[0],
      duplicate.selectedObjectId!
    );
    expect(group).toHaveLength(4);
    expect(group[1].runtime?.targetObjectId).toBe(group[0].id);
    duplicate.layout.world.maps[0].agents.push({
      id: 'agent',
      name: 'Agent',
      assetId: 'agent:default',
      position: { x: 1, y: 3 },
      status: 'idle',
      runtime: { targetObjectId: group[0].id },
    });
    const deleted = deleteOfficeAssembly(duplicate.layout, mapId, group[1].id);
    expect(deleted.layout.world.maps[0].objects).toHaveLength(4);
    expect(deleted.layout.world.maps[0].agents[0].runtime?.targetObjectId).toBeUndefined();
    expect(deleted.layout.world.maps[1]).toEqual(layout.world.maps[1]);
  });
});
