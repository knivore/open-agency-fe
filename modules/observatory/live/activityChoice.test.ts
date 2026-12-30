import { expect, it } from 'vitest';
import * as routines from '../world-sim/activityChoice';
import { createOfficeHabits } from '../live/officeHabits';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';

const morning = new Date(2026, 0, 5, 9, 0).getTime();
const noon = new Date(2026, 0, 5, 12, 15).getTime();
const habitual = { interests: ['coffee', 'tea'] };
const coffee = { action: 'coffee', resource: 'brewer', distance: 4 };
const tea = { action: 'tea', resource: 'kettle', distance: 3 };
const table = { action: 'table', resource: 'table', distance: 8 };
const choose = (
  choices: (typeof coffee)[],
  habit: routines.Preferences = habitual,
  period: routines.Period = 'morning'
) => routines.chooseActivity(choices, habit, period, 0);
it('prefers a reachable favorite, uses the shorter actual walk and avoids repeating a recent visit', () => {
  const far = { ...coffee, resource: 'far', distance: 22 };
  const blocked = { ...coffee, resource: 'closed', distance: Infinity };
  expect(choose([tea, blocked, far, coffee])).toEqual(coffee);
  expect(choose([tea, blocked, far])).toEqual(far);
  expect(choose([tea, blocked])).toEqual(tea);
  expect(choose([blocked])).toBeUndefined();
  expect(choose([coffee, tea], { ...habitual, recent: [coffee] })).toEqual(tea);
  expect(choose([coffee], { ...habitual, recent: [coffee] })).toEqual(coffee);
  expect(choose([coffee, tea, table], habitual, 'lunch')).toEqual(table);
  expect(choose([coffee, tea], habitual, 'lunch')).toBeDefined();
});
it('staggered lunch windows and other day periods are deterministic', () => {
  const windows = Array.from({ length: 12 }, (_, i) =>
    Array.from({ length: 150 }, (_, m) => routines.periodAt(11 * 60 + m, i)).indexOf('lunch')
  );
  expect(new Set(windows).size).toBeGreaterThan(2);
  expect(Math.min(...windows)).toBeGreaterThan(0);
  expect(routines.periodAt(9 * 60, 0)).toBe('morning');
  expect(routines.periodAt(15 * 60, 0)).toBe('afternoon');
  expect(routines.periodAt(19 * 60, 0)).toBe('evening');
});
it('remembers only actual arrivals and freezes the clock and recent activity within a round', () => {
  const record = createOfficeHabits();
  const ids = new Map([['sprite', 'x']]);
  const people = [{ id: 'x', name: 'X', metadata: { favorite: 'coffee' } }];
  const p = { x: 1, y: 2 };
  const state: State = {
    agentId: 'sprite',
    speechKey: 'break:x:0',
    targetPoint: p,
    visit: {
      purpose: 'break',
      reducedMotion: false,
      interaction: {
        point: p,
        offsetPx: { x: 0, y: 0 },
        objectId: 'pantry',
        propId: 'brewer',
        direction: 'up',
        action: 'idle',
        furniture: {
          id: 'coffee',
          group: 'pantry',
          label: 'Coffee',
          message: 'Private',
          contact: 'prop',
          animation: 'idle',
        },
      },
    },
  };
  function at(turn: number, now: number, settled = () => p) {
    return record('office', turn, people, ids, [state], settled, now).get('x')!;
  }
  expect(at(0, morning, () => ({ x: 0, y: 0 })).recent).toEqual([]);
  expect(at(1, morning).recent).toEqual([]);
  expect(at(1, noon).period).toBe('morning');
  const learned = at(2, noon);
  expect(learned.recent).toEqual([{ action: 'coffee', resource: 'brewer' }]);
  expect(JSON.stringify(learned)).not.toContain('Private');
  expect(learned.period).toBe('lunch');
  state.visit!.interaction!.furniture!.id = 'table';
  at(2, noon);
  expect(at(3, noon + 60000).period).not.toBe('lunch');
  expect(at(3, noon + 60000).recent?.length).toBeLessThanOrEqual(3);
  expect(record('upstairs', 3, people, ids, [], undefined, noon + 60000).get('x')?.period).toBe(
    'afternoon'
  );
  expect(at(4, noon + 86400000).period).toBe('lunch');
});
it('checks detours, pruning distant routes only after a reachable option wins', () => {
  const tried: string[] = [];
  const choices = [
    { ...coffee, resource: 'far', distance: 15 },
    { ...coffee, resource: 'wall', distance: 1 },
    coffee,
  ];
  const winner = routines.chooseActivity(choices, habitual, 'morning', 0, (item) => {
    tried.push(item.resource);
    return item.resource === 'wall' ? 25 : item.distance;
  });
  expect(winner).toEqual(coffee);
  expect(tried).toEqual(['wall', 'brewer']);
});
