import { describe, it, expect } from 'vitest';
import bundled from '../layouts/publishedLayout.json';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { resolveObservatoryGridPath } from '../engine/rendering/agentBehaviorTargets';
import { flightAt } from '../engine/world/stairs';
import {
  advanceTrip,
  advanceTrips,
  buildingRoutes,
  floorStates,
  travelFloor,
  travelTarget,
  type Trip,
} from './floorTravel';
import { placeRoster } from './placement';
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
