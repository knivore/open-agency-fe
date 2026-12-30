import { describe, it, expect } from 'vitest';
import layoutFile from '../layouts/publishedLayout.json';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { getObservatoryPaletteAssets } from '../engine/assets/assetsPalette';
import { getObservatoryFurniturePaletteAssets } from '../engine/assets/furnitureManifest';
import catalog from '../assets/furnitures/furniture-interactions.json';
import {
  assetActions,
  createFurnitureLookup,
  furnitureActions,
  type FurnitureCatalog,
} from '../engine/assets/furnitureInteractions';
import {
  resolveObservatoryGridPath,
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
} from '../engine/rendering/agentBehaviorTargets';
import { observatoryObjectVisibleBounds } from '../engine/world/objectGeometry';
import { placeRoster } from './placement';
import { createFloorSimulation } from './simulation';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const layout = validateObservatoryLayout(layoutFile).layout!;
const tile = layout.world.grid.tileSize;
const { maps, ids } = placeRoster(
  layout,
  Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'Person ' + i })),
  assets
);

describe('furniture catalog', () => {
  it.each(['down', 'left'])('books both cushions facing %s and ends the conversation on recall', (facing) => {
    const side = facing === 'left';
    const map = {
      ...maps[0],
      size: { width: 12, height: 10 },
      rooms: [
        {
          id: 'studio',
          name: 'Studio',
          kind: 'commons' as const,
          bounds: { x: 0, y: 0, width: 12, height: 10 },
        },
      ],
      objects: [
        {
          id: 'couch',
          roomId: 'studio',
          assetId: side ? 'decor:reading-sofa-left' : 'decor:reading-sofa',
          position: { x: 4, y: 5 },
          size: side ? { width: 1, height: 2 } : { width: 2, height: 1 },
          blocksMovement: true,
          render: side
            ? { sizePx: { width: 60, height: 108 }, offsetPx: { x: -9, y: -9 } }
            : { sizePx: { width: 96, height: 72 }, offsetPx: { x: 0, y: -24 } },
        },
      ],
      agents: maps[0].agents
        .slice(0, 2)
        .map((a, i) => ({
          ...a,
          roomId: 'studio',
          position: { x: i ? 8 : 2, y: 3 },
          runtime: undefined,
        })),
    };
    const simulate = createFloorSimulation(map, ids, assets, tile);
    const time = 75000;
    const pair = simulate([], time, time, false);
    expect(pair[0].speechGroupKey).toMatch(/^shared:/);
    expect(pair[0].speechGroupKey).toBe(pair[1].speechGroupKey);
    expect(pair[0].speechMessage).not.toBe(pair[1].speechMessage);
    expect(pair[0].targetPoint).not.toEqual(pair[1].targetPoint);
    const positions = pair.map((p) => p.visit!.interaction!.cushionPx![side ? 'y' : 'x']);
    expect(Math.abs(positions[0] - positions[1])).toBeCloseTo(side ? 43.2 : 46.08);
    for (const actor of pair) expect(actor.visit?.interaction).toMatchObject({ seatId: 'couch', direction: facing });
    const late = simulate([], 90000, 90000, false);
    expect(late[1].targetPoint).toEqual(pair[1].targetPoint);
    expect(late[1].speechGroupKey).toBeUndefined();
    const recall = simulate(
      [
        {
          agentId: ids.get(pair[1].agentId),
          key: 'task',
          title: 'Work',
          approval: false,
          status: 'running',
        },
      ],
      time,
      time,
      false
    );
    expect(recall[1].visit?.purpose).toBe('desk');
    expect(recall[0].speechGroupKey).toBeUndefined();
  });
  it('exposes the same actions in both palettes and respects explicit placement overrides', () => {
    const query = { includeUnreviewed: true, search: 'Inspect server lights' };
    const matches = getObservatoryPaletteAssets(query);
    const manifest = getObservatoryFurniturePaletteAssets(query);
    const rack = manifest.find((a) => a.assetId.endsWith(':tall-control-server-rack'))!;
    expect(rack.interactions[0].id).toBe('server');
    expect(matches.find((a) => a.assetId === rack.assetId)?.interactions).toEqual(
      rack.interactions
    );
    expect(matches.some((a) => a.assetId.endsWith('tall-network-server-rack'))).toBe(false);
    expect(furnitureActions('other', 'server', 'pantry-snacks')[0].id).toBe('snack');
    expect(furnitureActions('other', 'desk', 'surface-trim')).toEqual([]);
    expect(furnitureActions('unlisted')).toEqual([]);
    expect(() =>
      createFurnitureLookup({ ...catalog, assets: { unknown: ['oops'] } } as FurnitureCatalog)
    ).toThrow(/oops/);
  });
  it('only references available assets and supported actions', () => {
    for (const id of Object.keys(catalog.assets)) expect(assets.has(id), id).toBe(true);
    const actors = maps.flatMap((m) => m.agents);
    for (const a of Object.values(catalog.actions)) {
      for (const agent of actors)
        expect(
          assets
            .get(agent.assetId)
            ?.characterActions?.some((action) => action.action === a.animation),
          a.label
        ).toBe(true);
      if (a.contact === 'cushion')
        expect(a).toMatchObject({ anchor: { x: expect.any(Number), y: expect.any(Number) } });
      expect(['adjacent', 'front', 'surface', 'prop', 'cushion']).toContain(a.contact);
      expect(['pantry', 'leisure']).toContain(a.group);
    }
    expect(assetActions(assets.get('decor:reading-sofa')!)[0].contact).toBe('cushion');
  });
  for (const map of maps)
    it('uses reachable furniture, then releases it for work on ' + map.id, () => {
      const simulate = createFloorSimulation(map, ids, assets, tile);
      const seen = new Set<string>();
      const desks = map.agents.map((a) => a.runtime?.targetObjectId);
      const lookup = new Map(map.objects.map((o) => [o.id, o]));
      for (let turn = 0; turn < 100; turn++) {
        const elapsed = turn * 60000 + 26000;
        const states = simulate([], elapsed, elapsed, false);
        const props = states.flatMap((s) => s.visit?.interaction?.propId ?? []);
        expect(new Set(props).size).toBe(props.length);
        for (const state of states) {
          const slot = state.visit?.interaction;
          if (!slot?.furniture) continue;
          expect(state.visit?.purpose).toBe('break');
          expect(state.status).toBe('idle');
          expect(desks).not.toContain(slot.objectId);
          expect(state.speechMessage).toBe(slot.furniture.message);
          const root = lookup.get(slot.objectId)!;
          if (slot.propId) {
            const prop = lookup.get(slot.propId)!;
            expect(prop.runtime?.targetObjectId).toBe(root.id);
            if (slot.seatId) {
              const b = observatoryObjectVisibleBounds(prop, assets.get(prop.assetId), tile);
              const x = (slot.point.x + 0.5) * tile + slot.offsetPx.x;
              const y = (slot.point.y + 0.1) * tile + slot.offsetPx.y;
              expect(Math.abs(x - b.x - b.width / 2)).toBeLessThanOrEqual(tile * 1.65);
              expect(Math.abs(y - b.y - b.height / 2)).toBeLessThanOrEqual(tile);
            }
          }
          if (root.assetId === 'decor:runtime-server' && slot.direction === 'up')
            expect(slot.point.y).toBe(root.position.y + root.size!.height);
          if (seen.has(slot.furniture.id)) continue;
          seen.add(slot.furniture.id);
          const agent = map.agents.find((a) => a.id === state.agentId)!;
          expect(isObservatoryGridWalkable(map, slot.point, assets)).toBe(true);
          expect(map.rooms.some((r) => isObservatoryRoomTransitionPoint(r, slot.point))).toBe(
            false
          );
          const homes = map.agents.filter((a) => a !== agent).map((a) => a.position);
          expect(
            resolveObservatoryGridPath(map, agent.position, slot.point, assets, homes, tile).at(-1)
          ).toEqual(slot.point);
          if (slot.furniture.id === 'relax') {
            expect(slot.seatId).toBe(root.id);
            const bounds = observatoryObjectVisibleBounds(root, assets.get(root.assetId), tile);
            expect(slot.cushionPx!.y).toBeGreaterThan(bounds.y);
            expect(slot.cushionPx!.y).toBeLessThan(bounds.y + bounds.height);
            expect(state.direction).toBe('down');
          }
          if (slot.furniture.id === 'fridge') {
            expect(slot.point.y).toBe(root.position.y + root.size!.height);
            expect(state.direction).toBe('up');
            expect(state.action).toBe('pick-up');
          }
          const recall = simulate(
            [
              {
                agentId: ids.get(state.agentId),
                key: 'job',
                approval: false,
                status: 'running',
                title: 'Work',
              },
            ],
            elapsed + 100,
            elapsed + 100,
            false
          ).find((s) => s.agentId === state.agentId)!;
          expect(recall.visit?.purpose).toBe('desk');
          expect(recall.visit?.interaction?.furniture).toBeUndefined();
          expect(recall.targetPoint).toEqual(agent.position);
        }
      }
      expect([...seen]).toEqual(
        expect.arrayContaining(['relax', 'tea', 'fridge', 'server', 'table', 'coffee'])
      );
      expect(simulate([], 26000, 26000, true).every((s) => !s.visit?.interaction?.furniture)).toBe(
        true
      );
    });
});
