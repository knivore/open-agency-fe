import { it, expect } from 'vitest';
import { checkStride, checkPose, checkGesture, checkLanding } from './journeyChecks';
const a = { x: 24, y: 24 },
  b = { x: 72, y: 24 },
  c = { x: 120, y: 24 };
it('rejects overlapping walkers and agents swapping sides between samples', () => {
  expect(() => checkStride([a, b], [a, a], 48)).toThrow(/overlap/);
  expect(() => checkStride([a, b], [b, a], 48)).toThrow(/overlap/);
  expect(() => checkStride([a, b], [b, c], 48)).not.toThrow();
});
it('detects a jump across a blocked tile', () => {
  expect(() => checkStride([a], [c], 48)).toThrow(/jump/);
});
it('rejects a chair travelling away from the desk and missing seated crop', () => {
  expect(() => checkPose('up', 9, 48, true)).toThrow(/chair/);
  expect(() => checkPose('down', 9, 48, false)).toThrow(/crop/);
  expect(() => checkPose('up', -12, 48, true)).not.toThrow();
  expect(() => checkPose('left', 0, 48, false)).not.toThrow();
});
it('requires the requested gesture to play and change frames on animated artwork', () => {
  expect(() => checkGesture('idle', 'phone', new Set(['0', '1']), 2)).toThrow(/gesture/);
  expect(() => checkGesture('reading', 'reading', new Set(['4']), 4)).toThrow(/frozen/);
  expect(() => checkGesture('sit', 'sit', new Set(['4']), 1)).not.toThrow();
});
it('fails a stair with a single shared entry and exit', () => {
  expect(() => checkLanding(a, a)).toThrow(/lane/);
});
