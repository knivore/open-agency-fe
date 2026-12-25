import { describe, expect, it } from 'vitest';
import published from '../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { furnitureGroups } from '../engine/world/furnitureCombinations';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { navigationMaps, passage, stairIssues } from '../engine/world/stairs';
import { pointInRoom } from '../engine/world/roomShape';
import {
  resolveObservatoryGridPath,
  isObservatoryGridWalkable,
} from '../engine/rendering/agentBehaviorTargets';
import { organize } from '../live/organization';
import { workstations } from '../live/stations';
import { placeRoster } from '../live/placement';
import { buildingSize, type Brief } from './buildingPlan';
import { generateBuilding, residentsOf } from './generateBuilding';
import { traceWalk } from './redesignBuilding';

const source = validateObservatoryLayout(published).layout!;
const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const setups = [...furnitureGroups.flatMap((g) => g.options)];
const brief: Brief = { levels: 0, desks: 10, arrangement: 'auto' };
const blank = { ...source, world: { ...source.world, maps: [] } };
const tile = source.world.grid.tileSize;

describe('new building', () => {
  it('sizes for the full roster and rejects impossible requests before replacing a draft', async () => {
    expect(buildingSize({ ...brief, desks: 1 }, 14)).toEqual({ levels: 3, desks: 14 });
    expect(() => buildingSize({ ...brief, levels: 1, desks: 14 }, 0)).toThrow('at least 2');
    expect(() => buildingSize({ ...brief, levels: -1 }, 0)).toThrow();
    await expect(generateBuilding(source, [], assets, brief)).rejects.toThrow('workstation');
  });
  it('keeps shared levels connected when there are more floors than desks', async () => {
    const p = await generateBuilding(
      blank,
      setups,
      assets,
      { ...brief, desks: 1, levels: 5 },
      'open'
    );
    expect(p.levels.map((l) => l.after.stairs?.length)).toEqual([1, 2, 2, 2, 1]);
    expect(
      p.levels.every((l) => l.changes.length >= 4 && l.changes.every((c) => c.added.length))
    ).toBe(true);
  }, 30000);
  it.each(['gallery', 'wings', 'split'] as const)(
    'generates a furnished %s from an empty world',
    async (arrangement) => {
      const p = await generateBuilding(
        blank,
        setups,
        assets,
        { ...brief, desks: 12, arrangement, levels: 1 },
        'detailed'
      );
      const [floor] = p.levels;
      expect(floor.after.stairs).toBeUndefined();
      expect(floor.after.rooms.some(passage)).toBe(true);
      expect(
        floor.after.objects.filter((o) => o.runtime?.role === 'workstation-seat').length
      ).toBeGreaterThanOrEqual(12);
      expect(floor.changes.every((c) => c.added.length)).toBe(true);
      expect(p.layout.metadata?.status).toBe('draft');
      for (const room of floor.after.rooms) {
        if (!room.recess) continue;
        const b = room.bounds;
        const corner = {
          x: b.x + (room.recess.side === 'east' ? b.width - 1 : 0),
          y: b.y + b.height - 1,
        };
        expect(pointInRoom(corner, room)).toBe(false);
        expect(isObservatoryGridWalkable(floor.after, corner, assets)).toBe(false);
      }
    },
    30000
  );
  it('rebuilds all floors, preserves people, and keeps the return route clear with seats occupied', async () => {
    const copy = structuredClone(source);
    const p = await generateBuilding(source, setups, assets, { ...brief, desks: 15 });
    expect(p.source).toBe(source);
    expect(source).toEqual(copy);
    expect(p.layout.world.maps).toHaveLength(3);
    expect(
      residentsOf(p.layout)
        .map((a) => a.id)
        .sort()
    ).toEqual(
      residentsOf(source)
        .map((a) => a.id)
        .sort()
    );
    const saved = validateObservatoryLayout(JSON.parse(JSON.stringify(p.layout))).layout!;
    expect(saved.world.maps.every((m) => !m.stairs)).toBe(true);
    const rebuilt = navigationMaps(saved.world.maps, assets, tile);
    for (const [j, m] of rebuilt.entries()) {
      expect(m.stairs).toEqual(p.levels[j].after.stairs);
      expect(stairIssues(rebuilt, j)).toEqual([]);
      for (const a of m.agents)
        expect(m.objects.find((o) => o.id === a.runtime?.targetObjectId)?.runtime?.role).toBe(
          'workstation'
        );
    }
    for (const a of [0, 2]) {
      const stop = (level: number) => ({ level, room: p.levels[level].changes[0].id });
      expect(traceWalk(p.levels, assets, tile, stop(a), stop(2 - a))?.flights).toBe(2);
    }
    const people = Array.from({ length: 15 }, (_, j) => ({
      id: String(j),
      name: 'Test ' + j,
      department: 'General' as const,
    }));
    const stations = workstations(saved, assets);
    const assignments = organize(people, stations, []);
    const roster = placeRoster(saved, people, assets, { assignments, stations });
    expect(roster.seats.size).toBe(15);
    for (const m of roster.maps)
      for (const a of m.agents) {
        expect(a.runtime?.targetObjectId).toBeTruthy();
        expect(m.rooms.find((r) => r.id === a.roomId)?.runtime?.role).toBe('team-workspace');
        const taken = m.agents.filter((other) => other !== a).map((other) => other.position);
        for (const s of m.stairs!) {
          expect(
            resolveObservatoryGridPath(m, a.position, s.entry, assets, taken, tile).at(-1)
          ).toEqual(s.entry);
          expect(
            resolveObservatoryGridPath(m, s.exit, a.position, assets, taken, tile).at(-1)
          ).toEqual(a.position);
        }
      }
  }, 45000);
});
