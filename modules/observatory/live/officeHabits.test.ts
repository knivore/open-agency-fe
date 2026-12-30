import { expect, it } from 'vitest';
import { createOfficeHabits, interestsFor } from './officeHabits';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';

const people = [
  {
    id: 'a',
    name: 'A',
    role: 'Engineer',
    metadata: { personality: 'quiet bookworm' },
  },
  { id: 'b', name: 'B', role: 'Engineer' },
];
const ids = new Map([
  ['local-a', 'a'],
  ['local-b', 'b'],
]);
const tile = { x: 3, y: 4 };
const arrived = () => tile;

function visit(id: string, key: string, seatId: string): State {
  return {
    agentId: 'local-' + id,
    targetPoint: tile,
    speechKey: key + id,
    speechGroupKey: key,
    visit: {
      purpose: 'break',
      reducedMotion: false,
      interaction: {
        objectId: 'table',
        seatId,
        point: tile,
        offsetPx: { x: 0, y: 0 },
        action: 'idle',
        direction: 'up',
      },
    },
  };
}

it('uses explicit interests ahead of role, never prompts, and has a stable fallback', () => {
  expect(interestsFor(people[0])).toContain('read');
  expect(interestsFor(people[1])).toContain('server');
  expect(
    interestsFor({ ...people[1], metadata: { favorite: 'relax' } })[0]
  ).toBe('relax');
  const guest = { id: 'x', name: 'X' };
  expect(
    interestsFor({
      ...guest,
      config: {
        metadata: { interests: ['espresso'] },
        toolIds: [],
        handoffAgentIds: [],
      },
    })
  ).toContain('coffee');
  expect(
    interestsFor({
      ...guest,
      config: { instructions: 'coffee', toolIds: [], handoffAgentIds: [] },
    })
  ).toEqual(interestsFor(guest));
});

it('learns from arrivals, holds choices for a whole round and counts each meeting once', () => {
  const observe = createOfficeHabits();
  const pair = [
    visit('a', 'shared:1', 'north'),
    visit('b', 'shared:1', 'south'),
  ];
  const snapshot = observe('floor', 0, people, ids, pair, () => undefined);
  expect(
    observe('floor', 1, people, ids, pair, (id) =>
      id === 'local-a' ? tile : undefined
    ).get('a')?.seat
  ).toBeUndefined();
  for (let i = 0; i < 12; i++) observe('floor', 1, people, ids, pair, arrived);
  expect(snapshot.get('b')?.partner).toBeUndefined();
  expect(
    observe('floor', 1, people, ids, [], arrived).get('a')?.partner
  ).toBeUndefined();
  const learned = observe('floor', 2, people, ids, [], arrived);
  expect(learned.get('a')).toMatchObject({ seat: 'north', partner: 'b' });
  expect(learned.get('b')).toMatchObject({ seat: 'south', partner: 'a' });
  expect(
    observe('other', 2, people, ids, [], arrived).get('a')?.seat
  ).toBeUndefined();
  for (const turn of [3, 4])
    observe(
      'floor',
      turn,
      people,
      ids,
      [visit('a', 'shared:' + turn, 'west')],
      arrived
    );
  expect(observe('floor', 5, people, ids, [], arrived).get('a')?.seat).toBe(
    'west'
  );
});

it('observes a settled work handoff without treating a meeting room as a favorite seat', () => {
  const observe = createOfficeHabits();
  const pair = [visit('a', 'run:1', 'left'), visit('b', 'run:1', 'right')];
  for (const s of pair) s.visit!.purpose = 'handoff';
  observe('floor', 0, people, ids, pair, arrived);
  const next = observe('floor', 1, people, ids, [], arrived);
  expect(next.get('b')?.partner).toBe('a');
  expect(next.get('a')?.seat).toBeUndefined();
});
