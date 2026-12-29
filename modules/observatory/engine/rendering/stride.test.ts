import { it, expect } from 'vitest';
import { strideMs, seatApproach } from './stride';
it('slows a long last stride to the seat and shortens a small shuffle', () => {
  const foot = { x: 40, y: 0 };
  expect(strideMs(foot, { x: 80, y: 0 }, 40)).toBe(385);
  expect(strideMs(foot, { x: 60, y: 0 }, 40)).toBeLessThan(300);
  expect(strideMs(foot, { x: 90, y: 0 }, 40)).toBeGreaterThan(385);
  expect(strideMs(foot, foot, 40)).toBeGreaterThan(0);
});
it('eases from the aisle onto the actual cushion and snaps directly with reduced motion', () => {
  const pose = { spriteX: 12, spriteY: -8, travelY: 0 };
  expect(seatApproach(pose, true, true)).toEqual({ shiftX: -12, shiftY: 8 });
  expect(seatApproach(pose, true, false)).toEqual({ shiftX: 0, shiftY: 0 });
  expect(seatApproach({ ...pose, travelY: 9 }, false, false)).toEqual({ shiftX: 0, shiftY: 9 });
});
