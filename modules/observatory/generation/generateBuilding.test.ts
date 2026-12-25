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
import { departments } from '../live/departments';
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
  it.each(['gallery', 'wings', 'split'] as const)(
    'reserves reachable department rooms in a %s and retains the draft actors',
    async (arrangement) => {
      const teams = [
        { department: 'Engineering' as const, count: 2 },
        { department: 'Quality Assurance' as const, count: 2 },
        { department: 'Leadership' as const, count: 1 },
        { department: 'Research' as const, count: 1 },
        { department: 'Support' as const, count: 2 },
      ];
      const p = await generateBuilding(source, setups, assets, { ...brief, teams, arrangement });
      const saved = validateObservatoryLayout(JSON.parse(JSON.stringify(p.layout))).layout!;
      expect(saved.world.maps).toHaveLength(2);
      expect(residentsOf(saved)).toHaveLength(residentsOf(source).length);
      expect(saved.world.maps[0].rooms.some((r) => r.runtime?.department === 'Support')).toBe(true);
      const people = teams.flatMap(({ department, count }) =>
        Array.from({ length: count }, (_, i) => ({
          department,
          id: 'live-' + department + i,
          name: 'Person',
        }))
      );
      const stations = workstations(saved, assets);
      const assignments = organize(people, stations, []);
      expect(organize([...people].reverse(), stations, assignments)).toEqual(assignments);
      const roster = placeRoster(saved, people, assets, { assignments, stations });
      expect(roster.seats.size).toBe(people.length);
      for (const { department, count } of teams) {
        expect(stations.filter((s) => s.department === department)).toHaveLength(count);
      }
      for (const a of assignments) {
        const floor = roster.maps.find((m) => m.id === a.home?.floor)!;
        expect(floor.rooms.find((r) => r.id === a.home?.room)?.runtime?.department).toBe(
          a.department
        );
        const actor = floor.agents.find((agent) => agent.runtime?.targetObjectId === a.home?.desk)!;
        const occupied = floor.agents
          .filter((other) => other !== actor)
          .map((other) => other.position);
        const stairs = floor.stairs![0];
        expect(
          resolveObservatoryGridPath(
            floor,
            actor.position,
            stairs.entry,
            assets,
            occupied,
            tile
          ).at(-1)
        ).toEqual(stairs.entry);
        expect(
          resolveObservatoryGridPath(floor, stairs.exit, actor.position, assets, occupied, tile).at(
            -1
          )
        ).toEqual(actor.position);
      }
    },
    45000
  );
  it('furnishes split teams and extra seats without putting roster identities into the draft', async () => {
    const teams = [
      { department: 'Engineering' as const, count: 7 },
      { department: 'Finance' as const, count: 1 },
    ];
    const p = await generateBuilding(
      blank,
      setups,
      assets,
      { ...brief, teams, spare: 1, levels: 1 },
      'detailed'
    );
    expect(residentsOf(p.layout)).toHaveLength(0);
    const desks = workstations(p.layout, assets);
    expect(desks.filter((s) => s.department === 'Engineering')).toHaveLength(8);
    expect(
      new Set(desks.filter((s) => s.department === 'Engineering').map((s) => s.room)).size
    ).toBe(2);
    expect(desks.filter((s) => s.department === 'Finance')).toHaveLength(2);
  }, 30000);

  it('fits unequal teams and all twelve department types without borrowing shared desks', async () => {
    const teams = departments.map((department, i) => ({
      department,
      count: [9, 5, 4, 4, 3, 3, 3, 2, 2, 1, 1, 1][i],
    }));
    const p = await generateBuilding(source, setups, assets, { ...brief, teams }, 'detailed', 2);
    const stations = workstations(p.layout, assets);
    for (const { department, count } of teams) {
      expect(stations.filter((s) => s.department === department)).toHaveLength(count);
    }
  }, 45000);

  it.each([1, 12])(
    'keeps sixty desks usable for %i departments at the five-level limit',
    async (count) => {
      const teams = departments
        .slice(0, count)
        .map((department) => ({ department, count: 60 / count }));
      const p = await generateBuilding(blank, setups, assets, { ...brief, teams }, 'balanced');
      const stations = workstations(p.layout, assets).filter((s) => s.department);
      for (const { department, count } of teams)
        expect(stations.filter((s) => s.department === department)).toHaveLength(count);
      expect(stations).toHaveLength(60);
      expect(p.levels.map((l) => stations.filter((s) => s.floor === l.after.id).length)).toEqual([
        12, 12, 12, 12, 12,
      ]);
    },
    45000
  );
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
