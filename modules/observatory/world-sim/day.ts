import { sampleTimes, shiftChoice, shiftDuration, shiftPlan } from './shift';
import { emptyUse, type Use } from './utilization';
import type { Activity } from './activityChoice';

/** The host supplies connected paths. Tile keys must include a floor or map
 * namespace. No renderer, real agent identities or wall clock are needed. */
export type DayRoute = {
  id: string;
  activity: string;
  out: readonly string[];
  back: readonly string[];
  work?: boolean;
  action?: string;
  resource?: string;
};
export type DayOptions = {
  people: number;
  schedule?: 'shift' | 'custom';
  visits?: number;
  interval?: number;
  stay?: number;
  deadline?: number;
  samples?: number;
};
export type Visitor = { person: number; tile: string; activity: string; route: string };
function integer(n: number, min: number, max: number) {
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw RangeError('Expected a whole number between ' + min + ' and ' + max);
  return n;
}
export function simulateDay(routes: readonly DayRoute[], options: DayOptions) {
  const shift = options.schedule === 'shift';
  const people = integer(options.people, 1, 1000),
    rounds = shift ? 0 : integer(options.visits ?? 1, 1, 8);
  const interval = shift ? 0 : integer(options.interval ?? 1, 0, 60),
    stay = shift ? 30 : integer(options.stay ?? 3, 1, 60);
  const samples = integer(options.samples ?? 180, 0, 600),
    deadline = shift ? shiftDuration : integer(options.deadline ?? 1000000, 1, 1000000);
  for (const r of routes)
    if (
      !r.out.length ||
      !r.back.length ||
      r.out[0] !== r.back.at(-1) ||
      r.out.at(-1) !== r.back[0] ||
      [...r.out, ...r.back].some((t) => !t)
    )
      throw Error('A visit needs a connected return path.');
  const work = routes.filter((r) => r.work),
    breaks = routes.filter((r) => !r.work);
  const plan = shift
    ? shiftPlan(work, breaks)
    : Array.from({ length: rounds }, (_, round) => ({
        pool: round % 2 && breaks.length ? breaks : work.length ? work : routes,
        release: () => 0,
      }));
  const recent = Array.from({ length: people }, (): Activity[] => []);
  const byRoute = new Map<string, Use>();
  function usage(route: DayRoute) {
    let data = byRoute.get(route.id);
    if (!data) byRoute.set(route.id, (data = emptyUse()));
    return data;
  }
  const movement = new Map<string, number>();
  const contacts = new Map<string, Set<number>>();
  const traffic = new Map<string, number>(),
    queues = new Map<string, number>();
  const ready = Array.from({ length: people }, (_, p) => p * interval);
  const trips: { start: number; end: number; person: number; route: DayRoute }[] = [];
  const exits: number[] = [];
  const tiles = new Map<string, Set<number>>(),
    edges = new Map<string, Set<number>>();
  function book(calendar: Map<string, Set<number>>, key: string) {
    let slots = calendar.get(key);
    if (!slots) calendar.set(key, (slots = new Set()));
    return slots;
  }
  let waits = 0,
    visits = 0,
    returned = 0,
    duration = 0,
    peak = 0,
    head = 0;
  // Reserve the whole excursion before leaving the queue. Starting times
  // are FIFO. Opposing visitors cannot swap through each other in a narrow lane.
  // Waiting happens off-map, so delaying a trip cannot strand the previous one.
  let earliest = 0;
  for (let round = 0; round < plan.length && routes.length; round++) {
    const { pool, release } = plan[round];
    for (let p = 0; p < people; p++) ready[p] = Math.max(ready[p], release(p));
    const order = ready.map((_, p) => p).sort((a, b) => ready[a] - ready[b] || a - b);
    for (const person of order) {
      if (ready[person] >= deadline || (earliest >= deadline && shift)) {
        duration = deadline;
        continue;
      }
      // A visitor returns to the same workstation between different breaks.
      let start = Math.max(ready[person], earliest);
      const route =
        shift && pool === breaks
          ? shiftChoice(
              pool,
              start,
              person,
              recent[person],
              (candidate) => {
                const booked = contacts.get(candidate.back[0]);
                if (!booked) return false;
                const arrival = start + candidate.out.length - 1;
                for (let i = 0; i < stay; i++) if (booked.has(arrival + i)) return true;
                return false;
              },
              (preferred) => {
                usage(preferred).diverted++;
              }
            )
          : pool[(person + (pool === work ? 0 : Math.floor(round / 2))) % pool.length];
      const path = [
        ...route.out.slice(0, -1),
        ...Array<string>(stay).fill(route.back[0]),
        ...route.back.slice(1),
      ];
      const resources = path.map((tile, i) => {
        const prev = path[i - 1];
        const edge =
          i && prev !== tile
            ? book(edges, JSON.stringify(prev < tile ? [prev, tile] : [tile, prev]))
            : undefined;
        return { tile, at: book(tiles, tile), edge };
      });
      let blocked = false;
      const arrival = route.out.length - 1;
      const contact = book(contacts, route.back[0]);
      search: while (start < deadline) {
        for (let i = 0; i < resources.length; i++) {
          const { tile, at, edge } = resources[i];
          if (at.has(start + i) || edge?.has(start + i)) {
            if (i >= arrival && i < arrival + stay && contact.has(start + i)) blocked = true;
            queues.set(tile, (queues.get(tile) ?? 0) + 1);
            start++;
            continue search;
          }
        }
        break;
      }
      earliest = start;
      waits += Math.max(0, Math.min(start, deadline) - ready[person]);
      if (start >= deadline) {
        duration = deadline;
        ready[person] = deadline;
        continue;
      }
      const end = start + path.length;
      for (let i = 0; i < resources.length && i + start < deadline; i++) {
        const { tile, at, edge } = resources[i];
        at.add(i + start);
        edge?.add(i + start);
        if (i && tile !== path[i - 1]) movement.set(tile, (movement.get(tile) ?? 0) + 1);
        traffic.set(tile, (traffic.get(tile) ?? 0) + 1);
      }
      trips.push({ start, end, person, route });
      ready[person] = end;
      if (start + arrival < deadline) {
        visits++;
        const use = usage(route);
        const occupied = Math.min(stay, deadline - start - arrival);
        for (let i = 0; i < occupied; i++) contact.add(start + arrival + i);
        use.occupied += occupied;
        use.visits++;
        if (blocked) use.blocked++;
        if (shift && !route.work)
          recent[person].unshift({
            action: route.action ?? '',
            resource: route.resource ?? route.id,
          });
      }
      if (end <= deadline && round === plan.length - 1) returned++;
      duration = Math.min(deadline, Math.max(duration, end));
      // Starts are ordered, but a later short trip may finish first.
      for (let i = exits.length - 1; i >= 0; i--)
        if (exits[i] <= start) {
          exits[i] = exits.at(-1)!;
          exits.pop();
        }
      exits.push(end);
      peak = Math.max(peak, exits.length);
    }
  }
  if (shift) duration = deadline;
  const times = sampleTimes(trips, samples, duration, shift);
  const frames: Visitor[][] = [];
  for (const tick of times) {
    const frame: Visitor[] = [];
    while (head < trips.length && trips[head].end <= tick) head++;
    for (let j = head; j < trips.length && trips[j].start <= tick; j++) {
      const { person, route, start, end } = trips[j];
      if (tick >= end) continue;
      const elapsed = tick - start,
        at = elapsed - route.out.length + 1;
      const tile =
        at < 0 ? route.out[elapsed] : at < stay ? route.back[0] : route.back[at - stay + 1];
      frame.push({
        person,
        tile,
        route: route.id,
        activity: at < 0 ? 'Walking' : at < stay ? route.activity : 'Returning',
      });
    }
    frames.push(frame);
  }
  return {
    duration,
    returned,
    visits,
    waits,
    peak,
    traffic,
    queues,
    times,
    frames,
    movement,
    byRoute,
  };
}
