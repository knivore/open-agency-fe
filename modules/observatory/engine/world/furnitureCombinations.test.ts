import { describe, expect, it } from 'vitest';
import bundled from '../../layouts/publishedLayout.json';
import generated from '../../assets/furnitures/furniture-combinations.generated.json';
import sources from '../../assets/furnitures/combination-sources.json';
import { getObservatoryFullModuleAssetRegistry } from '../assets/moduleFullAssetRegistry';
import { assetActions } from '../assets/furnitureInteractions';
import {
  observatorySeatContact,
  isObservatorySeat,
  resolveObservatoryGridPath,
  resolveObservatoryObjectInteraction,
} from '../rendering/agentBehaviorTargets';
import { validateObservatoryLayout } from './layoutValidation';
import {
  attachOfficeAccessory,
  createOfficeAssetAssembly,
  createOfficePreset,
  deleteOfficeAssembly,
  duplicateOfficeAssembly,
  moveOfficeAssembly,
  observatoryObjectGroup,
  placeOfficeAssembly,
} from './officeAssemblies';
import { furnitureGroups, instantiateCombination } from './furnitureCombinations';

const layout = validateObservatoryLayout(bundled).layout!;
const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const combos = furnitureGroups.flatMap((g) => g.options);

function emptyFloor() {
  const map = {
    ...layout.world.maps[0],
    objects: [],
    agents: [],
    rooms: [
      {
        id: 'room',
        name: 'Studio',
        kind: 'workspace' as const,
        bounds: { x: 0, y: 0, width: 25, height: 20 },
      },
    ],
  };
  return { ...layout, world: { ...layout.world, maps: [map] } };
}

describe('reusable furniture combinations', () => {
  it('retains the exact crop, nudge, depth, facing and links of published and standalone setups', () => {
    for (const [id, uri] of Object.entries(generated.decor))
      expect(assets.get(id)?.source).toMatchObject({ kind: 'image', uri });
    expect(combos.length).toBeGreaterThanOrEqual(24);
    expect(new Set(combos.map((c) => c.id)).size).toBe(sources.length);
    for (const source of sources) {
      const floor = layout.world.maps.find((m) => m.id === 'map:level-' + source.level)!;
      const map = source.objects
        ? { ...floor, objects: source.objects as typeof floor.objects }
        : floor;
      const groups = source.roots.flatMap((r) =>
        observatoryObjectGroup(map, 'object:level-' + source.level + '-' + r)
      );
      const originals = map.objects.filter((o) => groups.includes(o));
      const x = Math.min(...originals.map((o) => o.position.x)),
        y = Math.min(...originals.map((o) => o.position.y));
      const parts = instantiateCombination('combination:' + source.id, { x, y });
      expect(parts.length, source.id).toBe(originals.length);
      parts.forEach((o, i) => {
        const original = originals[i];
        expect(assets.has(o.assetId), o.assetId).toBe(true);
        const actions = assetActions(assets.get(o.assetId)!, o.runtime?.role);
        const combo = combos.find((c) => c.id === 'combination:' + source.id)!;
        expect(combo.parts[i].actionIds, original.id).toEqual(actions.map((a) => a.id));
        expect(o.assetId).toBe(original.assetId);
        expect(o.render).toEqual(original.render);
        expect(o.position).toEqual(original.position);
        expect(o.size).toEqual(original.size);
        expect(o.blocksMovement).toBe(original.blocksMovement);
        expect(o.runtime?.role).toEqual(original.runtime?.role);
        expect(parts.findIndex((p) => p.id === o.runtime?.targetObjectId)).toBe(
          originals.findIndex((p) => p.id === original.runtime?.targetObjectId)
        );
      });
    }
  });
  it.each(combos)('places, moves, duplicates and separates $label', ({ id, parts, actions }) => {
    expect(actions.length).toBeGreaterThan(0);
    const draft = emptyFloor(),
      mapId = draft.world.maps[0].id;
    const preview = createOfficePreset(id, 'beige', { x: 5, y: 5 });
    const placed = placeOfficeAssembly(draft, mapId, preview, 'room');
    expect(placed.changed, placed.message).toBe(true);
    const map = placed.layout.world.maps[0];
    expect(map.objects.length).toBe(parts.length);
    const id0 = placed.selectedObjectId!;
    const group = observatoryObjectGroup(map, map.objects.at(-1)!.id);
    expect(group.length).toBe(parts.length);
    expect(observatoryObjectGroup(map, id0, false)).toHaveLength(1);
    for (const seat of group.filter(isObservatorySeat)) {
      const contact = resolveObservatoryObjectInteraction(map, seat, { assetsById: assets });
      expect(contact?.seatId).toBe(seat.id);
      expect(contact?.direction).toBe(parts[group.indexOf(seat)].seatFacing);
      expect(contact?.point).toEqual(observatorySeatContact(seat, assets).point);
      expect(
        resolveObservatoryGridPath(map, { x: 1, y: 3 }, contact!.point, assets, [], 48).length
      ).toBeGreaterThan(0);
    }
    const moved = moveOfficeAssembly(placed.layout, mapId, id0, { x: 9, y: 10 });
    expect(moved.changed, moved.message).toBe(true);
    const duplicate = duplicateOfficeAssembly(moved.layout, mapId, id0);
    expect(duplicate.changed, duplicate.message).toBe(true);
    const copy = observatoryObjectGroup(
      duplicate.layout.world.maps[0],
      duplicate.selectedObjectId!
    );
    expect(copy).toHaveLength(parts.length);
    for (const o of copy) {
      expect(o.runtime?.setupId).not.toBe(group[0].runtime?.setupId);
      if (o.runtime?.targetObjectId)
        expect(copy.some((p) => p.id === o.runtime?.targetObjectId)).toBe(true);
    }
    const kept = deleteOfficeAssembly(duplicate.layout, mapId, id0);
    expect(kept.layout.world.maps[0].objects).toEqual(copy);
    expect(validateObservatoryLayout(kept.layout).issues).toEqual([]);
    expect(placeOfficeAssembly(placed.layout, mapId, preview, 'room').changed).toBe(false);
    expect(instantiateCombination(id, { x: 5, y: 5 })).toEqual(preview);
  });
  it('attaches a drink dropped on a meeting table to the same setup', () => {
    const draft = emptyFloor();
    const origin = { x: 5, y: 5 };
    const mapId = draft.world.maps[0].id;
    const setup = createOfficePreset('meeting', 'white', origin);
    const floor = placeOfficeAssembly(draft, mapId, setup, 'room').layout.world.maps[0];
    const drink = assets.get('decor:tea-service')!;
    const [part] = createOfficeAssetAssembly(drink, origin, assets);
    const linked = attachOfficeAccessory(part, floor, assets);
    expect(linked.runtime?.targetObjectId).toBe(floor.objects[0].id);
    const updated = { ...floor, objects: [...floor.objects, linked] };
    expect(observatoryObjectGroup(updated, linked.id)).toEqual(updated.objects);
    expect(
      attachOfficeAccessory({ ...part, position: { x: 1, y: 1 } }, floor, assets).runtime
    ).toBeUndefined();
  });
  it('scales screen offsets without resampling the source crop', () => {
    const sample = generated.combinations.find((c) => c.id === 'maple-task-desk')!;
    const part = instantiateCombination('combination:' + sample.id, { x: 1, y: 1 }, 24)[0];
    expect(part.render?.sourceCrop).toEqual(sample.parts[0].render.sourceCrop);
    expect(part.render!.sizePx!.width).toBe(sample.parts[0].render.sizePx.width / 2);
  });
});
