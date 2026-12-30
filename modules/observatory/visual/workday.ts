import { createOfficeHabits } from '../live/officeHabits';
import type { ExecutionEventRecord, AgentRun } from '@/types/runtime';
import { advance, applyProgress, officeActivity, type Progress } from '../live/activity';
import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import { placeRoster } from '../live/placement';
import { createFloorSimulation } from '../live/simulation';
import {
  floorStates,
  buildingRoutes,
  advanceTrips,
  tripFloor,
  travelTarget,
  type Trip,
} from '../live/floorTravel';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { stairTiles } from '../engine/world/stairs';
import { same } from './itinerary';

const assets = getOfficeAssets();
const epoch = Date.UTC(2025, 0, 6, 9);
export const clock = (elapsed: number) => ({ elapsed, now: epoch + elapsed, reduced: false });

// Replay the same ordered execution records as the live feed. No network,
// personal data, tools or approval decisions enter the scenario.
export function workflow() {
  const run: AgentRun = { id: 'fixture-run', workflowId: 'fixture-flow', status: 'running' };
  const progress = new Map<string, Progress>();
  function send(type: string, person: string, sequence: number, from?: string) {
    const event: ExecutionEventRecord = {
      id: 'event-' + sequence,
      execution_id: run.id,
      sequence,
      event_type: type,
      agent_id: person,
      timestamp: new Date(epoch + sequence * 1000).toISOString(),
      payload: from ? { source_agent_id: from, target_agent_id: person } : undefined,
    };
    const next = advance(run.id, progress.get(run.id), event);
    if (next) progress.set(run.id, next);
  }
  function work() {
    return officeActivity(
      [],
      [{ id: 'fixture-flow', name: 'Daily report', nodes: [] }],
      applyProgress([run], progress),
      [],
      progress
    ).work;
  }
  return { send, work };
}

function populate(maps: ObservatoryMap[], tile: number, count: number) {
  const people = Array.from({ length: count }, (_, i) => ({
    id: 'resident-' + i,
    name: 'Resident ' + (i + 1),
  }));
  return placeRoster(
    {
      schemaVersion: 1,
      world: { id: 'day', name: 'Day', maps, grid: { size: maps[0].size, tileSize: tile } },
    },
    people,
    assets
  );
}
export function staff(map: ObservatoryMap, tile: number, count: number) {
  const {
    maps: [placed],
    ids,
  } = populate([map], tile, count);
  // A single-floor roster still needs the published building's no-through lanes.
  const floor = { ...placed, stairs: map.stairs };
  if (stairTiles(floor, true).some((p) => floor.agents.some((a) => same(p, a.position))))
    throw Error('Assigned landing on ' + map.name);
  return { floor, ids, clock, simulate: createFloorSimulation(floor, ids, assets, tile) };
}

export function dispatch({ floor, simulate, ids }: ReturnType<typeof staff>) {
  const jobs = [...ids.values()].map((agentId) => ({
    agentId,
    key: agentId,
    status: 'running',
    approval: false,
    title: 'Recall',
  }));
  return floorStates(floor, simulate, jobs, clock(163000), []);
}

export function pressure(map: ObservatoryMap, tile: number) {
  return [4, 12, 24].map((requested) => {
    const start = performance.now();
    const roster = staff(map, tile, requested);
    const { floor, simulate } = roster;
    const placed = floor.agents.length;
    const habits = createOfficeHabits()(
      floor.id,
      0,
      Array.from(roster.ids.values(), (id) => ({ id, name: id })),
      roster.ids,
      [],
      undefined,
      new Date(2026, 0, 5, 12, 15).getTime()
    );
    const movers = new Set<string>();
    const times: number[] = [];
    let peak = 0;
    for (const t of [0, 7000, 14000, 21000, 27000, 36000, 52000, 72000, 96000, 132000, 162000]) {
      const now = performance.now();
      const states = floorStates(floor, simulate, [], clock(t), [], habits);
      times.push(performance.now() - now);
      const active = states.filter((s) => s.visit?.purpose === 'break');
      for (const s of active) movers.add(s.agentId);
      peak = Math.max(peak, active.length);
      if (
        states.length !== placed ||
        new Set(states.map((s) => JSON.stringify(s.targetPoint))).size !== placed
      )
        throw Error('Conflicting destinations at ' + t + ' ms on ' + map.name);
    }
    const final = dispatch(roster);
    const home = final.filter(
      (s, i) =>
        s.visit?.purpose === 'desk' &&
        s.status === 'working' &&
        same(s.targetPoint, floor.agents[i].position)
    ).length;
    if (home !== placed || placed < requested || !movers.size)
      throw Error(
        'Incomplete recall ' + JSON.stringify({ requested, placed, home, movers: movers.size })
      );
    times.sort((a, b) => a - b);
    return {
      requested,
      placed,
      home,
      movers: movers.size,
      peak,
      overflow: floor.agents.filter((a) => !a.runtime?.targetObjectId).length,
      medianMs: times[Math.floor(times.length / 2)],
      maxMs: times.at(-1)!,
      totalMs: performance.now() - start,
    };
  });
}

// Exercise the live scheduler at tile arrivals. The existing stair strips
// independently check the actual walk and the two simultaneous landings.
export function recallBetween(maps: ObservatoryMap[], tile: number) {
  const roster = populate(maps, tile, 4);
  const routeTo = buildingRoutes(roster, assets, tile);
  const route = routeTo('resident-0', roster.maps[1].id, [], clock(0));
  if (!route) throw Error('No guest route');
  let trips: Trip[] = [{ route, phase: 'leaving', since: 0 }];
  const phases: string[] = ['leaving'];
  const flow = workflow();
  for (let pulse = 1; pulse <= 4; pulse++) {
    const trip = trips[0];
    if (pulse === 2) flow.send('task.started', route.id, pulse);
    const floor = tripFloor(trip);
    const point = travelTarget(trip);
    if (trip.phase === 'home' && !same(point, route.seat.agent.position))
      throw Error('Home changed during recall');
    trips = advanceTrips(trips, flow.work(), clock(pulse * 1000), floor, {
      settledTile: () => point,
      landingFree: () => true,
    });
    phases.push(trips[0]?.phase ?? 'released');
  }
  if (phases.join() !== 'leaving,visiting,returning,home,released')
    throw Error('Unfinished recall ' + phases);
  return phases;
}
