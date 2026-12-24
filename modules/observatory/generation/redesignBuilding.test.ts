import { describe, it, expect } from 'vitest';
import published from '../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { furnitureGroups } from '../engine/world/furnitureCombinations';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import { passage, stairIssues } from '../engine/world/stairs';
import { resolveObservatoryGridPath } from '../engine/rendering/agentBehaviorTargets';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { placeRoster } from '../live/placement';
import { redesignBuilding } from './redesignBuilding';

const source = validateObservatoryLayout(published).layout!;
const tile = source.world.grid.tileSize;
const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const setups = [...furnitureGroups.flatMap((g) => g.options)];
const [first, second] = source.world.maps;
const layout = (...maps: ObservatoryMap[]) => ({ ...source, world: { ...source.world, maps } });
const empty = (map: ObservatoryMap) => ({ ...map, objects: [], agents: [] });

describe('building redesign', () => {
  it('plans all levels in a single validated draft without persisting stair geometry', async () => {
    const copy = structuredClone(source);
    const progress: string[] = [];
    const p = await redesignBuilding(source, setups, assets, 'balanced', 0, async (name) => {
      progress.push(name);
    });
    expect(p.message).toBe('');
    expect(progress).toEqual([first.name, second.name]);
    expect(source).toEqual(copy);
    expect(validateObservatoryLayout(p.layout).issues).toEqual([]);
    const roster = placeRoster(
      p.layout,
      Array.from({ length: 14 }, (_, i) => ({ id: 'p' + i, name: 'Agent ' + i })),
      assets
    );
    for (const [i, level] of p.levels.entries()) {
      const m = p.layout.world.maps[i];
      const live = roster.maps[i];
      expect(m.objects).not.toEqual(source.world.maps[i].objects);
      expect(m.rooms).toEqual(source.world.maps[i].rooms);
      expect(m.agents).toEqual(source.world.maps[i].agents);
      expect(m.stairs).toBeUndefined();
      expect(level.after.stairs).toEqual(live.stairs);
      expect(stairIssues(roster.maps, i)).toEqual([]);
      expect(inspectObservatoryMap(level.after, assets, tile).issues).toEqual([]);
      for (const agent of live.agents)
        for (const s of live.stairs!) {
          const others = live.agents.filter((a) => a !== agent).map((a) => a.position);
          expect(
            resolveObservatoryGridPath(live, agent.position, s.entry, assets, others, tile).at(-1)
          ).toEqual(s.entry);
          expect(
            resolveObservatoryGridPath(live, s.exit, agent.position, assets, others, tile).at(-1)
          ).toEqual(agent.position);
        }
    }
  });
  it('distributes spare rooms by demand across floors, retaining named rooms and assignments', async () => {
    const blank = (m: ObservatoryMap) => ({
      ...empty(m),
      rooms: m.rooms.map((r, i) =>
        passage(r) || r.name === 'Runtime Lab'
          ? r
          : { ...r, kind: 'workspace' as const, name: 'Manual Room ' + i, runtime: undefined }
      ),
    });
    const start = layout(blank(first), blank(second));
    const p = await redesignBuilding(start, setups, assets, 'balanced');
    expect(p.message).toBe('');
    const names = p.levels.map((f) => f.changes.map((c) => c.name));
    expect(names[0]).toContain('Runtime Lab');
    expect(names[0]).toContain('Reception');
    expect(names[1]).not.toContain('Reception');
    for (const list of names) {
      expect(list).toContain('Pantry');
      expect(list).toContain('Team workspace');
    }
    for (const f of p.levels)
      for (const c of f.changes) {
        if (c.previousName) expect(c.added.length).toBeGreaterThan(0);
      }
    expect((await redesignBuilding(start, setups, assets)).layout.world).toEqual(p.layout.world);
  }, 15000);
  it('does not rename or change the purpose of a furnished, assigned or workflow room', async () => {
    const m = {
      ...first,
      rooms: first.rooms.map((r, i) => (passage(r) ? r : { ...r, name: 'Room ' + i })),
    };
    const p = await redesignBuilding(layout(m), setups, assets);
    expect(p.levels).toHaveLength(1);
    expect(p.levels[0].after.stairs).toBeUndefined();
    expect(p.layout.world.maps[0].rooms).toEqual(m.rooms);
  });
  it('refuses the entire edit for a sealed room or a missing landing on another floor', async () => {
    for (const blocked of [
      { ...empty(second), rooms: [] },
      {
        ...second,
        rooms: second.rooms.map((r, i) =>
          i
            ? r
            : { ...r, wallDoors: [], wallOpenings: [], wallEdgeOpenings: [], wallTileOpenings: [] }
        ),
      },
    ]) {
      const draft = layout(first, blocked);
      const p = await redesignBuilding(draft, setups, assets);
      expect(p.message).toContain(second.name);
      expect(p.layout).toBe(draft);
      expect(p.levels).toEqual([]);
    }
  });
  it('keeps standing homes off the only aisle after filling the last desk', async () => {
    const draft = layout(
      ...source.world.maps.map((m, i) => ({
        ...empty(m),
        id: 'map:floor' + i,
        objects: m.objects.filter((o) => m.rooms.some((r) => r.id === o.roomId && passage(r))),
      }))
    );
    const p = await redesignBuilding(draft, setups, assets, 'detailed');
    const { maps, seats } = placeRoster(
      p.layout,
      Array.from({ length: 14 }, (_, i) => ({ id: 'person' + i, name: 'Test ' + i })),
      assets
    );
    expect(seats.size).toBe(14);
    for (const m of maps)
      for (const agent of m.agents) {
        const others = m.agents.filter((a) => a !== agent).map((a) => a.position);
        for (const s of m.stairs!) {
          expect(
            resolveObservatoryGridPath(m, agent.position, s.entry, assets, others, tile).at(-1)
          ).toEqual(s.entry);
          expect(
            resolveObservatoryGridPath(m, s.exit, agent.position, assets, others, tile).at(-1)
          ).toEqual(agent.position);
        }
      }
  });
  it('checks both transfer paths with floor-local ids and keeps all corridor props', async () => {
    const maps = [first, second, { ...first, id: 'map:third' }, { ...second, id: 'map:fourth' }];
    const p = await redesignBuilding(layout(...maps), setups, assets, 'open');
    expect(p.message).toBe('');
    expect(p.levels.map((l) => l.after.stairs?.map((s) => s.level))).toEqual([
      [2],
      [1, 3],
      [2, 4],
      [3],
    ]);
    for (const { before, after, network } of p.levels) {
      for (const r of before.rooms.filter(passage))
        expect(after.objects.filter((o) => o.roomId === r.id)).toEqual(
          before.objects.filter((o) => o.roomId === r.id)
        );
      if (after.stairs?.length === 2)
        for (const flight of after.stairs) {
          const next = after.stairs.find((s) => s !== flight)!;
          expect(
            network.routes.some(
              (path) =>
                path[0] === flight.exit &&
                path.at(-1)?.x === next.entry.x &&
                path.at(-1)?.y === next.entry.y
            )
          ).toBe(true);
        }
    }
  }, 15000);
});
