import { it, expect } from 'vitest';
import { dailyChoice, createSchedule } from './routines';
it('chooses lunch at midday and covered facilities in bad weather', () => {
  expect(dailyChoice('Ada', 12, 'clear', 'balanced', 0)[0]).toBe('cafeteria');
  expect(dailyChoice('Ada', 9, 'rain', 'active', 0)).toEqual(['shelter', 'cafeteria']);
  expect(dailyChoice('Ada', 15, 'clear', 'active', 0)[0]).toBe('gym');
  expect(dailyChoice('Ada', 23, 'clear', 'balanced', 0)).toEqual([]);
  expect(dailyChoice('Ada', 13, 'clear', 'off', 0)).toEqual([]);
});
it('requires a quiet interval, excludes active people and resets after disconnection', () => {
  const tick = createSchedule();
  expect(tick(0, ['A', 'B', 'C'], true)).toEqual([]);
  expect(tick(19000, ['B', 'C'], true)).toEqual([]);
  expect(tick(31000, ['A', 'B', 'C'], true)).toEqual(['B', 'C']);
  expect(tick(40000, ['A', 'B', 'C'], true)).toEqual([]);
  tick(50000, [], false);
  expect(tick(200000, ['A'], true)).toEqual([]);
  expect(tick(231000, ['A'], true)).toEqual(['A']);
});
it('does not spend a shared break when only one person has finished an indoor visit', () => {
  const tick = createSchedule();
  const roster = ['P', 'Q', 'R', 'S', 'T'];
  tick(0, roster, true);
  expect(tick(31000, roster, true, (id) => id === 'T', 2)).toEqual([]);
  expect(tick(32000, roster, true, (id) => id === 'S' || id === 'T', 2)).toEqual(['S', 'T']);
});
