import {
  activities,
  isFacility,
  entrance,
  location,
  pauseMs,
  stopAt,
  trail,
  type Grounds,
  type Item,
  type Point,
  type Stop,
} from './grounds';
import { switchId } from './objects';

// Time belongs to the host. Pausing a renderer must never advance a journey.
export const stepMs = 385;
// Outdoor paths include the gate itself. Only edges take time.
export const walkMs = (path: readonly Point[]) => Math.max(1, path.length - 1) * stepMs;
export function sharedStay(arrived: number, peers: (number | undefined)[], now: number) {
  const last = Math.max(arrived, ...peers.map((t) => t ?? now));
  return pauseMs + Math.min(35000, last - arrived);
}
export function reserve(
  g: Grounds,
  from: string,
  requested: Item,
  others: Stop[] = [],
  closed?: ReadonlySet<string>
) {
  const lot = g.lots.find((l) => l.id === from);
  const id = switchId(requested);
  if (!lot || closed?.has(id)) return;
  // A saved request may come from a different object instance or an earlier draft.
  const item = g.items.find((i) => switchId(i) === id);
  return item && stopAt(g, entrance(lot), item, others);
}
export function visitFrame(stop: Stop, elapsed: number) {
  const outdoorMs = walkMs(stop.path);
  const returning = elapsed - outdoorMs - stop.stay;
  const atStop = elapsed >= outdoorMs && returning <= 0;
  return {
    point: location(stop.path, returning > 0 ? 1 - returning / outdoorMs : elapsed / outdoorMs),
    atStop,
    activity: atStop && isFacility(stop.item.kind) ? activities[stop.item.kind] : undefined,
    complete: returning >= outdoorMs,
  };
}
// One cache per immutable map. Dropping a world also drops all its routes.
export function createCrossings(g: Grounds) {
  const gates = new Map(g.lots.map((l) => [l.id, entrance(l)]));
  const routes = new Map<string, Point[]>();
  function route(from: string, to: string) {
    const a = gates.get(from),
      b = gates.get(to);
    if (!a || !b) return;
    const pair = JSON.stringify([from, to]);
    let path = routes.get(pair);
    if (!path) {
      path = trail(g, a, b);
      routes.set(pair, path);
    }
    return path.length ? path : undefined;
  }
  function sample(from: string, to: string, elapsed: number) {
    const path = route(from, to);
    if (path) return location(path, elapsed / walkMs(path));
  }
  sample.duration = (from: string, to: string) => {
    const path = route(from, to);
    return path && walkMs(path);
  };
  return sample;
}
