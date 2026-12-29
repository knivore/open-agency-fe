import { expect, it } from 'vitest';
import { spaceWalkers } from './walkerSpacing';

it('only moves walkers in conflict, using stable lanes and keeping furniture contacts fixed', () => {
  const a = { id: 'a', point: { x: 4, y: 3 }, walking: 'right' as const };
  const b = { ...a, id: 'b', walking: 'left' as const };
  const c = { ...a, id: 'c', point: { x: 8, y: 2 } };
  const [first, second, far] = spaceWalkers([a, b, c]);
  expect(first.point.x).toBe(a.point.x);
  expect(first.point.y).toBeGreaterThan(second.point.y);
  expect(far).toBe(c);
  expect(spaceWalkers([c, b, a])).toEqual([far, second, first]);
  const seated = { ...a, atStop: true };
  const [atSeat, passing] = spaceWalkers([seated, b]);
  expect(atSeat).toBe(seated);
  expect(passing.point).not.toEqual(atSeat.point);
  expect(spaceWalkers([a])[0]).toBe(a);
});
