/** The host supplies connected paths. Tile keys must include a floor or map
 * namespace. No renderer, real agent identities or wall clock are needed. */
export type DayRoute = {
  id: string;
  activity: string;
  out: readonly string[];
  back: readonly string[];
  work?: boolean;
};
export type DayOptions = {
  people: number;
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
  const people = integer(options.people, 1, 1000),
    rounds = integer(options.visits ?? 1, 1, 8);
  const interval = integer(options.interval ?? 1, 0, 60),
    stay = integer(options.stay ?? 3, 1, 60);
  const samples = integer(options.samples ?? 180, 0, 600),
    deadline = integer(options.deadline ?? 1000000, 1, 1000000);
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
  for (let round = 0; round < rounds && routes.length; round++) {
    const pool = round % 2 && breaks.length ? breaks : work.length ? work : routes;
    const order = ready.map((_, p) => p).sort((a, b) => ready[a] - ready[b] || a - b);
    for (const person of order) {
      if (ready[person] >= deadline) {
        duration = deadline;
        continue;
      }
      // A visitor returns to the same workstation between different breaks.
      const route = pool[(person + (pool === work ? 0 : Math.floor(round / 2))) % pool.length];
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
      let start = Math.max(ready[person], earliest);
      search: while (start < deadline) {
        for (let i = 0; i < resources.length; i++) {
          const { tile, at, edge } = resources[i];
          if (at.has(start + i) || edge?.has(start + i)) {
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
        traffic.set(tile, (traffic.get(tile) ?? 0) + 1);
      }
      trips.push({ start, end, person, route });
      ready[person] = end;
      if (start + route.out.length <= deadline) visits++;
      if (end <= deadline && round === rounds - 1) returned++;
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
  const times: number[] = [],
    frames: Visitor[][] = [];
  const stride = Math.max(1, Math.ceil(duration / Math.max(1, samples - 1)));
  for (let tick = 0; samples > 0; tick = Math.min(tick + stride, duration)) {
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
    times.push(tick);
    frames.push(frame);
    if (tick === duration || frames.length === samples) break;
  }
  return { duration, returned, visits, waits, peak, traffic, queues, times, frames };
}
