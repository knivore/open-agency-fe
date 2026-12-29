import { expect, it } from 'vitest';
import {
  basicGrounds,
  entrance,
  createCrossings,
  reserve,
  visitFrame,
  sharedStay,
  walkMs,
  switchId,
} from './index';

it('runs a group visit with staggered departures, a shared pause and a return to each gate', () => {
  const g = basicGrounds(['west', 'east']);
  const lunch = g.items.find((item) => item.kind === 'cafeteria')!;
  const a = reserve(g, 'west', { ...lunch })!;
  const b = reserve(g, 'east', lunch, [a])!;
  expect(reserve(g, 'missing', lunch)).toBeUndefined();
  expect(reserve(g, 'east', lunch, [], new Set([switchId(lunch)]))).toBeUndefined();
  expect(visitFrame(a, 0).point).toEqual(entrance(g.lots[0]));
  const arrivals = [walkMs(a.path), 3200 + walkMs(b.path)];
  a.stay = sharedStay(arrivals[0], arrivals, 5000);
  b.stay = sharedStay(arrivals[1], arrivals, 5000);
  const t = Math.max(...arrivals);
  const first = visitFrame(a, t);
  const second = visitFrame(b, t - 3200);
  expect(first.atStop && second.atStop).toBe(true);
  expect(visitFrame(a, walkMs(a.path) - 1).activity).toBeUndefined();
  expect(first.activity).toBe('Lunch');
  expect(second.activity).toBe('Lunch');
  expect(visitFrame(a, t + 10001).activity).toBeUndefined();
  expect(first.point).not.toEqual(second.point);
  expect(visitFrame(a, t + 10001).atStop).toBe(false);
  expect(visitFrame(a, t + 10000 + walkMs(a.path))).toMatchObject({
    point: entrance(g.lots[0]),
    complete: true,
  });
  expect(sharedStay(100, [100, undefined], 1000000)).toBe(45000);
});
it('handles crossings independently of a renderer, including missing endpoints', () => {
  const g = basicGrounds(['west', 'east']);
  const cross = createCrossings(g);
  expect(cross('west', 'east', 0)).toEqual(entrance(g.lots[0]));
  const duration = cross.duration('west', 'east')!;
  expect(cross('west', 'east', duration - 1)).not.toEqual(entrance(g.lots[1]));
  expect(cross('west', 'east', duration)).toEqual(entrance(g.lots[1]));
  expect(cross('east', 'west', cross.duration('east', 'west')!)).toEqual(entrance(g.lots[0]));
  expect(cross('west', 'unknown', 1000)).toBeUndefined();
});

it('walks one tile per beat, turns at corners and returns from the exact place reserved', () => {
  const path = [
    { x: 1, y: 1 },
    { x: 2, y: 1 },
    { x: 2, y: 2 },
  ];
  const stop = { path, stay: 1000, item: { kind: 'bench' as const, x: 3, y: 2 } };
  expect(visitFrame(stop, 385).point).toEqual(path[1]);
  expect(visitFrame(stop, 769).atStop).toBe(false);
  expect(visitFrame(stop, 770).atStop).toBe(true);
  expect(visitFrame(stop, 2155).point).toEqual(path[1]);
  expect(visitFrame(stop, 2540).complete).toBe(true);
  const cross = createCrossings(basicGrounds(['one', 'two']));
  const a = cross('one', 'two', 0)!;
  const b = cross('one', 'two', 385)!;
  expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeCloseTo(1);
});
