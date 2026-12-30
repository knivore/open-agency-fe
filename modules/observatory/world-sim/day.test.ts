import { expect, it } from 'vitest';
import { simulateDay } from './day';
const route = { id: 'desk', out: ['a', 'b', 'c'], back: ['c', 'b', 'a'], activity: 'Coffee' };
it('queues simultaneous departures at a shared counter and releases the tile before another arrival', () => {
  const scenario = { people: 3, visits: 1, interval: 0, stay: 2 };
  const day = simulateDay([route], scenario);
  expect(day.returned).toBe(3);
  expect(day.visits).toBe(3);
  expect(day.waits).toBeGreaterThan(0);
  expect(day.frames.every((frame) => new Set(frame.map((a) => a.tile)).size === frame.length)).toBe(
    true
  );
  expect(day.frames.flat().some((a) => a.activity === 'Coffee')).toBe(true);
  expect(day.frames.at(-1)).toEqual([]);
  expect(simulateDay([route], scenario)).toEqual(day);
});
it('cannot teleport through a broken return or accept unlimited populations', () => {
  expect(() => simulateDay([{ ...route, back: ['z', 'a'] }], { people: 2 })).toThrow();
  expect(() => simulateDay([route], { people: 9000 })).toThrow();
  expect(simulateDay([], { people: 2 }).returned).toBe(0);
});
it('reserves opposite edges, admits independent aisles together and supports a partial day', () => {
  const other = { ...route, id: 'other', out: ['b', 'a', 'd'], back: ['d', 'a', 'b'] };
  const busy = simulateDay([route, other], { people: 2, interval: 0, stay: 1 });
  expect(busy.waits).toBeGreaterThan(0);
  const fast = simulateDay([route, { ...route, id: 'other', out: ['e', 'f'], back: ['f', 'e'] }], {
    people: 2,
    interval: 0,
    stay: 1,
  });
  expect(fast.waits).toBe(0);
  expect(fast.peak).toBe(2);
  expect(simulateDay([route], { people: 3, deadline: 2 }).returned).toBe(0);
  expect(simulateDay([route], { people: 1000, samples: 0 }).frames).toEqual([]);
});
it('keeps a desk stable between breaks and accounts only for waiting before cutoff', () => {
  const routes = [
    { ...route, work: true },
    { id: 'desk2', out: ['d', 'e'], back: ['e', 'd'], activity: 'Read', work: true },
    { id: 'lunch', activity: 'Eat', out: ['a', 'f'], back: ['f', 'a'] },
  ];
  const result = simulateDay(routes, { people: 1, visits: 3, stay: 1 });
  expect(result.frames.flat().filter((a) => a.tile === 'c')).toHaveLength(2);
  expect(result.frames.flat().some((a) => a.activity === 'Eat')).toBe(true);
  expect(simulateDay([route], { people: 3, visits: 5, deadline: 1, interval: 0 }).waits).toBe(2);
  expect(simulateDay([route], { people: 2, samples: 1 }).frames).toHaveLength(1);
});
it('runs a repeatable eight-hour schedule with stable desks, breaks, staggered lunches and movement separate from stays', () => {
  const routes = [
    { ...route, work: true },
    ...['coffee', 'table', 'read'].map((action) => ({
      id: action,
      activity: action,
      action,
      out: ['a', action],
      back: [action, 'a'],
    })),
  ];
  const options = { schedule: 'shift' as const, people: 8, samples: 180 };
  const day = simulateDay(routes, options);
  expect(day.duration).toBe(8 * 3600);
  expect(day.returned).toBe(8);
  expect(day.visits).toBe(56);
  expect(day.byRoute.get('desk')?.visits).toBe(32);
  // A table can also be used outside lunch when coffee and reading are busy.
  expect(day.byRoute.get('table')?.visits).toBeGreaterThanOrEqual(4);
  expect(day.movement.get('c')).toBe(32);
  expect(day.traffic.get('c')).toBeGreaterThan(32);
  expect(day.times.at(-1)).toBe(day.duration);
  expect(day.frames.filter((f) => f.length).length).toBeGreaterThan(70);
  for (const t of [180, 195, 210, 225])
    expect(
      day.times.some(
        (time, i) =>
          time >= t * 60 && time < (t + 5) * 60 && day.frames[i].some((v) => v.route === 'table')
      )
    ).toBe(true);
  for (const f of day.frames) expect(new Set(f.map((v) => v.tile)).size).toBe(f.length);
  expect(simulateDay(routes, options)).toEqual(day);
});
it('excludes missed arrivals and distinguishes contact conflicts from a shared entrance', () => {
  const truncated = simulateDay([route], { people: 1, deadline: 2 });
  expect(truncated.byRoute.size).toBe(0);
  const shared = simulateDay(
    [route, { ...route, id: 'other', out: ['a', 'd'], back: ['d', 'a'] }],
    { interval: 0, people: 2 }
  );
  expect(shared.queues.get('a')).toBeGreaterThan(0);
  expect(shared.byRoute.get('other')?.blocked).toBe(0);
  expect(
    simulateDay([route], { people: 3, stay: 8, interval: 0 }).byRoute.get('desk')?.blocked
  ).toBe(2);
});
it('counts redirected requests separately from confirmed visits and delays', () => {
  const options = { people: 8, schedule: 'shift' as const };
  const coffee = { ...route, id: 'coffee', action: 'coffee' };
  const tea = { ...route, id: 'tea', out: ['a', 'd', 'e'], back: ['e', 'd', 'a'], action: 'other' };
  const day = simulateDay([coffee, tea], options);
  expect(day.byRoute.get('coffee')?.diverted).toBeGreaterThan(0);
  expect([...day.byRoute.values()].reduce((n, r) => n + r.visits, 0)).toBe(day.visits);
  expect(day.visits).toBe(24);
});
