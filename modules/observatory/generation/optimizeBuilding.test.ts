import { expect, it } from 'vitest';
import published from '../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { furnitureGroups } from '../engine/world/furnitureCombinations';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { organize } from '../live/organization';
import { workstations } from '../live/stations';
import type { Resident } from '../live/activity';
import { type Brief } from './buildingPlan';
import { generateBuilding } from './generateBuilding';
import { expandBuilding } from './expandBuilding';
import { optimizeBuilding, utilization, roomKey } from './optimizeBuilding';

const source = validateObservatoryLayout(published).layout!;
const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const setups = [...furnitureGroups.flatMap((g) => g.options)];
const brief: Brief = { levels: 0, desks: 10, arrangement: 'auto' };
const blank = { ...source, world: { ...source.world, maps: [] } };

const staff = (count: number, department: Resident['department'] = 'Engineering') =>
  Array.from({ length: count }, (_, i) => ({ id: department + i, department }));

async function office(count = 2) {
  const main = (
    await generateBuilding(blank, setups, assets, {
      ...brief,
      teams: [{ department: 'Engineering', count }],
      levels: 1,
    })
  ).layout;
  const first = main.world.maps[0];
  const second = structuredClone(first);
  second.id = 'map:annex';
  second.name = 'Level 2 - Annex';
  main.world.maps.push(second);
  return main;
}
it('reports reachable seats and protects a cross-team pin even when room and object ids repeat', async () => {
  const layout = await office();
  const desk = workstations(layout, assets).find(
    (s) => s.floor === 'map:annex' && s.department === 'Engineering'
  )!;
  const people = staff(1, 'Research');
  const saved = [
    {
      ...people[0],
      pinned: true as const,
      home: { floor: desk.floor, room: desk.room, desk: desk.desk },
    },
  ];
  const result = utilization(layout, assets, people, saved);
  expect(result.floors.map((f) => f.occupied)).toEqual([0, 1]);
  expect(result.floors[1].rooms.find((r) => r.id === desk.room)).toMatchObject({
    occupied: 1,
    capacity: 2,
    protected: true,
  });
  expect(result.floors[0].rooms.find((r) => r.id === desk.room)).toMatchObject({
    occupied: 0,
    capacity: 2,
    protected: false,
  });
  expect(result.unseated).toBe(0);
});
it('reserves an unused furnished upper level intact, then restores its exact map and stair connections', async () => {
  const layout = await office();
  const snapshot = structuredClone(layout);
  const people = staff(2);
  const saved = organize(people, workstations(layout, assets), []);
  const plan = await optimizeBuilding(layout, setups, assets, people, saved);
  expect(plan.message).toBe('');
  expect(plan.layout.world.maps).toEqual([snapshot.world.maps[0]]);
  expect(plan.layout.world.reserveFloors).toEqual([snapshot.world.maps[1]]);
  expect(plan.levels[0].after.stairs ?? []).toHaveLength(0);
  expect(plan.after.assignments).toEqual(saved);
  expect(layout).toEqual(snapshot);
  expect(JSON.stringify(plan.layout)).not.toContain('Engineering0');
  const restored = await optimizeBuilding(plan.layout, setups, assets, people, saved, {
    restore: true,
  });
  expect(restored.message).toBe('');
  expect(restored.layout.world.maps).toEqual(snapshot.world.maps);
  expect(restored.layout.world.reserveFloors).toBeUndefined();
  expect(restored.levels.map((l) => l.after.stairs?.length)).toEqual([1, 1]);
  expect(restored.after.assignments).toEqual(saved);
});
it('rejects duplicate and malformed reserve maps on import', async () => {
  const layout = await office();
  for (const reserveFloors of [[layout.world.maps[0]], [{ id: 'map:test' }], 'bad']) {
    expect(
      validateObservatoryLayout({ ...layout, world: { ...layout.world, reserveFloors } }).layout
    ).toBeUndefined();
  }
});
it('rebalances a departed department into a growing team before asking for more desks', async () => {
  const layout = await office(2);
  const [floor] = layout.world.maps;
  layout.world.maps = [floor];
  const room = floor.rooms.find((r) => r.runtime?.department === 'Engineering')!;
  const people = staff(2, 'Research');
  const saved = organize(people, workstations(layout, assets), []);
  const result = await optimizeBuilding(layout, setups, assets, people, saved);
  expect(result.message).toBe('');
  expect(result.layout.world.maps[0].rooms.find((r) => r.id === room.id)).toMatchObject({
    name: 'Research',
    runtime: { department: 'Research' },
  });
  expect(result.layout.world.maps[0].objects).toEqual(floor.objects);
  expect(result.after.teams[0].needed).toBe(0);
  expect(result.after.assignments.map((a) => a.home)).toEqual(saved.map((a) => a.home));
  const locked = await optimizeBuilding(layout, setups, assets, people, saved, {
    locks: new Set([roomKey(floor.id, room.id)]),
  });
  expect(locked.layout).toBe(layout);
});
it('retains the last pantry, workflow rooms, draft agents, spare capacity and manually locked rooms', async () => {
  const layout = await office();
  const [first, second] = layout.world.maps;
  const pantry = first.rooms.find((r) => r.name === 'Pantry')!;
  const person = staff(2);
  const saved = organize(person, workstations(layout, assets), []);
  const run = (options = {}) => optimizeBuilding(layout, setups, assets, person, saved, options);
  expect((await run({ locks: new Set([roomKey(second.id, pantry.id)]) })).layout).toBe(layout);
  expect((await run({ spare: 1 })).layout).toBe(layout);
  second.agents = [structuredClone(source.world.maps[0].agents[0])];
  expect((await run()).layout).toBe(layout);
  second.agents = [];
  second.rooms[0].runtime = { workflowId: 'test' };
  expect((await run()).layout).toBe(layout);
  delete second.rooms[0].runtime;
  first.objects = first.objects.filter((o) => o.roomId !== pantry.id);
  pantry.name = 'Print room';
  expect((await run()).layout).toBe(layout);
});
it('uses safe empty space to provide a missing local facility without moving fixtures', async () => {
  const layout = await office();
  const [floor] = layout.world.maps;
  layout.world.maps = [floor];
  const pantry = floor.rooms.find((r) => r.name === 'Pantry')!;
  floor.objects = floor.objects.filter((o) => o.roomId !== pantry.id);
  pantry.name = 'Spare room';
  const result = await optimizeBuilding(layout, setups, assets, staff(2), []);
  expect(result.message).toBe('');
  expect(result.layout.world.maps[0].objects.slice(0, floor.objects.length)).toEqual(floor.objects);
  expect(result.layout.world.maps[0].rooms.find((r) => r.id === pantry.id)?.name).toBe('Pantry');
  expect(result.layout.world.maps[0].objects.some((o) => o.roomId === pantry.id)).toBe(true);
  expect(result.after.access.covered).toBeGreaterThan(result.before.access.covered);
  expect(result.after.access.walks.every((w) => w.steps >= 0)).toBe(true);
  expect((await optimizeBuilding(result.layout, setups, assets, staff(2), [])).layout).toBe(
    result.layout
  );
});
it('restores reserve capacity before generating new floors, without changing its IDs or duplicating saved maps', async () => {
  const layout = await office();
  const people = staff(2);
  const homes = organize(people, workstations(layout, assets), []);
  const smaller = await optimizeBuilding(layout, setups, assets, people, homes);
  const bigger = await expandBuilding(smaller.layout, setups, assets, staff(4), homes);
  expect(bigger.message).toBe('');
  expect(bigger.layout.world.maps).toEqual(layout.world.maps);
  expect(bigger.layout.world.reserveFloors).toBeUndefined();
  const fresh = await generateBuilding(smaller.layout, setups, assets, {
    ...brief,
    levels: 1,
    desks: 1,
  });
  expect(fresh.layout.world.reserveFloors).toBeUndefined();
}, 20000);
it('releases only the surplus satellite office of an active department and respects its spare buffer', async () => {
  const layout = await office();
  const people = [...staff(2), ...staff(2, 'Research')];
  const homes = organize(staff(2), workstations(layout, assets), []);
  const result = await optimizeBuilding(layout, setups, assets, people, homes);
  expect(result.message).toBe('');
  expect(result.layout.world.maps[0]).toEqual(layout.world.maps[0]);
  expect(result.after.assignments.slice(0, 2)).toEqual(homes);
  expect(result.after.teams.map((t) => t.needed)).toEqual([0, 0]);
  expect(result.layout.world.maps[1].objects).toEqual(layout.world.maps[1].objects);
  expect(result.layout.world.maps[1].rooms.some((r) => r.runtime?.department === 'Research')).toBe(
    true
  );
  expect((await optimizeBuilding(layout, setups, assets, people, homes, { spare: 1 })).layout).toBe(
    layout
  );
});
it('keeps levels with active workflow bindings even in a corridor', async () => {
  const layout = await office();
  const hall = layout.world.maps[1].rooms.find(
    (r) => r.name.toLowerCase().includes('corridor') || r.name.toLowerCase().includes('hall')
  )!;
  hall.runtime = { workflowId: 'test' };
  expect((await optimizeBuilding(layout, setups, assets, staff(1), [])).layout).toBe(layout);
});
it('measures outdoor crossings separately from stairs when estimating amenity trips', async () => {
  const layout = await office();
  const [first, second] = layout.world.maps;
  const pantry = first.rooms.find((r) => r.name === 'Pantry')!;
  pantry.name = 'Spare room';
  first.objects = first.objects.filter((o) => o.roomId !== pantry.id);
  second.building = 'Studio';
  const { access } = utilization(layout, assets, staff(2), []);
  const trip = access.walks.find((w) => w.group === 'Pantry');
  expect(trip?.outdoors).toBe(1);
  expect(trip?.flights).toBe(0);
  expect(access.outdoors).toBeGreaterThanOrEqual(2);
});
it('keeps a well-used annex even with no assigned desks and ignores short observations', async () => {
  const layout = await office();
  const [first, annex] = layout.world.maps;
  const home = organize(staff(2), workstations(layout, assets), []);
  const pantry = annex.rooms.find((r) => r.name === 'Pantry')!;
  const signal = { key: roomKey(annex.id, pantry.id), elapsed: 60000, personMs: 52000, entries: 9 };
  const run = (elapsed: number) =>
    optimizeBuilding(layout, setups, assets, staff(2), home, {
      observations: [{ ...signal, elapsed }],
    });
  expect((await run(60000)).layout).toBe(layout);
  expect((await run(3000)).layout.world.maps).toEqual([first]);
});
it('adds a second heavily used facility only in an empty room and honors a protection lock', async () => {
  const layout = await office();
  const [floor] = layout.world.maps;
  layout.world.maps = [floor];
  const pantry = floor.rooms.find((r) => r.name === 'Pantry')!;
  const spare = floor.rooms.find((r) => r.name.includes('Meeting') || r.name.includes('Lounge'))!;
  expect(spare).toBeDefined();
  floor.objects = floor.objects.filter((o) => o.roomId !== spare.id);
  spare.name = 'Spare room';
  delete spare.runtime;
  const observations = [
    { key: roomKey(floor.id, pantry.id), elapsed: 60000, personMs: 108000, entries: 11 },
  ];
  const plan = await optimizeBuilding(layout, setups, assets, staff(2), [], { observations });
  expect(plan.layout.world.maps[0].rooms.filter((r) => r.name.startsWith('Pantry'))).toHaveLength(
    2
  );
  expect(plan.layout.world.maps[0].objects.slice(0, floor.objects.length)).toEqual(floor.objects);
  expect(
    (
      await optimizeBuilding(layout, setups, assets, staff(2), [], {
        observations,
        locks: new Set([roomKey(floor.id, spare.id)]),
      })
    ).layout
  ).toBe(layout);
});
