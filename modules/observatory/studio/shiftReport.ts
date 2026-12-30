import type { simulateDay } from '../world-sim/day';
import { addUse, emptyUse, suggestFurniture, type FurnitureUse } from '../world-sim/utilization';
import type { Report } from './inspect';
import { routeId, dayRoutes } from './routes';

type Day = ReturnType<typeof simulateDay>;

export function tileCounts(data: ReadonlyMap<string, number>, index: number) {
  const prefix = index + '/';
  return [...data]
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, count]): [string, number] => [key.slice(prefix.length), count])
    .sort((a, b) => b[1] - a[1]);
}

// Count destinations in their own room. The busiest transit corridor may
// have many entries but no destinations, and is reported separately.
export function floorReport(
  report: Report,
  day: Day,
  index: number,
  people: number,
  routes = dayRoutes(report)
) {
  const floor = report.floors[index];
  const local = new Map(routes.filter((r) => r.id.startsWith(index + '/')).map((r) => [r.id, r]));
  const totals = new Map<string, FurnitureUse>();
  const rooms = floor.map.rooms.map((room) => ({ id: room.id, name: room.name, ...emptyUse() }));
  const outside = { id: '', name: 'Common areas', ...emptyUse() };
  const seats = new Map<string, Set<string>>();
  for (const stop of floor.stops) {
    const route = local.get(routeId(index, stop.id));
    if (!route) continue;
    const id = stop.slot?.propId ?? stop.object.id;
    const room = rooms.find((r) => r.id === stop.object.roomId);
    const data = day.byRoute.get(route.id);
    const item = totals.get(id) ?? {
      id,
      room: room?.name ?? floor.map.name,
      work: stop.work,
      action: route.action ?? '',
      label: stop.label,
      capacity: 1,
      ...emptyUse(),
    };
    const points = seats.get(id) ?? new Set<string>();
    points.add(route.back[0]);
    seats.set(id, points);
    item.capacity = points.size;
    if (data) {
      addUse(room ?? outside, data);
      if (!item.visits) {
        item.action = route.action ?? '';
        item.label = stop.label;
      }
      addUse(item, data);
    }
    totals.set(id, item);
  }
  if (outside.visits) rooms.push(outside);
  const furniture = [...totals.values()].sort((a, b) => b.visits - a.visits);
  rooms.sort((a, b) => b.visits - a.visits);
  const movement = tileCounts(day.movement, index);
  const queue = tileCounts(day.queues, index)[0];
  const peak = movement[0] && { tile: movement[0][0], count: movement[0][1] };
  const advice: string[] = [];
  if (!local.size)
    advice.push(
      index
        ? 'Check reciprocal stairs, entrances and reachable contacts.'
        : 'Check the entrance and return paths to furniture.'
    );
  else {
    if (!furniture.some((f) => f.work))
      advice.push('No accessible workstations here. Review desk and chair access.');
    if (!furniture.some((f) => !f.work))
      advice.push('Add an accessible break spot away from assigned desks.');
    if (queue && queue[1] >= people)
      advice.push(
        'Check the approach at (' +
          queue[0] +
          ') or stagger arrivals. This tile delayed ' +
          queue[1] +
          ' departure attempts.'
      );
    const desks = routes.filter((r) => r.work).length;
    if (desks && desks < people)
      advice.push(
        'The building has ' +
          desks +
          ' reachable desks for ' +
          people +
          ' visitors. Review capacity for simultaneous work.'
      );
    if (day.returned < people)
      advice.push('Some routes missed closing time. Try fewer visitors or shorter trips.');
  }
  const tips = suggestFurniture(furniture, day.duration);
  return {
    rooms,
    furniture,
    advice,
    tips,
    peak,
    entries: movement.reduce((n, [, count]) => n + count, 0),
  };
}
