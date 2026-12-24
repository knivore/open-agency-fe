import { describe, it, expect } from 'vitest';
import published from '../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { furnitureGroups } from '../engine/world/furnitureCombinations';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import { navigationMaps, passage, stairIssues, stairTiles } from '../engine/world/stairs';
import { resolveObservatoryGridPath } from '../engine/rendering/agentBehaviorTargets';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { placeRoster } from '../live/placement';
import { redesignFloor } from './redesignFloor';
import { floorRoutes } from './floorRoutes';
import { key } from './furnishingRoutes';
import { footprint } from './furnishingSpace';

const source = validateObservatoryLayout(published).layout!;
const tile = source.world.grid.tileSize;
const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const setups = [...furnitureGroups.flatMap((g) => g.options)];
const [first, second] = source.world.maps;
const layout = (...maps: ObservatoryMap[]) => ({ ...source, world: { ...source.world, maps } });
const empty = (map: ObservatoryMap) => ({ ...map, objects: [], agents: [] });
const plan = (...maps: ObservatoryMap[]) =>
  redesignFloor(layout(...maps), maps[0].id, setups, assets);

function verifyRoutes(result: ReturnType<typeof redesignFloor>) {
  expect(result.network, result.message).toBeDefined();
  expect(inspectObservatoryMap(result.after, assets, tile).issues).toEqual([]);
  expect(validateObservatoryLayout(result.layout).issues).toEqual([]);
  const doors = result.network!.entrances;
  for (const from of doors) {
    for (const to of doors) {
      if (key(from) === key(to)) continue;
      expect(resolveObservatoryGridPath(result.after, from, to, assets, [], tile).at(-1)).toEqual(
        to
      );
    }
    for (const flight of result.after.stairs ?? []) {
      const out = resolveObservatoryGridPath(result.after, from, flight.entry, assets, [], tile);
      const back = resolveObservatoryGridPath(result.after, flight.exit, from, assets, [], tile);
      expect(out.at(-1)).toEqual(flight.entry);
      expect(back.at(-1)).toEqual(from);
      expect(back[0]).toEqual({ x: flight.exit.x, y: flight.y + 1 });
    }
  }
}

describe('whole-floor redesign', () => {
  for (const [idx, map] of source.world.maps.entries()) {
    it('keeps the rest of the building intact and preserves routes on ' + map.name, () => {
      const before = structuredClone(source);
      const p = redesignFloor(source, map.id, setups, assets);
      expect(source).toEqual(before);
      expect(p.layout).not.toBe(source);
      expect(p.layout.world.maps[1 - idx]).toBe(source.world.maps[1 - idx]);
      const edited = p.layout.world.maps[idx];
      expect(edited.rooms).toEqual(map.rooms);
      expect(edited.agents).toEqual(map.agents);
      expect(edited.stairs).toBeUndefined();
      expect(edited.visitorAssetIds).toBeUndefined();
      expect(p.changes.map((r) => r.id)).toEqual(
        map.rooms.filter((r) => !passage(r)).map((r) => r.id)
      );
      const halls = map.rooms.filter(passage).map((r) => r.id);
      const ids = new Map(edited.objects.map((o) => [o.id, o]));
      for (const o of map.objects) {
        const next = ids.get(o.id)!;
        expect({ ...next, position: o.position }).toEqual(o);
        if (
          halls.includes(o.roomId ?? '') ||
          map.agents.some((a) => a.runtime?.targetObjectId === o.id)
        )
          expect(next).toEqual(o);
        if (!o.runtime?.targetObjectId) continue;
        const parent = map.objects.find((v) => v.id === o.runtime?.targetObjectId)!;
        const moved = ids.get(parent.id)!;
        expect(next.position.x - o.position.x).toBe(moved.position.x - parent.position.x);
        expect(next.position.y - o.position.y).toBe(moved.position.y - parent.position.y);
      }
      verifyRoutes(p);
    });
  }
  it('uses room purposes on an empty level while reserving the original cross-room traffic lanes', () => {
    const p = plan(empty(first), second);
    expect(p.changes.every((r) => r.added.length > 0)).toBe(true);
    expect(p.changes.find((r) => r.name === 'Pantry')?.added.join(' ')).toMatch(
      /coffee|kitchen|breakfast/i
    );
    expect(p.changes.find((r) => r.name === 'Runtime Lab')?.added.join(' ')).toMatch(/server/i);
    const through = floorRoutes(p.before, assets, tile).through;
    expect(through.size).toBeGreaterThan(10);
    expect(footprint(p.after.objects, assets, tile).some((p) => through.has(key(p)))).toBe(false);
    verifyRoutes(p);
  });
  it('reserves both flights on a middle floor and keeps the live roster off their approaches', () => {
    const third = { ...first, id: 'map:third' };
    const doc = layout(first, second, third);
    const p = redesignFloor(doc, second.id, setups, assets);
    verifyRoutes(p);
    const people = Array.from({ length: 14 }, (_, i) => ({ id: 'a' + i, name: 'Agent ' + i }));
    const { maps } = placeRoster(p.layout, people, assets);
    expect(maps.map((m) => m.stairs?.map((s) => s.level))).toEqual([[2], [1, 3], [2]]);
    expect(maps[1].stairs).toEqual(p.after.stairs);
    for (const [i, m] of maps.entries()) {
      expect(stairIssues(maps, i)).toEqual([]);
      const reserved = stairTiles(m, true).map(key);
      expect(new Set(reserved).size).toBe(reserved.length);
      for (const a of m.agents) {
        expect(reserved).not.toContain(key(a.position));
        for (const flight of m.stairs!) {
          const others = m.agents.filter((b) => a !== b).map((b) => b.position);
          expect(
            resolveObservatoryGridPath(m, a.position, flight.entry, assets, others, tile).at(-1)
          ).toEqual(flight.entry);
          expect(
            resolveObservatoryGridPath(m, flight.exit, a.position, assets, others, tile).at(-1)
          ).toEqual(a.position);
        }
      }
    }
  });
  it('never trusts a stale flight on a single floor', () => {
    const [linked] = navigationMaps([first, second], assets, tile);
    const p = plan(linked);
    expect(p.after.stairs).toBeUndefined();
    expect(p.after.rooms.some((r) => r.name === 'Stair hall')).toBe(false);
    verifyRoutes(p);
  });
  it('creates a temporary landing for a room without a corridor', () => {
    const simple = {
      ...empty(first),
      rooms: [
        {
          ...first.rooms[0],
          bounds: { x: 0, y: 0, width: 12, height: 10 },
          wallOpenings: [],
          wallDoors: [],
        },
      ],
      size: { width: 12, height: 10 },
    };
    const p = plan(simple, second);
    expect(p.after.rooms.at(-1)?.name).toBe('Stair hall');
    expect(p.after.stairs).toHaveLength(1);
    expect(p.layout.world.maps[0].rooms).toEqual(simple.rooms);
    expect(p.layout.world.maps[0].size).toEqual(simple.size);
    verifyRoutes(p);
  });
  it('declines the entire edit when the next level cannot accept a return flight', () => {
    const tiny = {
      ...empty(second),
      rooms: [
        {
          ...second.rooms[0],
          bounds: { x: 0, y: 0, width: 4, height: 4 },
          wallOpenings: [],
          wallDoors: [],
        },
      ],
    };
    const p = plan(first, tiny);
    expect(p.message).toContain('No safe stairs');
    expect(p.before.stairs).toBeUndefined();
    expect(p.layout).toBe(p.source);
  });
  it('identifies a sealed room and never applies a partial floor', () => {
    const closed = {
      ...first,
      rooms: first.rooms.map((r, i) =>
        i ? r : { ...r, wallDoors: [], wallOpenings: [], wallEdgeOpenings: [] }
      ),
    };
    const p = plan(closed, second);
    expect(p.message).toContain(first.rooms[0].name);
    expect(p.layout).toBe(p.source);
    expect(p.changes).toEqual([]);
  });
});
