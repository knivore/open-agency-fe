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
