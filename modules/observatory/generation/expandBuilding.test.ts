import { describe, expect, it } from 'vitest';
import published from '../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { furnitureGroups } from '../engine/world/furnitureCombinations';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { organize } from '../live/organization';
import { workstations } from '../live/stations';
import type { Resident } from '../live/activity';
import { type Brief } from './buildingPlan';
import { generateBuilding } from './generateBuilding';
import { expansionNeeds, expandBuilding } from './expandBuilding';

const source = validateObservatoryLayout(published).layout!;
const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const setups = [...furnitureGroups.flatMap((g) => g.options)];
const brief: Brief = { levels: 0, desks: 10, arrangement: 'auto' };
const blank = { ...source, world: { ...source.world, maps: [] } };

const staff = (count: number, department: Resident['department'] = 'Engineering') =>
  Array.from({ length: count }, (_, i) => ({ id: department + i, department }));
async function office(count: number) {
  return (
    await generateBuilding(blank, setups, assets, {
      ...brief,
      teams: [{ department: 'Engineering', count }],
      levels: 1,
    })
  ).layout;
}
describe('adaptive expansion', () => {
  it('avoids storing a partial expansion when a previous floor has a sealed room', async () => {
    const layout = await office(1);
    const map = layout.world.maps[0];
    const team = map.rooms.find((r) => r.runtime?.department === 'Engineering')!;
    team.wallDoors = [];
    team.wallOpenings = [];
    const proposal = await expandBuilding(layout, setups, assets, staff(1, 'Support'), []);
    expect(proposal.levels).toEqual([]);
    expect(proposal.layout).toBe(layout);
    expect(proposal.message).toMatch(/entrance|clear|connect/i);
  }, 15000);
  it('refuses invalid spare counts and rejects non-boolean seating settings', async () => {
    const plan = await expandBuilding(source, setups, assets, staff(1), [], 3);
    expect(plan.layout).toBe(source);
    expect(plan.message).toMatch(/spare/);
    expect(
      validateObservatoryLayout({ ...source, world: { ...source.world, preserveHomes: 'no' } })
        .issues
    ).toContainEqual(expect.objectContaining({ path: 'world.preserveHomes' }));
  });
  it('counts a cross-team pin once and protects spare desks from another team', async () => {
    const layout = await office(2);
    const stations = workstations(layout, assets);
    const desk = stations.find((s) => s.department === 'Engineering')!;
    const saved = [
      {
        ...staff(1, 'Finance')[0],
        pinned: true as const,
        home: { floor: desk.floor, room: desk.room, desk: desk.desk },
      },
    ];
    const result = expansionNeeds(layout, assets, [...staff(2), ...staff(1, 'Finance')], saved, 0);
    expect(result.teams).toMatchObject([
      { department: 'Engineering', count: 2, needed: 1 },
      { department: 'Finance', count: 1, needed: 0 },
    ]);
    expect(expansionNeeds(layout, assets, staff(1), [], 1).teams[0].needed).toBe(0);
    expect(expansionNeeds(layout, assets, staff(1), [], 2).teams[0].needed).toBe(1);
  });
  it('leaves sufficient offices unchanged and reuses shared seats in the original office', async () => {
    const plan = await expandBuilding(source, setups, assets, staff(2), []);
    expect(plan.layout).toBe(source);
    expect(plan.levels).toEqual([]);
    expect(plan.message).toMatch(/enough/i);
  });
  it('expands the furnished original office for future hires once, with or without live homes', async () => {
    const people = [
      ...staff(3),
      ...staff(2, 'Creative'),
      ...staff(1, 'Leadership'),
      ...staff(1, 'Support'),
      ...staff(1, 'Finance'),
    ];
    const old = organize(people, workstations(source, assets), []);
    for (const saved of [old, []]) {
      const result = await expandBuilding(source, setups, assets, people, saved, 1);
      expect(result.message).toBe('');
      expect(result.layout.world.maps.slice(0, source.world.maps.length)).toEqual(
        source.world.maps
      );
      expect(
        expansionNeeds(result.layout, assets, people, saved, 1).teams.every((t) => !t.needed)
      ).toBe(true);
      const next = organize(people, workstations(result.layout, assets), saved, undefined, true);
      if (saved.length) expect(next).toEqual(old);
    }
  }, 30000);
  it('protects an occupied shared desk when growing a team and keeps an existing level ID collision-free', async () => {
    const layout = await office(1);
    const map = layout.world.maps[0];
    map.id = 'map:built-2';
    const people = [...staff(1), ...staff(1, 'Support')];
    const old = organize(people, workstations(layout, assets), []);
    expect(old.every((a) => a.home)).toBe(true);
    const result = await expandBuilding(layout, setups, assets, people, old);
    expect(result.message).toBe('');
    const next = organize(people, workstations(result.layout, assets), old, undefined, true);
    expect(next).toEqual(old);
    expect(result.layout.world.maps[1].id).not.toBe(map.id);
    expect(expansionNeeds(result.layout, assets, people, next).teams.every((t) => !t.needed)).toBe(
      true
    );
  }, 15000);
  it('extends a crowded exterior team room without losing access to original equipment', async () => {
    const layout = await office(1);
    const before = layout.world.maps[0];
    // Leave an unused strip east of Engineering, beside the main corridor.
    const team = before.rooms.find((r) => r.runtime?.department === 'Engineering')!;
    const strip = before.rooms.find(
      (r) => r.bounds.x >= team.bounds.x + team.bounds.width && r.bounds.y === team.bounds.y
    )!;
    before.rooms = before.rooms.filter((r) => r !== strip);
    before.objects = before.objects.filter((o) => o.roomId !== strip.id);
    const plan = await expandBuilding(layout, setups, assets, staff(4), []);
    expect(plan.message).toBe('');
    expect(plan.layout.world.maps).toHaveLength(1);
    const after = plan.layout.world.maps[0];
    expect(after.objects.slice(0, before.objects.length)).toEqual(before.objects);
    expect(
      workstations(plan.layout, assets).filter((s) => s.department === 'Engineering')
    ).toHaveLength(4);
    expect(
      after.rooms.some(
        (room, i) =>
          room.bounds.width > before.rooms[i].bounds.width ||
          room.bounds.height > before.rooms[i].bounds.height
      )
    ).toBe(true);
  });
  it('uses a vacant room for a new department and leaves authored spaces alone', async () => {
    const layout = await office(2);
    const floor = layout.world.maps[0];
    const spare = floor.rooms.find((r) => r.name === 'Meeting room')!;
    floor.objects = floor.objects.filter((o) => o.roomId !== spare.id);
    spare.name = 'Spare room';
    const result = await expandBuilding(
      layout,
      setups,
      assets,
      [...staff(2), ...staff(2, 'Creative')],
      []
    );
    expect(result.message).toBe('');
    expect(result.layout.world.maps).toHaveLength(1);
    expect(
      workstations(result.layout, assets)
        .filter((s) => s.department === 'Creative')
        .map((s) => s.room)
    ).toEqual([spare.id, spare.id]);
    expect(result.layout.world.maps[0].rooms.filter((r) => r.id !== spare.id)).toEqual(
      floor.rooms.filter((r) => r.id !== spare.id)
    );
  });
  it('appends connected floors for new teams without replacing old maps or leaking identities', async () => {
    const layout = await office(1);
    const people = [...staff(1), ...staff(14, 'Marketing')];
    const plan = await expandBuilding(layout, setups, assets, people, []);
    expect(plan.message).toBe('');
    expect(plan.layout.world.maps.length).toBeGreaterThan(1);
    expect(plan.layout.world.maps[0].objects).toEqual(layout.world.maps[0].objects);
    const ids = plan.layout.world.maps.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(plan.levels.map((l) => l.after.stairs?.length)).toEqual([1, 2, 1]);
    expect(plan.layout.world.maps.some((m) => m.stairs)).toBe(false);
    const stations = workstations(plan.layout, assets);
    expect(stations.filter((s) => s.department === 'Marketing')).toHaveLength(14);
    expect(JSON.stringify(plan.layout)).not.toContain('Marketing0');
    expect(organize(people, stations, []).every((a) => a.home)).toBe(true);
  }, 30000);
  it('rejects partial proposals when more space is needed than the building supports', async () => {
    const layout = await office(1);
    const result = await expandBuilding(layout, setups, assets, staff(70, 'Support'), []);
    expect(result.layout).toBe(layout);
    expect(result.levels).toHaveLength(0);
    expect(result.message).toMatch(/level|capacity|limit/i);
  });
  it('adds a linked desk in place, keeping every original item and assigned chair', async () => {
    const layout = await office(1);
    // A hand-edited room with only the original workstation has a clear second bay.
    const floor = layout.world.maps[0];
    const room = floor.rooms.find((r) => r.runtime?.department === 'Engineering')!;
    const desk = floor.objects.find(
      (o) => o.roomId === room.id && o.runtime?.role === 'workstation'
    )!;
    floor.objects = floor.objects.filter(
      (o) => o.roomId !== room.id || o.runtime?.setupId === desk.runtime?.setupId
    );
    const snapshot = structuredClone(layout);
    const existing = workstations(layout, assets);
    const saved = organize(staff(1), existing, []);
    const result = await expandBuilding(layout, setups, assets, staff(2), saved);
    expect(result.message).toBe('');
    expect(layout).toEqual(snapshot);
    const after = result.layout.world.maps[0];
    expect(result.layout.world.maps).toHaveLength(1);
    expect(after.rooms).toEqual(layout.world.maps[0].rooms);
    expect(after.objects.slice(0, layout.world.maps[0].objects.length)).toEqual(
      layout.world.maps[0].objects
    );
    const stations = workstations(result.layout, assets);
    expect(stations.filter((s) => s.department === 'Engineering')).toHaveLength(2);
    expect(organize(staff(2), stations, saved, undefined, true)[0].home).toEqual(saved[0].home);
    expect(result.layout.world.preserveHomes).toBe(true);
    expect((await expandBuilding(result.layout, setups, assets, staff(2), saved)).layout).toBe(
      result.layout
    );
  });
});
