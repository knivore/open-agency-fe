import { it, expect } from 'vitest';
import { initialViews, parseViews } from './preferences';
import { skyAt } from './environment';

it('keeps existing preferences and rejects invalid weather settings', () => {
  expect(parseViews(initialViews)).toEqual(initialViews);
  for (const weather of ['clear', 'rain', 'snow', 'clouds', 'changing']) {
    const prefs = { ...initialViews, lighting: 'dusk', weather };
    expect(parseViews(prefs)).toEqual(prefs);
  }
  for (const weather of [null, 'lightning', {}, 5])
    expect(parseViews({ ...initialViews, weather })).toBeUndefined();
});
it('passes gradually through sunrise and sunset and keeps manual lighting independent of the clock', () => {
  const at = (hour: number, minute = 0) => new Date(2026, 1, 1, hour, minute).getTime();
  const local = { ...initialViews, lighting: 'local' as const };
  expect(skyAt(local, at(3)).darkness).toBe(1);
  expect(skyAt(local, at(12)).darkness).toBe(0);
  expect(skyAt(local, at(6)).period).toBe('dawn');
  expect(skyAt(local, at(18)).period).toBe('dusk');
  expect(skyAt(local, at(18, 15)).darkness).toBeGreaterThan(skyAt(local, at(18)).darkness);
  expect(skyAt(initialViews, at(2))).toEqual(skyAt(initialViews, at(14)));
  expect(skyAt({ ...initialViews, weather: 'rain' }, at(16)).weather).toBe('rain');
  const cycle = Array.from(
    { length: 24 },
    (_, i) => skyAt({ ...local, weather: 'changing' }, at(i)).weather
  );
  expect(new Set(cycle).size).toBeGreaterThan(1);
});
it('stores the selected garden routine while rejecting unknown schedules', () => {
  expect(parseViews({ ...initialViews, routine: 'social' })?.routine).toBe('social');
  expect(parseViews({ ...initialViews, routine: 'any' })).toBeUndefined();
});
