import { expect, it } from 'vitest';
import { draft, assets } from './fixtures';
import { inspectBuilding } from './inspect';
import { dayRoutes, exportDay } from './routes';
it('exports anonymous, replayable itineraries without account or furniture identifiers', () => {
  const layout = draft();
  layout.world.maps[0].objects[0].runtime = {
    ...layout.world.maps[0].objects[0].runtime,
    workflowId: 'private-workflow',
  };
  const report = inspectBuilding(layout, assets);
  const options = { people: 10, visits: 3, interval: 2 };
  const text = JSON.stringify(exportDay(dayRoutes(report), options));
  expect(text).not.toContain('private-workflow');
  expect(text).not.toContain('object:');
  expect(text).not.toContain('agent:');
  const data = JSON.parse(text);
  expect(data.schema).toBe('observatory.day.v1');
  expect(simulateDay(data.routes, data.options).returned).toBe(options.people);
});
import { simulateDay } from '../world-sim/day';
it('requires the reciprocal flight and keeps equal tile coordinates on separate levels distinct', () => {
  const report = inspectBuilding(draft(), assets);
  const trips = dayRoutes(report);
  const upstairs = trips.filter((t) => t.out.some((k) => k.startsWith('1/')));
  expect(upstairs.length).toBeGreaterThan(0);
  for (const t of upstairs) {
    expect(t.out[0]).toBe(t.back.at(-1));
    expect(t.out.at(-1)).toBe(t.back[0]);
  }
  expect(
    simulateDay(trips, { people: 300, visits: 3, interval: 1, stay: 3, samples: 12 }).returned
  ).toBe(300);
  report.floors[1].flights.length = 0;
  expect(dayRoutes(report).every((t) => t.out.every((k) => k.startsWith('0/')))).toBe(true);
});
