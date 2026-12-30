import type { Habits } from './officeHabits';
import { indexAgents } from './agentIndex';
import { resolveGrounds } from '../world-sim/grounds';
import { sites } from '../engine/world/sites';
import { sharedStay, walkMs, visitFrame, createCrossings, stepMs } from '../world-sim/journey';
import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';
import type { ObservatoryAgent, ObservatoryMap } from '../engine/world/layoutTypes';
import { crossings, walkToStairs } from '../engine/world/stairJourney';
import type { StairFlight } from '../engine/world/stairs';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import {
  resolveObservatoryGridPath,
  type ObservatoryObjectInteraction as Slot,
} from '../engine/rendering/agentBehaviorTargets';
import type { Work } from './activity';
import type { placeRoster } from './placement';
import {
  activeHandoff,
  createFloorSimulation,
  handoffWindow,
  type IdleVisit,
  workVisuals,
} from './simulation';

type Roster = ReturnType<typeof placeRoster>;
type Leg = ReturnType<typeof walkToStairs>[number] & { crossingMs?: number };

// Floor IDs and site IDs differ at a gate on an upper floor. Resolve both
// directions because the two adjacent buildings can have different heights.
export function campusGrounds({ maps, grounds }: Roster) {
  return resolveGrounds(
    sites(maps).map((s) => s.floors[0].id),
    grounds
  );
}
function campusLegs(roster: Roster) {
  const cross = createCrossings(campusGrounds(roster));
  const byFloor = new Map<string, string>();
  for (const site of sites(roster.maps)) {
    for (const floor of site.floors) byFloor.set(floor.id, site.floors[0].id);
  }
  return (leg: Leg): Leg => {
    if (!leg.depart.outdoor) return leg;
    const from = byFloor.get(leg.map.id)!;
    const to = byFloor.get(leg.depart.destination)!;
    return { ...leg, crossingMs: cross.duration(from, to) };
  };
}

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
  hostPath?: Point[];
  companion?: string;
  party?: readonly string[];
  garden?: import('../world-sim/grounds').Stop;
  automatic: boolean;
  handoff?: string;
  paths: Record<Phase, Point[]>;
  outward: Leg[];
  inward: Leg[];
  turnarounds: Point[][];
};
export type Trip = {
  route: Route;
  phase: Phase;
  since: number;
  leg?: number;
  outsideSince?: number;
  arrived?: number;
};
export type Pulse = { now: number; elapsed: number; reduced: boolean };

export function busy(id: string, work: Work[], now: number) {
  return work.some((task) => task.agentId === id || activeHandoff(task, now)?.from === id);
}

export function hosting(trip: Trip) {
  return trip.phase === 'leaving' || trip.phase === 'visiting' ? trip.route.companion : undefined;
}

// Book at departure. Keep the same contacts even if an earlier guest leaves,
// and reserve both sides of a handoff as a single transaction.
function reservations(map: ObservatoryMap, trips: Trip[]) {
  const travellers = new Set<string>();
  const reserved: Slot[] = [];
  for (const { route: r, phase } of trips) {
    travellers.add(r.id);
    if (r.to !== map || phase === 'home' || phase === 'returning') continue;
    if (r.companion) travellers.add(r.companion);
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
  const timeLeg = campusLegs(roster);
  const { maps, seats, ids } = roster;
  return (
    id: string,
    destination: string,
    work: Work[],
    clock: Pulse,
    trips: Trip[] = [],
    intent?: Work | IdleVisit
  ): Route | undefined => {
    const task = intent && 'key' in intent ? intent : undefined;
    const outing = intent && 'turn' in intent ? intent : undefined;
    const seat = seats.get(id);
    const from = maps.find((m) => m.id === seat?.floorId),
      to = maps.find((m) => m.id === destination);
    const outward = from && to ? crossings(maps, from, to) : [];
    const out = outward[0]?.depart;
    const back = outward.at(-1)?.arrive;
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
      trips.some((trip) => {
        const { route } = trip;
        return (
          route.id === id ||
          hosting(trip) === id ||
          (edge &&
            (route.id === edge.to ||
              hosting(trip) === edge.to ||
              route.host?.agentId === seats.get(edge.to)?.agent.id))
        );
      }) ||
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
    const outbound = walkToStairs(outward, seat.agent.position, path).map(timeLeg);
    if (outbound.some((leg) => !leg.path.length || (leg.depart.outdoor && !leg.crossingMs))) return;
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
      outing,
    });
    const visit = states.at(-1);
    if (!visit?.targetPoint || visit.visit?.purpose !== (task ? 'handoff' : 'visit')) return;
    const handoff = edge && task ? task.key + ':' + edge.sequence : undefined;
    const host = visit.speechGroupKey
      ? states.find((s) => s !== visit && s.speechGroupKey === visit.speechGroupKey)
      : undefined;
    if (edge && (!host || host.speechGroupKey !== handoff || ids.get(host.agentId) !== edge.to))
      return;
    const companion = outing && host ? ids.get(host.agentId) : undefined;
    const inbound = walkToStairs(crossings(maps, to, from), visit.targetPoint, path).map(timeLeg);
    if (inbound.some((leg) => !leg.path.length || (leg.depart.outdoor && !leg.crossingMs))) return;
    const turnarounds = outbound
      .slice(1)
      .map(({ map, start }, i) => path(map, start, inbound[inbound.length - 1 - i].depart.entry));
    if (turnarounds.some((p) => !p.length)) return;
    const paths = {
      leaving: outbound[0].path,
      visiting: path(to, back.exit, visit.targetPoint),
      returning: inbound[0].path,
      home: path(from, out.exit, seat.agent.position),
    };
    if (Object.values(paths).some((p) => !p.length)) return;
    // Both participants start walking when the guest reaches this floor.
    // A camera switch must not restart the host's walk from their desk.
    const resident = companion && seats.get(companion)?.agent;
    const hostPath =
      resident && host?.targetPoint
        ? resolveObservatoryGridPath(
            to,
            resident.position,
            host.targetPoint,
            assets,
            to.agents.filter((a) => a !== resident).map((a) => a.position),
            tile
          )
        : undefined;
    if (companion && !hostPath?.length) return;
    if (
      edge &&
      clock.now -
        Date.parse(edge.timestamp) +
        (outbound.reduce((n, leg) => n + leg.path.length, 0) + paths.visiting.length) * stepMs +
        (outbound.length - 1) * 1000 +
        outbound.reduce((n, leg) => n + (leg.crossingMs ?? 0), 0) +
        4000 >=
        handoffWindow
    )
      return;
    return {
      id,
      from,
      to,
      out,
      back,
      guest,
      seat,
      visit,
      host,
      hostPath,
      handoff,
      paths,
      outward: outbound,
      inward: inbound,
      turnarounds,
      companion,
      automatic: !!outing,
    };
  };
}

function crossing({ route, phase, leg = 0 }: Trip) {
  if (phase === 'leaving') return route.outward[leg];
  if (phase === 'returning') return route.inward[leg];
}

export function tripFloor(trip: Trip) {
  return crossing(trip)?.map ?? (trip.phase === 'visiting' ? trip.route.to : trip.route.from);
}
export const away = (trip: Trip) => tripFloor(trip) !== trip.route.from;
const tripPath = (trip: Trip) => crossing(trip)?.path ?? trip.route.paths[trip.phase];
export const travelTarget = (trip: Trip) => tripPath(trip).at(-1)!;

export function advanceTrip(
  trip: Trip,
  work: Work[],
  clock: Pulse,
  visible: boolean,
  settled?: Point,
  partnerReady = true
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
    (r.companion && busy(r.companion, work, clock.now)) ||
    (r.handoff && !edge) ||
    (edge && work.some((w) => w.agentId === edge.agentId && w.approval)) ||
    busy(
      r.id,
      work.filter((w) => w !== edge),
      clock.now
    );
  const target = travelTarget(trip);
  const steps = Math.max(
    tripPath(trip).length,
    phase === 'visiting' ? (r.hostPath?.length ?? 0) : 0
  );
  // Only one floor is mounted. Wait for a real tile arrival on screen, and
  // advance an off-screen leg at walking speed while its canvas is unmounted.
  const at = visible
    ? !!settled && !!target && settled.x === target.x && settled.y === target.y
    : age >= steps * stepMs + 1000;
  // Honour a settled tile even on a delayed frame. A long route gets its
  // full walking budget, but a blocked departure still releases the booking.
  const stalled = !at && age > Math.max(35000, steps * stepMs + 8000);
  if (phase === 'leaving' && (interrupted || (trip.outsideSince === undefined && stalled))) {
    if (!trip.leg) return;
    // Already upstairs. Turn around on this landing, then follow the booked
    // chain home. A visible sprite walks from its actual current position.
    const leg = r.inward.length - trip.leg;
    const inward = r.inward.slice();
    const here = inward[leg];
    const outbound = r.outward[trip.leg];
    const consumed = Math.min(outbound.path.length - 1, Math.floor(age / stepMs));
    const walked = [outbound.start, ...outbound.path.slice(0, consumed)];
    const start = walked.pop()!;
    // Backtrack to the foot of the arrival flight. Do not re-enter its exit tile.
    const turn = r.turnarounds[trip.leg - 1];
    inward[leg] = {
      ...here,
      start,
      path: consumed ? [...walked.slice(1).reverse(), ...turn.slice(1)] : turn,
    };
    return { ...next('returning'), route: { ...r, inward }, leg };
  }
  // Keep the desk booked on the walk back, even for a very short run.
  // A review has its own destination, so release the route after spawning.
  if (
    phase === 'home' &&
    (stalled || (age > 0 && work.some((w) => w.agentId === r.id && w.approval)))
  )
    return;
  if (phase === 'visiting' && (interrupted || age > Math.max(35000, steps * stepMs + 18000)))
    return next('returning');
  // Outdoor transit is part of this particular leg. A return visit can
  // traverse several buildings, and each gate owns its own arrival lane.
  if (trip.outsideSince !== undefined) {
    if (r.garden) {
      if (!visitFrame(r.garden, clock.elapsed - trip.outsideSince).complete) return trip;
      return next('home');
    }
    if (clock.elapsed - trip.outsideSince < (crossing(trip)?.crossingMs ?? 0)) return trip;
  } else {
    if (!at) return trip;
    if (crossing(trip)?.depart.outdoor) return { ...trip, outsideSince: clock.elapsed };
  }
  const index = (trip.leg ?? 0) + 1;
  if (
    (phase === 'leaving' && index < r.outward.length) ||
    (phase === 'returning' && index < r.inward.length)
  )
    return { ...next(phase), leg: index };
  if (phase === 'leaving') return next('visiting');
  if (phase === 'returning') return next('home');
  if (phase === 'home') return;
  if (r.companion && !partnerReady) return trip;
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
  const claimed = new Set<string>();
  const result: Trip[] = [];
  for (const original of trips) {
    const { route: r } = original;
    let trip = original;
    if (r.party && r.garden && original.outsideSince !== undefined) {
      // Count the shared pause from the last arrival. A colleague called
      // away by work stops extending the wait on the next pulse.
      const peers = trips.filter((t) => t.route.party === r.party && t.phase === 'leaving');
      const stay = sharedStay(
        original.outsideSince + walkMs(r.garden.path),
        peers.map((t) =>
          t.outsideSince === undefined || !t.route.garden
            ? undefined
            : t.outsideSince + walkMs(t.route.garden.path)
        ),
        clock.elapsed
      );
      if (r.garden.stay !== stay)
        trip = { ...original, route: { ...r, garden: { ...r.garden, stay } } };
    }
    const visible = floor === tripFloor(trip);
    const hostPoint = r.companion && r.host && camera.settledTile?.(r.host.agentId);
    const ready =
      !r.companion ||
      !visible ||
      !!(
        hostPoint &&
        hostPoint.x === r.host?.targetPoint?.x &&
        hostPoint.y === r.host.targetPoint.y
      );
    const next = advanceTrip(trip, work, clock, visible, camera.settledTile?.(r.guest.id), ready);
    if (!next) continue;
    const returningToHall = r.garden && trip.outsideSince !== undefined && next.phase === 'home';
    if (returningToHall || tripFloor(trip) !== tripFloor(next)) {
      const { exit } = returningToHall ? r.out : crossing(trip)!.arrive;
      // Garden and inter-building trips may arrive on the same tile via different routes.
      const arrival = tripFloor(next);
      const lane = JSON.stringify([arrival.id, exit.x, exit.y]);
      if (claimed.has(lane) || (floor === arrival && camera.landingFree?.(exit) === false)) {
        result.push(trip);
        continue;
      }
      claimed.add(lane);
    }
    result.push(next);
  }
  return result;
}

export function travelFloor(floor: ObservatoryMap, trips: Trip[]) {
  const visitors = trips.filter((t) => t.outsideSince !== undefined || away(t));
  if (!visitors.length) return floor;
  const absent = new Set(visitors.map(({ route }) => route.guest.id));
  return {
    ...floor,
    agents: [
      ...floor.agents.filter((a) => !absent.has(a.id)),
      ...visitors
        .filter((trip) => trip.outsideSince === undefined && tripFloor(trip) === floor)
        .map((trip) =>
          trip.leg ? { ...trip.route.guest, position: crossing(trip)!.start } : trip.route.guest
        ),
    ],
  };
}

// The renderer reads entry only when mounting a sprite. Reopen an off-screen
// journey along its path, with space between walkers on the same stairs.
function resumePoint(trip: Trip, elapsed: number, occupied: Set<string>, host?: ObservatoryAgent) {
  const { route: r, phase } = trip;
  const start =
    host?.position ??
    crossing(trip)?.start ??
    {
      leaving: r.seat.agent.position,
      visiting: r.back.exit,
      returning: r.visit.targetPoint!,
      home: r.out.exit,
    }[phase];
  const path = [start, ...(host ? r.hostPath! : tripPath(trip))];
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
  trips: Trip[],
  habits?: Habits
) {
  const states = simulate(work, clock.now, clock.elapsed, clock.reduced, {
    ...reservations(map, trips),
    habits,
  });
  const tasks = trips.length ? indexAgents(work) : undefined;
  const present = new Map(states.map((s) => [s.agentId, s]));
  const occupied = new Set<string>();
  for (const trip of trips) {
    const { route: r, phase } = trip;
    const id = r.guest.id;
    if (trip.outsideSince !== undefined) {
      present.delete(id);
      continue;
    }
    if (away(trip) && map === r.from) present.delete(id);
    if (map !== tripFloor(trip)) continue;
    const entry = { ...r.guest, position: resumePoint(trip, clock.elapsed, occupied) };
    const task = tasks?.get(r.id);
    const state = away(trip) ? { ...r.visit, ...workVisuals(task) } : present.get(id)!;
    if (phase === 'visiting' || phase === 'home') {
      if (
        phase === 'visiting' &&
        r.host &&
        !present.get(r.host.agentId)?.attention &&
        (!r.companion || !busy(r.companion, work, clock.now))
      ) {
        const resident = r.hostPath && map.agents.find((a) => a.id === r.host?.agentId);
        present.set(
          r.host.agentId,
          resident
            ? {
                ...r.host,
                entry: {
                  ...resident,
                  position: resumePoint(trip, clock.elapsed, occupied, resident),
                },
              }
            : r.host
        );
      }
      present.set(id, { ...state, entry });
      continue;
    }
    const flight = crossing(trip)!.depart;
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
