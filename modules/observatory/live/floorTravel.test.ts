import { describe, it, expect } from 'vitest';
import bundled from '../layouts/publishedLayout.json';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import {
  resolveObservatoryGridPath,
  resolvePassingPath,
} from '../engine/rendering/agentBehaviorTargets';
import { campusPlan, sites } from '../generation/campus';
import { flightAt } from '../engine/world/stairs';
import {
  advanceTrip,
  advanceTrips,
  buildingRoutes,
  floorStates,
  travelFloor,
  tripFloor,
  travelTarget,
  type Trip,
} from './floorTravel';
import { gardenTrip, groupTrip, gardenScheduler } from './gardenTrip';
import { basicGrounds } from '../world-sim/grounds';
import { placeRoster } from './placement';
import { createIdleVisits } from './idleVisits';
import { createFloorSimulation } from './simulation';
import type { Work } from './activity';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const layout = validateObservatoryLayout(bundled).layout!;
const people = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'Agent ' + i }));
const plan = placeRoster(layout, people, assets);
const { maps, ids } = plan;
const tile = layout.world.grid.tileSize;
const routeTo = buildingRoutes(plan, assets, tile);
const now = Date.parse('2026-08-01T03:00:00Z');
const pulse = (elapsed = 0) => ({ elapsed, now: now + elapsed, reduced: false });
const task: Work = {
  agentId: 'p1',
  status: 'running',
  key: 'run:example',
  title: 'Report',
  approval: false,
  handoff: {
    from: 'p2',
    to: 'p1',
    sequence: 5,
    timestamp: new Date(now).toISOString(),
    completed: false,
  },
};
const simulate = maps.map((map) => createFloorSimulation(map, ids, assets, tile));

describe('corridor stairs', () => {
  it('clears a head-on crossing in the Level 2 aisle without using an occupied seat', () => {
    const map = maps[1];
    const a = { x: 19, y: 8 };
    const b = { x: 19, y: 7 };
    const desk = { x: 17, y: 6 };
    const table = { x: 28, y: 20 };
    const path = (from: typeof a, to: typeof a, avoid: (typeof a)[]) =>
      resolveObservatoryGridPath(map, from, to, assets, avoid, tile);
    expect(path(a, desk, [b])).toEqual([]);
    expect(path(b, table, [a])).toEqual([]);
    const detour = resolvePassingPath(map, a, desk, b, table, assets, tile, [b], [table]);
    expect(detour.length).toBeGreaterThan(0);
    const side = detour.at(-1)!;
    expect(path(a, side, [b])).toEqual(detour);
    expect(path(b, table, [side]).at(-1)).toEqual(table);
    expect(path(side, desk, [table]).at(-1)).toEqual(desk);
    expect(
      resolvePassingPath(map, a, desk, b, table, assets, tile, [b], [side])
    ).not.toContainEqual(side);
    expect(resolvePassingPath(map, a, desk, b, b, assets, tile, [b], [])).toEqual([]);
  });

  it('links adjacent levels in both directions, with no exit on a single floor', () => {
    const first = layout.world.maps[0];
    const build = (count: number) =>
      placeRoster(
        {
          ...layout,
          world: {
            ...layout.world,
            maps: Array.from({ length: count }, (_, i) => ({ ...first, id: 'map:f' + i })),
          },
        },
        [],
        assets
      ).maps;
    expect(build(1)[0].stairs).toBeUndefined();
    const three = build(3);
    expect(three.map((m) => m.stairs?.map((f) => f.level))).toEqual([[2], [1, 3], [2]]);
    for (const flight of three[1].stairs!) {
      expect(flightAt(three[1].stairs!, { x: flight.x + 0.5, y: flight.y - 0.25 })).toBe(flight);
      expect(
        flightAt(three[1].stairs!, { x: flight.x + flight.width - 0.1, y: flight.y + 0.5 })
      ).toBe(flight);
      expect(flightAt(three[1].stairs!, { x: flight.x + 0.5, y: flight.y + 1.5 })).toBeUndefined();
    }
    expect(first.stairs).toBeUndefined();
  });
  it('keeps every desk connected and reserves the flight for travellers', () => {
    for (const map of maps) {
      const s = map.stairs![0];
      expect(s.exit).not.toEqual(s.entry);
      for (const a of map.agents) {
        const others = map.agents.filter((b) => b !== a).map((b) => b.position);
        const route = resolveObservatoryGridPath(map, a.position, s.entry, assets, others, tile);
        expect(route.at(-1)).toEqual(s.entry);
        expect(
          resolveObservatoryGridPath(map, s.entry, a.position, assets, others, tile).at(-1)
        ).toEqual(a.position);
        expect(route.at(-2)).toEqual({ x: s.entry.x, y: s.entry.y + 1 });
        const arrival = resolveObservatoryGridPath(
          map,
          s.exit,
          a.position,
          assets,
          [...others, s.entry],
          tile
        );
        expect(arrival[0]).toEqual({ x: s.exit.x, y: s.exit.y + 1 });
        expect(arrival.at(-1)).toEqual(a.position);
        expect(
          route.slice(0, -1).some((p) => p.y === s.y && p.x >= s.x && p.x < s.x + s.width)
        ).toBe(false);
      }
    }
  });
  it('does not add a one-way link when a layout lacks a safe landing', () => {
    const unavailable = { ...layout.world.maps[1], rooms: [], objects: [] };
    const built = placeRoster(
      { ...layout, world: { ...layout.world, maps: [layout.world.maps[0], unavailable] } },
      [],
      assets
    );
    expect(built.maps.every((m) => !m.stairs?.length)).toBe(true);
  });
});

describe('visiting another floor', () => {
  it.each([0, 1])(
    'walks to the stairs, visits a shared seat, then walks home from floor index %i',
    (i) => {
      const id = 'p' + i;
      const route = routeTo(id, maps[1 - i].id, [], pulse())!;
      expect(route).toBeDefined();
      const leaving: Trip = { route, phase: 'leaving', since: 0 };
      expect(advanceTrip(leaving, [], pulse(9500), true)).toBe(leaving);
      expect(floorStates(maps[i], simulate[i], [], pulse(), [leaving])[0].targetPoint).toEqual(
        route.out.entry
      );
      const visiting = advanceTrip(leaving, [], pulse(10000), true, route.out.entry)!;
      expect(visiting.phase).toBe('visiting');
      const roster = maps.flatMap((m) => travelFloor(m, [visiting]).agents);
      expect(roster).toHaveLength(8);
      expect(new Set(roster.map((a) => a.id)).size).toBe(8);
      const guest = floorStates(maps[1 - i], simulate[1 - i], [], pulse(10000), [visiting]).at(-1)!;
      expect(guest.visit?.interaction?.seatId).toBeTruthy();
      expect(guest.entry?.position).toEqual(route.back.exit);
      const point = travelTarget(visiting);
      const seated = advanceTrip(visiting, [], pulse(15000), true, point)!;
      const returning = advanceTrip(seated, [], pulse(26000), true, point)!;
      expect(returning.phase).toBe('returning');
      const home = advanceTrip(returning, [], pulse(35000), true, route.back.entry)!;
      expect(home.phase).toBe('home');
      const state = floorStates(maps[i], simulate[i], [], pulse(35000), [home])[0];
      expect(state.entry?.position).toEqual(route.out.exit);
      expect(state.targetPoint).toEqual(route.seat.agent.position);
      expect(advanceTrip(home, [], pulse(42000), true, state.targetPoint)).toBeUndefined();
    }
  );
  it('reserves a table for a fresh handoff and interrupts the visit when work ends', () => {
    const route = routeTo('p2', maps[1].id, [task], pulse(), [], task)!;
    expect(route).toBeDefined();
    const trip: Trip = { route, phase: 'visiting', since: 9000 };
    const meeting = floorStates(maps[1], simulate[1], [task], pulse(9000), [trip]).filter(
      (s) => s.visit?.purpose === 'handoff'
    );
    expect(meeting).toHaveLength(2);
    expect(meeting[0].targetObjectId).toEqual(meeting[1].targetObjectId);
    expect(meeting[0].targetPoint).not.toEqual(meeting[1].targetPoint);
    expect(advanceTrip(trip, [], pulse(10000), true)?.phase).toBe('returning');
    expect(routeTo('p2', maps[1].id, [task], pulse(28000), [], task)).toBeUndefined();
  });
  it('keeps busy agents at work, honours reduced motion and advances unmounted floors', () => {
    expect(
      routeTo('p0', maps[1].id, [{ ...task, agentId: 'p0', approval: true }], pulse())
    ).toBeUndefined();
    expect(routeTo('p0', maps[1].id, [], { ...pulse(), reduced: true })).toBeUndefined();
    const route = routeTo('p0', maps[1].id, [], pulse())!;
    const trip: Trip = { route, phase: 'leaving', since: 0 };
    expect(advanceTrip(trip, [], pulse(50), false)).toBe(trip);
    expect(advanceTrip(trip, [], pulse(19000), false)?.phase).toBe('visiting');
    expect(advanceTrip(trip, [], { ...pulse(), reduced: true }, true)).toBeUndefined();
  });
});

describe('concurrent stair traffic', () => {
  function depart(id: string, trips: Trip[] = [], work: Work[] = [], handoff?: Work) {
    const dest = maps.find((m) => m.id !== plan.seats.get(id)?.floorId)!;
    const route = routeTo(id, dest.id, work, pulse(), trips, handoff)!;
    expect(route).toBeDefined();
    return { route, phase: 'leaving', since: 0 } satisfies Trip;
  }

  it('allows opposite crossings in one pulse and waits only for the occupied exit', () => {
    const a = depart('p2');
    const b = depart('p1', [a]);
    const c = depart('p3', [a, b]);
    const view = { settledTile: () => a.route.out.entry, landingFree: () => true };
    const both = advanceTrips([a, b, c], [], pulse(19000), maps[0], view);
    expect(both.map((t) => t.phase)).toEqual(['visiting', 'visiting', 'leaving']);
    const wait = advanceTrips(both, [], pulse(20000), maps[0], { landingFree: () => false });
    expect(wait[2]).toBe(c);
    const clear = advanceTrips(wait, [], pulse(21000), maps[0], { landingFree: () => true });
    expect(clear[2].phase).toBe('visiting');
    const sprites = maps.flatMap((m) => travelFloor(m, clear).agents);
    expect(sprites).toHaveLength(people.length);
    expect(new Set(sprites.map((a) => a.id)).size).toBe(people.length);
    const guests = floorStates(maps[0], simulate[0], [], pulse(21000), clear).filter(
      (s) => s.visit?.purpose === 'visit'
    );
    expect(guests).toHaveLength(2);
    expect(guests[0].entry?.position).not.toEqual(guests[1].entry?.position);
    expect(advanceTrips(clear, [], { ...pulse(22000), reduced: true }, maps[0], {})).toEqual([]);
  });

  it('holds distinct seats for a group, including after an earlier visitor leaves', () => {
    const trips: Trip[] = [];
    for (const id of ['p0', 'p2', 'p4', 'p6']) {
      trips.push({ ...depart(id, trips), phase: 'visiting' });
    }
    expect(routeTo('p2', maps[1].id, [], pulse(), trips)).toBeUndefined();
    const stateFor = (group: Trip[]) => floorStates(maps[1], simulate[1], [], pulse(20000), group);
    const states = stateFor(trips);
    expect(states.filter((s) => s.visit?.purpose === 'visit')).toHaveLength(4);
    expect(new Set(states.map((s) => JSON.stringify(s.targetPoint))).size).toBe(states.length);
    const after = stateFor(trips.slice(1));
    for (const t of trips.slice(1)) {
      const guest = after.find((s) => s.agentId === t.route.guest.id);
      expect(guest?.targetPoint).toEqual(t.route.visit.targetPoint);
      expect(guest?.entry?.position).toEqual(guest?.targetPoint);
    }
    const interrupted = advanceTrips(
      trips,
      [{ ...task, agentId: 'p2', approval: true }],
      pulse(16000),
      maps[1],
      {}
    );
    expect(interrupted.map((t) => t.phase)).toEqual([
      'visiting',
      'returning',
      'visiting',
      'visiting',
    ]);
  });

  it('allows simultaneous handoffs and releases only the completed pair', () => {
    const other: Work = {
      ...task,
      key: 'run:second',
      agentId: 'p4',
      handoff: { ...task.handoff!, from: 'p3', to: 'p4' },
    };
    const work = [task, other];
    const a = depart('p2', [], work, task);
    const b = depart('p3', [a], work, other);
    const visits: Trip[] = [a, b].map((t) => ({ ...t, phase: 'visiting' }));
    const states = maps.flatMap((m, i) => floorStates(m, simulate[i], work, pulse(15000), visits));
    expect(states.filter((s) => s.visit?.purpose === 'handoff')).toHaveLength(4);
    expect(new Set(states.map((s) => s.agentId)).size).toBe(people.length);
    const next = advanceTrips(visits, [other], pulse(16000), maps[0], {});
    expect(next.map((t) => t.phase)).toEqual(['returning', 'visiting']);
  });

  it('keeps a handoff pair together while another visitor claims a separate chair', () => {
    const a = depart('p2', [], [task], task);
    const b = depart('p4', [a], [task]);
    const trips: Trip[] = [a, b].map((t) => ({ ...t, phase: 'visiting' }));
    const states = floorStates(maps[1], simulate[1], [task], pulse(16000), trips);
    const meeting = states.filter((s) => s.visit?.purpose === 'handoff');
    expect(meeting).toHaveLength(2);
    expect(meeting[0].targetObjectId).toEqual(meeting[1].targetObjectId);
    expect(new Set(states.map((s) => JSON.stringify(s.targetPoint))).size).toBe(states.length);
    const ended = advanceTrips(trips, [], pulse(17000), maps[1], {});
    expect(ended.map((t) => t.phase)).toEqual(['returning', 'visiting']);
  });
});

describe('automatic breaks between floors', () => {
  const scheduler = () => createIdleVisits(plan, routeTo);
  const job = (agentId: string, approval = false): Work => ({
    agentId,
    approval,
    status: 'running',
    key: 'run:' + agentId,
    title: 'Live work',
  });
  function first() {
    const start = scheduler();
    expect(start([], pulse(), [], true)).toBeUndefined();
    return start([], pulse(20000), [], true)!;
  }
  it('waits for continuous idle time and never sends people on assignment, on break or awaiting approval', () => {
    const start = scheduler();
    const work = [job('p6', true), job('p7')];
    expect(start(work, pulse(), [], true)).toBeUndefined();
    expect(start(work, pulse(20000), [], true)).toBeUndefined();
    expect(start([], pulse(25500), [], true)).toBeUndefined();
    expect(start([], pulse(31000), [], true)?.route.id).toBe('p0');
    const quiet = scheduler();
    expect(quiet([], pulse(), [], true)).toBeUndefined();
    expect(quiet([], { ...pulse(20000), reduced: true }, [], true)).toBeUndefined();
    expect(quiet([], pulse(22000), [], true)).toBeUndefined();
    expect(quiet([], pulse(51000), [], false)).toBeUndefined();
    expect(quiet([], pulse(52000), [], true)).toBeUndefined();
  });

  it('reserves both sides of a real table and waits until the host sits down to time the chat', () => {
    const t = first();
    const r = t.route;
    expect(r.automatic).toBe(true);
    expect(r.companion).toBeTruthy();
    expect(r.handoff).toBeUndefined();
    expect(routeTo(r.companion!, r.from.id, [], pulse(20000), [t])).toBeUndefined();
    const visiting = advanceTrip(t, [], pulse(29000), true, r.out.entry)!;
    const states = floorStates(maps[1], simulate[1], [], pulse(33000), [visiting]);
    const pair = states.filter((s) => s.visit?.purpose === 'visit');
    expect(pair).toHaveLength(2);
    expect(pair[0].speechGroupKey).toBeTruthy();
    expect(pair[0].speechGroupKey).toEqual(pair[1].speechGroupKey);
    expect(
      pair.every(
        (s) => s.speechTone === 'chat' && s.status === 'idle' && s.visit?.interaction?.seatId
      )
    ).toBe(true);
    expect(pair[0].targetObjectId).toEqual(pair[1].targetObjectId);
    expect(pair[0].targetPoint).not.toEqual(pair[1].targetPoint);
    expect(new Set(states.map((s) => JSON.stringify(s.targetPoint))).size).toBe(states.length);
    const [waiting] = advanceTrips([visiting], [], pulse(39000), maps[1], {
      settledTile: (id) => (id === r.guest.id ? r.visit.targetPoint : undefined),
    });
    expect(waiting.arrived).toBeUndefined();
    const camera = { settledTile: (id: string) => pair.find((s) => s.agentId === id)?.targetPoint };
    const [seated] = advanceTrips([waiting], [], pulse(40000), maps[1], camera);
    expect(seated.arrived).toBe(40000);
    const restored = floorStates(maps[1], simulate[1], [], pulse(41000), [seated]);
    for (const s of restored.filter((s) => s.speechGroupKey === r.visit.speechGroupKey))
      expect(s.entry?.position).toEqual(s.targetPoint);
    expect(advanceTrips([seated], [], pulse(50100), maps[1], camera)[0].phase).toBe('returning');
  });
  it('redirects the visitor or host for real work, including while walking and on the return leg', () => {
    const t = first(),
      r = t.route;
    const work = [job(r.id)];
    expect(advanceTrip(t, work, pulse(22000), true)).toBeUndefined();
    const visiting: Trip = { ...t, phase: 'visiting', since: 27000 };
    const back = advanceTrip(visiting, work, pulse(28000), true)!;
    expect(back.phase).toBe('returning');
    const state = floorStates(maps[1], simulate[1], work, pulse(28000), [back]).at(-1)!;
    expect(state.status).toBe('working');
    expect(state.targetPoint).toEqual(r.back.entry);
    expect(state.speechMessage).toBeUndefined();
    const home = advanceTrip(back, work, pulse(42000), true, r.back.entry)!;
    const resumed = floorStates(maps[0], simulate[0], work, pulse(42000), [home]).find(
      (s) => s.agentId === r.guest.id
    )!;
    expect(resumed.entry?.position).toEqual(r.out.exit);
    expect(resumed.targetPoint).toEqual(r.seat.agent.position);
    expect(resumed.status).toBe('working');
    expect(advanceTrip(home, work, pulse(43000), true)).toBe(home);
    expect(advanceTrip(home, work, pulse(53000), true, r.seat.agent.position)).toBeUndefined();
    const seated = { ...visiting, arrived: 38000 };
    const hostWork = [job(r.companion!, true)];
    expect(advanceTrip(seated, hostWork, pulse(39000), true)?.phase).toBe('returning');
    const host = floorStates(maps[1], simulate[1], hostWork, pulse(39000), [seated]).find(
      (s) => s.agentId === r.host?.agentId
    );
    expect(host?.attention).toBe('approval');
    expect(host?.speechMessage).toBeUndefined();
  });
  it('rotates through available pantry and leisure facilities without repeating recent travellers', () => {
    const start = scheduler();
    start([], pulse(), [], true);
    const first = start([], pulse(20000), [], true)!;
    expect(start([], pulse(50000), [first], true)).toBeUndefined();
    // The two eligible agents outside the local break window just travelled.
    expect(start([], pulse(81000), [], true)).toBeUndefined();
    const solo = start([], pulse(90000), [], true)!;
    expect(solo.route.companion).toBeUndefined();
    expect([first.route.id, first.route.companion]).not.toContain(solo.route.id);
    // The pack also supplies water coolers without a placed role.
    const facility = (t: Trip) => t.route.visit.visit?.interaction?.furniture;
    expect(facility(solo)?.group).toBe('pantry');
    expect(solo.route.to.objects.some((o) => o.id === solo.route.visit.targetObjectId)).toBe(true);
    expect(solo.route.visit.speechMessage).toBeTruthy();
    const next = start([], pulse(174000), [], true)!;
    expect(facility(next)?.group).toBe('leisure');
    expect(next.route.visit.visit?.interaction).toBeDefined();
  });
  it('stays local when floors are disconnected, and uses a solo stop when no one can meet', () => {
    const firstMap = layout.world.maps[0];
    const solo = placeRoster(
      { ...layout, world: { ...layout.world, maps: [firstMap] } },
      people,
      assets
    );
    const start = createIdleVisits(solo, buildingRoutes(solo, assets, tile));
    expect(start([], pulse(), [], true)).toBeUndefined();
    expect(start([], pulse(59000), [], true)).toBeUndefined();
    const alone = scheduler();
    const busy = people.filter((p) => p.id !== 'p6').map((p) => job(p.id));
    alone(busy, pulse(), [], true);
    const trip = alone(busy, pulse(20000), [], true)!;
    expect(trip.route.companion).toBeUndefined();
    expect(trip.route.id).toBe('p6');
    expect(trip.route.visit.speechGroupKey).toBeUndefined();
  });
});

describe('multi-level visits', () => {
  const building = placeRoster(
    {
      ...layout,
      world: {
        ...layout.world,
        maps: Array.from({ length: 4 }, (_, i) => ({
          ...layout.world.maps[i % 2],
          id: 'map:level-' + i,
        })),
      },
    },
    people,
    assets
  );
  const levels = building.maps;
  const visit = buildingRoutes(building, assets, tile);
  it.each([0, 3])('walks the intermediate levels both ways from floor index %i', (i) => {
    const route = visit('p' + i, levels[3 - i].id, [], pulse())!;
    expect(route.outward).toHaveLength(3);
    let trip: Trip | undefined = { route, phase: 'leaving', since: 0 };
    const expected = i === 0 ? [0, 1, 2, 3, 3, 3, 2, 1, 0] : [3, 2, 1, 0, 0, 0, 1, 2, 3];
    for (const [k, index] of expected.entries()) {
      const f = levels[index];
      expect(tripFloor(trip!)).toBe(f);
      const positions = levels.flatMap((m) => travelFloor(m, [trip!]).agents.map((a) => a.id));
      expect(new Set(positions).size).toBe(people.length);
      expect(positions.length).toBe(people.length);
      const clock = pulse(k * 11000);
      const states = floorStates(
        f,
        createFloorSimulation(f, building.ids, assets, tile),
        [],
        clock,
        [trip!]
      );
      const guest = states.find((s) => s.agentId === route.guest.id)!;
      expect(guest.targetPoint).toEqual(travelTarget(trip!));
      if (index === 1 || index === 2) {
        expect(guest.visit?.purpose).toBe('stairs');
        const flight = f.stairs!.find((s) => s.destination === levels[expected[k + 1]].id)!;
        expect(guest.targetPoint).toEqual(flight.entry);
      }
      trip = advanceTrip(trip!, [], clock, true, guest.targetPoint);
    }
    expect(trip).toBeUndefined();
  });
  it('turns back on a transfer floor when assigned work and waits for the home landing', () => {
    const route = visit('p0', levels[3].id, [], pulse())!;
    const transit = advanceTrip({ route, phase: 'leaving', since: 0 }, [], pulse(18000), false)!;
    const work = [{ ...task, agentId: 'p0', handoff: undefined }];
    const returning = advanceTrip(transit, work, pulse(19000), false)!;
    expect(tripFloor(returning)).toBe(levels[1]);
    expect(travelTarget(returning)).toEqual(levels[1].stairs![0].entry);
    const wait = advanceTrips([returning], work, pulse(36000), levels[0], {
      landingFree: () => false,
    });
    expect(wait[0]).toBe(returning);
    expect(
      advanceTrips(wait, work, pulse(37000), levels[0], { landingFree: () => true })[0].phase
    ).toBe('home');
  });
  it('rejects the trip if an intermediate flight loses its return link', () => {
    const maps = levels.map((m, i) =>
      i === 2 ? { ...m, stairs: m.stairs?.filter((s) => s.step === 1) } : m
    );
    expect(
      buildingRoutes({ ...building, maps }, assets, tile)('p0', maps[3].id, [], pulse())
    ).toBeUndefined();
  });
});
it('links campus entrances in both directions, preserving stairs within each site and all original furnishings', () => {
  const third = { ...layout.world.maps[1], id: 'map:annex' };
  const source = { ...layout, world: { ...layout.world, maps: [...layout.world.maps, third] } };
  const proposed = campusPlan(source, ['Hub', 'Hub', 'Studio'], assets);
  expect(proposed.message).toBe('');
  expect(proposed.layout.world.maps.map((m) => m.objects)).toEqual(
    source.world.maps.map((m) => m.objects)
  );
  expect(sites(proposed.layout.world.maps).map((s) => s.floors.length)).toEqual([2, 1]);
  const campus = placeRoster(proposed.layout, people, assets);
  expect(campus.maps[0].stairs?.[0].outdoor).toBeFalsy();
  expect(campus.maps[1].stairs?.find((f) => f.step === 1)?.outdoor).toBe(true);
  expect(campus.maps[2].stairs?.[0].outdoor).toBe(true);
  expect(campusPlan(source, ['Hub', 'Studio', 'Hub'], assets).layout).toBe(source);
  expect(campusPlan(source, ['Hub', ' ', 'Hub'], assets).layout).toBe(source);
  expect(
    validateObservatoryLayout({
      ...layout,
      world: { ...layout.world, maps: [{ ...layout.world.maps[0], building: 4 }] },
    }).layout
  ).toBeUndefined();
});
it('keeps a traveller outdoors only during the crossing, returns home and yields immediately to new work', () => {
  const campus = placeRoster(campusPlan(layout, ['Hub', 'Studio'], assets).layout, people, assets);
  const [a, b] = campus.maps;
  const route = buildingRoutes(campus, assets, tile)('p0', b.id, [], pulse())!;
  const leaving: Trip = { route, phase: 'leaving', since: 0 };
  const outside = advanceTrip(leaving, [], pulse(12000), true, route.out.entry)!;
  expect(outside.outsideSince).toBe(12000);
  for (const f of campus.maps)
    expect(travelFloor(f, [outside]).agents.some((p) => p.id === route.guest.id)).toBe(false);
  expect(advanceTrip(outside, [], pulse(13000), true)).toBe(outside);
  const work = [{ ...task, agentId: 'p0', handoff: undefined }];
  expect(advanceTrip(outside, work, pulse(13000), false)?.phase ?? 'home').toBe('home');
  const arrived = advanceTrip(outside, [], pulse(18000), true)!;
  expect(arrived.phase).toBe('visiting');
  expect(tripFloor(arrived)).toBe(b);
  const returning = advanceTrip(arrived, work, pulse(19000), false)!;
  const back = advanceTrip(returning, work, pulse(28000), true, route.back.entry)!;
  expect(back.outsideSince).toBe(28000);
  expect(tripFloor(advanceTrip(back, work, pulse(35000), false)!)).toBe(a);
});
it('rejects imported grounds with overlapping buildings or unsafe coordinates', () => {
  const bad = {
    lots: [
      { id: layout.world.maps[0].id, x: 4, y: 5, door: 0 },
      { id: layout.world.maps[1].id, x: 5, y: 5, door: 0 },
    ],
    items: [],
  };
  const withLand = (grounds: unknown) =>
    validateObservatoryLayout({ ...layout, world: { ...layout.world, grounds } });
  expect(withLand(bad).issues.some((i) => i.path === 'world.grounds')).toBe(true);
  expect(
    withLand({ ...bad, lots: bad.lots.slice(0, 1), items: [{ kind: 'tree', x: -1, y: 0 }] }).layout
  ).toBeUndefined();
});
it('lets an idle resident visit a reachable garden seat and return on the same floor', () => {
  const journey = gardenTrip(
    plan,
    assets,
    tile,
    park,
    'p0',
    park.items.find((i) => i.kind === 'bench')!,
    [],
    pulse(),
    []
  )!;
  expect(journey).toBeDefined();
  expect(journey.route.out.entry).toBeDefined();
  const outside = advanceTrip(journey, [], pulse(10000), true, journey.route.out.entry)!;
  expect(outside.outsideSince).toBe(10000);
  expect(advanceTrip(outside, [], pulse(16000), false)).toBe(outside);
  expect(advanceTrip(outside, [], pulse(34000), false)?.phase).toBe('home');
  expect(advanceTrip(outside, [{ ...task, agentId: 'p0' }], pulse(16000), false)).toBeUndefined();
  expect(
    gardenTrip(
      plan,
      assets,
      tile,
      park,
      'p0',
      park.items[0],
      [{ ...task, agentId: 'p0' }],
      pulse(),
      []
    )
  ).toBeUndefined();
});
const park = basicGrounds([maps[0].id]);
it('books a shared lunch across floors, waits for the other guest and releases a busy participant', () => {
  const cafeteria = park.items.find((i) => i.kind === 'cafeteria')!;
  const partner = people.find((p) => plan.seats.get(p.id)?.floorId === maps[1].id)!;
  const pair = groupTrip(
    [plan, assets, tile, park],
    ['p0', partner.id],
    cafeteria,
    [],
    pulse(),
    []
  );
  expect(pair).toHaveLength(2);
  expect(pair[1].route.from.id).toBe(maps[1].id);
  const start = pair.map((t) => ({ ...t, outsideSince: 1000 }));
  const waiting = advanceTrips([start[0], pair[1]], [], pulse(22000), maps[1], {});
  expect(waiting[0].outsideSince).toBe(1000);
  const after = advanceTrips(
    start,
    [{ ...task, agentId: partner.id, handoff: undefined }],
    pulse(8000),
    maps[0],
    {}
  );
  expect(after.map((t) => t.route.id)).toEqual(['p0']);
  const done = advanceTrips(start, [], pulse(24000), maps[0], {});
  expect(done).toHaveLength(2);
  expect(done.every((t) => t.phase === 'home')).toBe(true);
  expect(
    groupTrip(
      [plan, assets, tile, park],
      ['p0', partner.id],
      cafeteria,
      [{ ...task, agentId: partner.id, handoff: undefined }],
      pulse(),
      []
    )
  ).toEqual([]);
});
it('keeps reserved Social participants and busy agents out of scheduled lunches', () => {
  const lunch = gardenScheduler([plan, assets, tile, park]);
  const run = (elapsed: number) =>
    lunch(
      'social',
      'clear',
      [{ ...task, agentId: 'p1', handoff: undefined }],
      { ...pulse(elapsed), now: new Date(2026, 3, 3, 12).getTime() },
      [],
      true,
      (id) => id === 'p0'
    );
  expect(run(0)).toEqual([]);
  // By 59s the normal indoor break windows have ended on both floors.
  const booked = run(59000);
  expect(booked.length).toBeGreaterThanOrEqual(2);
  expect(
    booked.every(
      (t) =>
        t.route.garden?.item.kind === 'cafeteria' &&
        t.route.automatic &&
        !['p0', 'p1'].includes(t.route.id)
    )
  ).toBe(true);
});

it('keeps the table booked for ten seconds after the longer walk arrives', () => {
  const lunch = park.items.find((i) => i.kind === 'cafeteria')!;
  const pair = groupTrip([plan, assets, tile, park], ['p0', people[1].id], lunch, [], pulse(), []);
  expect(pair).toHaveLength(2);
  const outside = pair.map((t, i) => ({ ...t, outsideSince: 1000 + i * 1000 }));
  const result = advanceTrips(outside, [], pulse(3500), maps[0], {});
  const times = result.map((t) => t.outsideSince! + (t.route.garden!.path.length - 1) * 385);
  expect(Math.abs(times[1] - times[0])).not.toBe(1000);
  expect(result.map((t, i) => times[i] + t.route.garden!.stay)).toEqual(
    times.map(() => Math.max(...times) + 10000)
  );
});

it('honours a late gate arrival while still cancelling a stalled walk or a call back to work', () => {
  const journey = gardenTrip(
    plan,
    assets,
    tile,
    park,
    'p0',
    park.items.find((i) => i.kind === 'bench')!,
    [],
    pulse(),
    []
  )!;
  const gate = journey.route.out.entry;
  expect(advanceTrip(journey, [], pulse(36000), true, gate)?.outsideSince).toBe(36000);
  expect(advanceTrip(journey, [], pulse(36000), true)).toBeUndefined();
  expect(
    advanceTrip(journey, [{ ...task, agentId: 'p0', handoff: undefined }], pulse(36000), true, gate)
  ).toBeUndefined();
});
