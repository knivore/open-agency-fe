import { it, expect } from 'vitest';
import { assets, draft } from './fixtures';
import { inspectBuilding } from './inspect';
import { dayRoutes, exportDay } from './routes';
import { floorReport } from './shiftReport';
import { floors, tileFor } from '../visual/stage';
import { simulateDay } from '../world-sim/day';

const options = { people: 30, schedule: 'shift' as const };
it.each(Object.entries(floors))(
  'schedules connected contacts and reports destinations and actual movement in %s',
  (_, map) => {
    const layout = draft();
    layout.world.maps = [map];
    layout.world.grid = { size: map.size, tileSize: tileFor(map) };
    const report = inspectBuilding(layout, assets);
    const routes = dayRoutes(report);
    expect(routes.length).toBeGreaterThan(0);
    const day = simulateDay(routes, options);
    const stats = floorReport(report, day, 0, options.people);
    expect(day.returned).toBe(options.people);
    expect(stats.entries).toBeGreaterThan(0);
    expect(stats.rooms.reduce((n, r) => n + r.visits, 0)).toBe(day.visits);
    expect(stats.furniture.reduce((n, r) => n + r.visits, 0)).toBe(day.visits);
    expect(stats.furniture.every((item) => item.capacity >= 1)).toBe(true);
    expect(stats.peak?.count).toBeGreaterThan(0);
  }
);
it('covers both levels, replays anonymous geometry identically and flags a disconnected floor', () => {
  const report = inspectBuilding(draft(), assets);
  const routes = dayRoutes(report);
  const day = simulateDay(routes, options);
  expect(day.returned).toBe(30);
  expect(floorReport(report, day, 1, 30).entries).toBeGreaterThan(0);
  const data = exportDay(routes, options);
  expect(JSON.stringify(data)).not.toContain(report.floors[0].stops[0].object.id);
  expect(data.routes.every((r) => !r.resource || /^\d+$/.test(r.resource))).toBe(true);
  const replay = simulateDay(data.routes, data.options);
  expect(replay.movement).toEqual(day.movement);
  expect(replay.waits).toBe(day.waits);
  report.floors[1].flights.length = 0;
  const limited = simulateDay(dayRoutes(report), options);
  expect(floorReport(report, limited, 1, 30).advice.join(' ')).toMatch(/stairs/i);
});
