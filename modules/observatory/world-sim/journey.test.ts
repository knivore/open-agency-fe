import { expect, it } from 'vitest';
import {
  basicGrounds,
  entrance,
  createCrossings,
  reserve,
  visitFrame,
  sharedStay,
  outdoorMs,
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
  a.stay = sharedStay(0, [0, 3200], 5000);
  const t = outdoorMs + 3200;
  const first = visitFrame(a, t);
  const second = visitFrame(b, t - 3200);
  expect(first.atStop && second.atStop).toBe(true);
  expect(visitFrame(a, outdoorMs - 1).activity).toBeUndefined();
  expect(first.activity).toBe('Lunch');
  expect(second.activity).toBe('Lunch');
  expect(visitFrame(a, t + 10001).activity).toBeUndefined();
  expect(first.point).not.toEqual(second.point);
  expect(visitFrame(a, t + 10001).atStop).toBe(false);
  expect(visitFrame(a, t + 10000 + outdoorMs)).toMatchObject({
    point: entrance(g.lots[0]),
    complete: true,
  });
  expect(sharedStay(100, [100, undefined], 1000000)).toBe(45000);
});
it('handles crossings independently of a renderer, including missing endpoints', () => {
  const g = basicGrounds(['west', 'east']);
  const cross = createCrossings(g);
  expect(cross('west', 'east', 0)).toEqual(entrance(g.lots[0]));
  expect(cross('west', 'east', outdoorMs)).toEqual(entrance(g.lots[1]));
  expect(cross('east', 'west', outdoorMs)).toEqual(entrance(g.lots[0]));
  expect(cross('west', 'unknown', 1000)).toBeUndefined();
});
