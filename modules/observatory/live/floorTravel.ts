import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';
import type { ObservatoryAgent, ObservatoryMap } from '../engine/world/layoutTypes';
import type { StairFlight } from '../engine/world/stairs';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import {
  resolveObservatoryGridPath,
  type ObservatoryObjectInteraction as Slot,
} from '../engine/rendering/agentBehaviorTargets';
import type { Work } from './activity';
import type { placeRoster } from './placement';
import { activeHandoff, createFloorSimulation, handoffWindow } from './simulation';

type Roster = ReturnType<typeof placeRoster>;
type Phase = 'leaving' | 'visiting' | 'returning' | 'home';
type Route = {
  id: string;
  from: ObservatoryMap;
  to: ObservatoryMap;
  out: StairFlight;
  back: StairFlight;
  guest: ObservatoryAgent;
  seat: NonNullable<ReturnType<Roster['seats']['get']>>;
  visit: State;
  host?: State;
  handoff?: string;
  paths: Record<Phase, Point[]>;
};
export type Trip = { route: Route; phase: Phase; since: number; arrived?: number };
export type Pulse = { now: number; elapsed: number; reduced: boolean };
const stepMs = 450;

export function busy(id: string, work: Work[], now: number) {
  return work.some((task) => task.agentId === id || activeHandoff(task, now)?.from === id);
}

// Book at departure. Keep the same contacts even if an earlier guest leaves,
// and reserve both sides of a handoff as a single transaction.
function reservations(map: ObservatoryMap, trips: Trip[]) {
  const travellers = new Set<string>();
  const reserved: Slot[] = [];
  for (const { route: r, phase } of trips) {
    travellers.add(r.id);
    if (r.to !== map || phase === 'home' || phase === 'returning') continue;
    for (const state of [r.visit, r.host]) {
      if (state?.visit?.interaction) reserved.push(state.visit.interaction);
    }
  }
  return { travellers, reserved };
}

export function buildingRoutes(
  roster: Roster,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  const { maps, seats, ids } = roster;
  return (
    id: string,
    destination: string,
    work: Work[],
    clock: Pulse,
    trips: Trip[] = [],
    task?: Work
  ): Route | undefined => {
    const seat = seats.get(id);
    const from = maps.find((m) => m.id === seat?.floorId),
      to = maps.find((m) => m.id === destination);
    const out = from?.stairs?.find((s) => s.destination === destination);
    const back = to?.stairs?.find((s) => s.destination === from?.id);
    const edge = task && activeHandoff(task, clock.now);
    if (
      !seat ||
      !from ||
      !to ||
      !out ||
      !back ||
      clock.reduced ||
      (task &&
        (!edge ||
          edge.completed ||
          edge.from !== id ||
          seats.get(edge.to)?.floorId !== destination)) ||
      trips.some(
        ({ route }) =>
          route.id === id ||
          (edge && (route.id === edge.to || route.host?.agentId === seats.get(edge.to)?.agent.id))
      ) ||
      busy(
        id,
        work.filter((w) => w !== task),
        clock.now
      )
    )
      return;
    const path = (map: ObservatoryMap, start: Point, end: Point) =>
      resolveObservatoryGridPath(
        map,
        start,
        end,
        assets,
        map.agents.filter((a) => a.id !== seat.agent.id).map((a) => a.position),
        tile
      );
    const leaving = path(from, seat.agent.position, out.entry);
    if (!leaving.length) return;
    const guest = {
      ...seat.agent,
      roomId: undefined,
      position: back.exit,
      runtime: { showNameplate: true },
    };
    const simulate = createFloorSimulation(
      { ...to, agents: [...to.agents, guest] },
      ids,
      assets,
      tile
    );
    const states = simulate(work, clock.now, clock.elapsed, false, {
      ...reservations(to, trips),
      visitor: id,
    });
    const visit = states.at(-1);
    if (!visit?.targetPoint || visit.visit?.purpose !== (task ? 'handoff' : 'visit')) return;
    const handoff = edge && task ? task.key + ':' + edge.sequence : undefined;
    const host =
      edge &&
      states.find(
        (s) => s.agentId === seats.get(edge.to)?.agent.id && s.speechGroupKey === handoff
      );
    if (edge && !host) return;
    const paths = {
      leaving,
      visiting: path(to, back.exit, visit.targetPoint),
      returning: path(to, visit.targetPoint, back.entry),
      home: path(from, out.exit, seat.agent.position),
    };
    if (Object.values(paths).some((p) => !p.length)) return;
    if (
      edge &&
      clock.now -
        Date.parse(edge.timestamp) +
        (leaving.length + paths.visiting.length) * stepMs +
        4000 >=
        handoffWindow
    )
      return;
    return { id, from, to, out, back, guest, seat, visit, host, handoff, paths };
  };
}

export const away = (trip: Trip) => trip.phase === 'visiting' || trip.phase === 'returning';
export const travelTarget = (trip: Trip) => trip.route.paths[trip.phase].at(-1)!;

export function advanceTrip(
  trip: Trip,
  work: Work[],
  clock: Pulse,
  visible: boolean,
  settled?: Point
): Trip | undefined {
  if (clock.reduced) return;
  const { phase, route: r, since } = trip;
  const age = clock.elapsed - since;
  const next = (phase: Phase): Trip => ({ route: r, phase, since: clock.elapsed });
  const edge = work.find((w) => {
    const h = activeHandoff(w, clock.now);
    return h && !h.completed && h.from === r.id && w.key + ':' + h.sequence === r.handoff;
  });
  const interrupted =
    (r.handoff && !edge) ||
    (edge && work.some((w) => w.agentId === edge.agentId && w.approval)) ||
    busy(
      r.id,
      work.filter((w) => w !== edge),
      clock.now
    );
  if (phase === 'leaving' && (interrupted || age > 35000)) return;
  // Leave the returning leg active through handoff expiry. The renderer needs
  // one frame with the landing position before it can walk to a desk or review.
  if (phase === 'home' && (age > 35000 || (age > 0 && work.some((w) => w.agentId === r.id))))
    return;
  if (phase === 'visiting' && (interrupted || age > 35000)) return next('returning');
  const target = travelTarget(trip);
  const steps = r.paths[phase].length;
  // Only one floor is mounted. Wait for a real tile arrival on screen, and
  // advance an off-screen leg at walking speed while its canvas is unmounted.
  const at = visible
    ? !!settled && settled.x === target.x && settled.y === target.y
    : age >= steps * stepMs + 1000;
  if (!at) return trip;
  if (phase === 'leaving') return next('visiting');
  if (phase === 'returning') return next('home');
  if (phase === 'home') return;
  if (trip.arrived === undefined) return { ...trip, arrived: clock.elapsed };
  if (r.handoff) return trip;
  return clock.elapsed - trip.arrived >= 10000 ? next('returning') : trip;
}

// A flight admits one arrival per free exit tile, not one trip per building.
// Other lanes, including the reverse journey, advance independently.
export function advanceTrips(
  trips: Trip[],
  work: Work[],
  clock: Pulse,
  floor: ObservatoryMap,
  camera: { settledTile?: (id: string) => Point | undefined; landingFree?: (p: Point) => boolean }
) {
  const claimed = new Set<StairFlight>();
  const result: Trip[] = [];
  for (const trip of trips) {
    const { route: r } = trip;
    const visible = floor === (away(trip) ? r.to : r.from);
    const next = advanceTrip(trip, work, clock, visible, camera.settledTile?.(r.guest.id));
    if (!next) continue;
    if (away(trip) !== away(next)) {
      const receiving = away(next) ? r.back : r.out;
      if (claimed.has(receiving) || (!visible && camera.landingFree?.(receiving.exit) === false)) {
        result.push(trip);
        continue;
      }
      claimed.add(receiving);
    }
    result.push(next);
  }
  return result;
}

export function travelFloor(floor: ObservatoryMap, trips: Trip[]) {
  const visitors = trips.filter(away);
  if (!visitors.length) return floor;
  const absent = new Set(visitors.map(({ route }) => route.guest.id));
  return {
    ...floor,
    agents: [
      ...floor.agents.filter((a) => !absent.has(a.id)),
      ...visitors.filter(({ route }) => route.to === floor).map(({ route }) => route.guest),
    ],
  };
}

// The renderer reads entry only when mounting a sprite. Reopen an off-screen
// journey along its path, with space between walkers on the same stairs.
function resumePoint(trip: Trip, elapsed: number, occupied: Set<string>) {
  const { route: r, phase } = trip;
  const start = {
    leaving: r.seat.agent.position,
    visiting: r.back.exit,
    returning: r.visit.targetPoint!,
    home: r.out.exit,
  }[phase];
  const path = [start, ...r.paths[phase]];
  const index =
    trip.arrived !== undefined
      ? path.length - 1
      : Math.min(path.length - 1, Math.floor((elapsed - trip.since) / stepMs));
  const point =
    path
      .slice(0, index + 1)
      .reverse()
      .find((p) => !occupied.has(p.x + ',' + p.y)) ?? start;
  occupied.add(point.x + ',' + point.y);
  return point;
}

export function floorStates(
  map: ObservatoryMap,
  simulate: ReturnType<typeof createFloorSimulation>,
  work: Work[],
  clock: Pulse,
  trips: Trip[]
) {
  const states = simulate(work, clock.now, clock.elapsed, clock.reduced, reservations(map, trips));
  const present = new Map(states.map((s) => [s.agentId, s]));
  const occupied = new Set<string>();
  for (const trip of trips) {
    const { route: r, phase } = trip;
    const id = r.guest.id;
    if (away(trip) && map === r.from) present.delete(id);
    if (map !== (away(trip) ? r.to : r.from)) continue;
    const entry = { ...r.guest, position: resumePoint(trip, clock.elapsed, occupied) };
    const state = away(trip) ? r.visit : present.get(id)!;
    if (phase === 'visiting' || phase === 'home') {
      if (phase === 'visiting' && r.host && !present.get(r.host.agentId)?.attention)
        present.set(r.host.agentId, r.host);
      present.set(id, { ...state, entry });
      continue;
    }
    const flight = away(trip) ? r.back : r.out;
    present.set(id, {
      agentId: id,
      entry,
      status: state.status,
      attention: state.attention,
      movementKey: 'stairs:' + flight.destination,
      visit: { purpose: 'stairs', reducedMotion: false },
      targetPoint: flight.entry,
      direction: 'up',
      action: 'idle',
    });
  }
  return [...present.values()];
}
