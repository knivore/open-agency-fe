import { it, expect } from 'vitest';
import { initialViews, parseViews } from './preferences';
import { skyAt, conditions, weatherURL } from './environment';

it('keeps existing preferences and rejects invalid weather settings', () => {
  expect(parseViews(initialViews)).toEqual(initialViews);
  for (const weather of ['clear', 'rain', 'snow', 'clouds', 'changing']) {
    const prefs = { ...initialViews, lighting: 'dusk', weather };
    expect(parseViews(prefs)).toEqual(prefs);
  }
  for (const weather of [null, 'lightning', {}, 5])
    expect(parseViews({ ...initialViews, weather })).toBeUndefined();
});
it('follows the browser clock outside, with a local fallback and optional sunrise times', () => {
  const at = (hour: number, minute = 0) =>
    new Date(2026, 1, 1, hour, minute).getTime();
  expect(skyAt(at(3)).darkness).toBe(1);
  expect(skyAt(at(12)).darkness).toBe(0);
  expect(skyAt(at(6)).period).toBe('dawn');
  expect(skyAt(at(18)).period).toBe('dusk');
  expect(skyAt(at(18, 15)).darkness).toBeGreaterThan(skyAt(at(18)).darkness);
  const summer = { weather: 'rain' as const, sunrise: at(5), sunset: at(21) };
  expect(skyAt(at(18), summer)).toMatchObject({
    period: 'day',
    weather: 'rain',
  });
  expect(skyAt(at(21), summer)).toMatchObject({ period: 'dusk', lights: true });
  expect(skyAt(at(5, 10), summer).lights).toBe(false);
});
it('maps current weather and rounds locations before building a request', () => {
  const url = weatherURL({ latitude: 12.34567, longitude: -20.75643 });
  expect(url.searchParams.get('latitude')).toBe('12.3');
  expect(url.searchParams.get('longitude')).toBe('-20.8');
  for (const [code, weather] of [
    [0, 'clear'],
    [3, 'clouds'],
    [45, 'clouds'],
    [61, 'rain'],
    [97, 'rain'],
    [71, 'snow'],
    [86, 'snow'],
  ]) {
    expect(conditions({ current: { weather_code: code } })?.weather).toBe(
      weather
    );
  }
  expect(conditions({ current: { weather_code: null } })).toBeUndefined();
  expect(conditions({ current: { weather_code: 999 } })).toBeUndefined();
  expect(
    conditions({
      current: { weather_code: 2 },
      daily: { sunrise: [100], sunset: [800] },
    })
  ).toMatchObject({ sunrise: 100000, sunset: 800000 });
});
it('stores the selected garden routine while rejecting unknown schedules', () => {
  expect(parseViews({ ...initialViews, routine: 'social' })?.routine).toBe(
    'social'
  );
  expect(parseViews({ ...initialViews, routine: 'any' })).toBeUndefined();
});
