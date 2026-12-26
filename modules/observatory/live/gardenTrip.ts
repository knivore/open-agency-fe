import { createSchedule, dailyChoice, type Routine } from '../world-sim/routines';
import { breakSchedule } from './simulation';
import { busy, hosting, type buildingRoutes, type Trip, type Pulse } from './floorTravel';
import type { Work } from './activity';
import type { Grounds, Item, Point } from '../world-sim/grounds';
import { reserve } from '../world-sim/journey';
import { resolveObservatoryGridPath } from '../engine/rendering/agentBehaviorTargets';
import { passage, type StairFlight } from '../engine/world/stairs';
import { sites } from '../generation/campus';

export function gardenTrip(
  ...args: [...Parameters<typeof buildingRoutes>, Grounds, string, Item, Work[], Pulse, Trip[]]
): Trip | undefined {
  const [plan, assets, tile, grounds, id, item, work, clock, trips] = args;
  const seat = plan.seats.get(id);
  const from = plan.maps.find((m) => m.id === seat?.floorId);
  if (
    !from ||
    !seat ||
    clock.reduced ||
    busy(id, work, clock.now) ||
    trips.some((t) => t.route.id === id || hosting(t) === id)
  )
    return;
  const first = sites(plan.maps).find((group) => group.floors.includes(from))!.floors[0];
  const garden = reserve(
    grounds,
    first.id,
    item,
    trips.flatMap((t) => t.route.garden ?? [])
  );
  if (!garden) return;
  const avoid = from.agents.filter((a) => a.id !== seat.agent.id).map((a) => a.position);
  const path = (a: Point, b: Point) => resolveObservatoryGridPath(from, a, b, assets, avoid, tile);
  // Use the existing landing. Single-storey buildings leave through a reachable hall.
  const hall = from.rooms.find(passage)?.bounds;
  const lane = from.stairs?.find((f) => f.outdoor) ?? from.stairs?.[0];
  if (!lane && !hall) return;
  const center = lane?.entry ?? {
    x: hall!.x + Math.floor(hall!.width / 2),
    y: hall!.y + Math.floor(hall!.height / 2),
  };
  const flight: StairFlight = {
    ...center,
    width: 1,
    level: 1,
    entry: center,
    exit: lane?.exit ?? center,
    step: 1,
    destination: from.id,
    outdoor: true,
  };
  const leaving = path(seat.agent.position, flight.entry),
    home = path(flight.exit, seat.agent.position);
  if (!leaving.length || !home.length) return;
  const visit = { agentId: seat.agent.id, targetPoint: flight.entry };
  const route = {
    id,
    from,
    to: from,
    out: flight,
    back: flight,
    guest: seat.agent,
    seat,
    visit,
    garden,
    automatic: false,
    paths: { leaving, home, visiting: [], returning: [] },
    outward: [
      { map: from, depart: flight, arrive: flight, start: seat.agent.position, path: leaving },
    ],
    inward: [],
    turnarounds: [],
  };
  return { route, phase: 'leaving', since: clock.elapsed };
}
export type Context = [...Parameters<typeof buildingRoutes>, Grounds];
export function groupTrip(
  context: Context,
  ids: string[],
  item: Item,
  work: Work[],
  clock: Pulse,
  trips: Trip[]
): Trip[] {
  if (!ids.length || ids.length > 4) return [];
  const party: Trip[] = [];
  // Reserve the whole table or leave everyone free. A failed second path
  // must never send the first person to a meeting alone.
  for (const id of ids) {
    const trip = gardenTrip(...context, id, item, work, clock, [...trips, ...party]);
    if (!trip) return [];
    if (ids.length > 1) trip.route.party = ids;
    party.push(trip);
  }
  return party;
}
export function gardenScheduler(context: Context) {
  const [plan, , , grounds] = context;
  const tick = createSchedule();
  let turn = 0;
  return (
    routine: Routine,
    weather: string,
    work: Work[],
    clock: Pulse,
    trips: Trip[],
    connected: boolean,
    unavailable: (id: string) => boolean = () => false,
    available: (item: Item) => boolean = () => true
  ) => {
    const enabled = connected && !clock.reduced && routine !== 'off';
    const engaged = new Set(trips.flatMap((t) => [t.route.id, hosting(t)]));
    const free = enabled
      ? [...plan.seats.keys()].filter(
          (id) => !unavailable(id) && !busy(id, work, clock.now) && !engaged.has(id)
        )
      : [];
    const ready = tick(
      clock.elapsed,
      free,
      enabled,
      (id) => {
        const seat = plan.seats.get(id)!;
        const agents = plan.maps.find((m) => m.id === seat.floorId)!.agents;
        return !breakSchedule(agents.length, clock.elapsed).active(
          agents.findIndex((a) => a.id === seat.agent.id)
        );
      },
      routine === 'social' ? 2 : 1
    );
    if (!ready.length) return [];
    const schedule = dailyChoice(
      ready[0],
      new Date(clock.now).getHours(),
      weather,
      routine,
      turn++
    );
    for (const kind of schedule) {
      const candidates = grounds.items.filter((i) => i.kind === kind && available(i));
      if (!candidates.length) continue;
      const share = routine === 'social' || kind === 'games' || kind === 'cafeteria';
      const group = share ? ready.slice(0, kind === 'cafeteria' ? 3 : 2) : ready.slice(0, 1);
      for (let count = group.length; count >= 1; count--) {
        if ((kind === 'games' || routine === 'social') && count < 2) break;
        for (const item of candidates) {
          const booked = groupTrip(context, group.slice(0, count), item, work, clock, trips);
          if (booked.length)
            return booked.map((t) => ({ ...t, route: { ...t.route, automatic: true } }));
        }
      }
    }
    return [];
  };
}
