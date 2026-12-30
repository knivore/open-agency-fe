import type { Report } from './inspect';
import type { DayRoute, DayOptions } from '../world-sim/day';
import { key } from '../generation/furnishingRoutes';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
const path = (index: number, route: Point[]) => route.map((p) => index + '/' + key(p));
const join = (a: string[], b: string[]) =>
  a.at(-1) === b[0] ? [...a, ...b.slice(1)] : [...a, ...b];

export function routeId(index: number, id: string) {
  return index + '/' + id;
}
export function dayRoutes(report: Report) {
  let out: string[] = [],
    back: string[] = [];
  const routes: DayRoute[] = [];
  for (const [i, floor] of report.floors.entries()) {
    if (i) {
      const prev = report.floors[i - 1];
      const up = prev.flights.find((s) => s.ok && s.destination === floor.map.id);
      const down = floor.flights.find((s) => s.ok && s.destination === prev.map.id);
      // Leave the destination via its entry lane and arrive via its exit.
      // Reversing the outward path would walk through the railing.
      if (!up || !down) break;
      out = join(join(out, path(i - 1, up.out)), path(i, down.back));
      back = join(join(path(i, down.out), path(i - 1, up.back)), back);
    }
    for (const stop of floor.stops) {
      if (!stop.back.length || stop.object.runtime?.role === 'workstation-seat') continue;
      routes.push({
        id: routeId(i, stop.id),
        resource: routeId(i, stop.slot?.propId ?? stop.object.id),
        action: stop.slot?.furniture?.id,
        activity: stop.label,
        work: stop.work,
        out: join(out, path(i, stop.out)),
        back: join(path(i, stop.back), back),
      });
    }
  }
  return routes;
}

// The portable file contains geometry, never the source layout or custom
// activity text. A game can bind each anonymous route to its own animations.
export function exportDay(routes: DayRoute[], options: DayOptions) {
  const ids = new Map<string, string>();
  function anonymous(resource?: string) {
    if (resource === undefined) return;
    if (!ids.has(resource)) ids.set(resource, String(ids.size));
    return ids.get(resource);
  }
  return {
    schema: 'observatory.day.v1',
    options:
      options.schedule === 'shift'
        ? { schedule: options.schedule, people: options.people, samples: options.samples }
        : options,
    routes: routes.map(({ out, back, work, resource, action }, index) => ({
      id: String(index),
      out,
      back,
      work,
      resource: anonymous(resource),
      action,
      activity: work ? 'Work' : 'Break',
    })),
  };
}
