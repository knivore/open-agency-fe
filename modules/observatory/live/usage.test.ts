import { it, expect } from 'vitest';
import { createUsage, settledHandoffs, settledFurniture } from './usage';
import type { ObservatoryMap } from '../engine/world/layoutTypes';

const floor: Pick<ObservatoryMap, 'id' | 'size' | 'rooms'> = {
  id: 'one',
  size: { width: 6, height: 4 },
  rooms: [
    {
      id: 'office',
      name: 'Office',
      kind: 'workspace',
      bounds: { x: 0, y: 0, width: 4, height: 4 },
      recess: { side: 'east', width: 2, depth: 2 },
    },
    { id: 'hall', name: 'Hall', kind: 'commons', bounds: { x: 4, y: 0, width: 2, height: 4 } },
  ],
};
const at = (x: number, y = 1) => new Map([['private-agent-id', { x, y }]]);
it('measures person-time and counts only observed tile changes, with no retained identities', () => {
  const history = createUsage();
  const dots = at(1.5);
  dots.set('another', { x: 1.4, y: 1.6 });
  history.sample(floor, dots, 100);
  history.sample(floor, dots, 600);
  const usage = history.sample(floor, at(2.2), 1100);
  expect(usage.elapsed).toBe(1000);
  expect(usage.rooms.get('office')).toBe(1500);
  expect([...usage.tiles]).toEqual([[8, 1]]);
  expect(JSON.stringify([...usage.rooms, ...usage.tiles])).not.toMatch(/private-agent-id|another/);
});
it('ignores recesses, out-of-bounds positions, dropped frames and jumps between floors', () => {
  const history = createUsage();
  const other = { ...floor, id: 'two' };
  history.sample(floor, at(1), 0);
  history.sample(floor, at(3, 3), 500);
  history.sample(floor, at(-1), 1000);
  history.sample(floor, at(1), 16000);
  history.sample(other, at(4), 16500);
  const second = history.sample(other, at(4), 17000);
  expect(second.rooms.get('hall')).toBe(500);
  expect(second.tiles.size).toBe(0);
  const first = history.sample(floor, at(1), 17500);
  expect(first.rooms.size).toBe(0);
  expect(first.tiles.size).toBe(0);
  history.pause();
  expect(history.sample(floor, at(2), 18000).tiles.size).toBe(0);
});
it('does not draw an invented route when a marker disappears or teleports', () => {
  const history = createUsage();
  history.sample(floor, at(0), 0);
  history.sample(floor, new Map(), 500);
  history.sample(floor, at(1), 1000);
  expect(history.sample(floor, at(5), 1500).tiles.size).toBe(0);
});

it('counts sustained shared tiles once and retains only per-room peaks and aggregates', () => {
  const store = createUsage();
  const group = at(1);
  group.set('second', { x: 1.3, y: 1 });
  group.set('third', { x: 1.7, y: 1 });
  store.sample(floor, group, 0);
  store.sample(floor, group, 300);
  const data = store.snapshot(floor.id);
  expect([...data.peak]).toEqual([['office', 3]]);
  expect([...data.crowding]).toEqual([[7, 300]]);
  expect(data.handoffs.size).toBe(0);
  store.pause();
  store.sample(floor, group, 600);
  store.sample(floor, group, 3000);
  store.sample(floor, at(1), 3300);
  expect([...store.snapshot(floor.id).crowding]).toEqual([[7, 300]]);
  store.sample(floor, group, 3600);
  store.sample(floor, group, 3900);
  expect(data.crowding.get(7)).toBe(300);
});
it('counts a work handoff only across consecutive frames in the same room with both agents at their targets', () => {
  const store = createUsage();
  const dots = at(1);
  dots.set('second', { x: 2, y: 1 });
  const states = Array.from(dots, ([agentId, targetPoint]) => ({
    agentId,
    targetPoint,
    visit: { purpose: 'handoff' as const, reducedMotion: false },
    speechGroupKey: 'private-run',
  }));
  expect(settledHandoffs(states, () => undefined).size).toBe(0);
  expect(settledHandoffs(states, () => ({ x: 0, y: 0 })).size).toBe(0);
  expect(
    settledHandoffs(
      states.map((s) => ({ ...s, visit: { purpose: 'break', reducedMotion: false } })),
      (id) => dots.get(id)
    ).size
  ).toBe(0);
  const ready = settledHandoffs(states, (id) => dots.get(id));
  store.sample(floor, dots, 0, ready);
  store.sample(floor, dots, 300, ready);
  store.sample(floor, dots, 600);
  store.sample(floor, dots, 900, ready);
  const split = new Map(dots);
  split.set('second', { x: 4, y: 1 });
  store.sample(floor, split, 1200, ready);
  store.sample(floor, split, 1500, ready);
  const data = store.snapshot(floor.id);
  expect([...data.handoffs]).toEqual([['office', 300]]);
  expect(JSON.stringify([...data.handoffs, ...data.peak, ...data.crowding])).not.toMatch(
    /private|second/
  );
});
it('counts only sustained furniture arrivals, separates returns and drops private data', () => {
  const store = createUsage(),
    agentId = 'private-agent-id',
    point = { x: 1, y: 1 };
  const state = {
    agentId,
    targetPoint: point,
    speechKey: 'private-visit',
    visit: {
      purpose: 'break' as const,
      reducedMotion: false,
      interaction: {
        objectId: 'table',
        propId: 'cup',
        point,
        direction: 'up' as const,
        action: 'idle' as const,
        offsetPx: { x: 0, y: 0 },
      },
    },
  };
  expect(settledFurniture([state], () => ({ x: 1, y: 0 })).size).toBe(0);
  expect(
    settledFurniture([{ ...state, visit: { ...state.visit, reducedMotion: true } }], () => point)
      .size
  ).toBe(0);
  const arrived = settledFurniture([state], () => point);
  const sample = (tick: number, on = true) =>
    store.sample(floor, at(1), tick, undefined, on ? arrived : undefined);
  sample(0);
  sample(300, false);
  sample(600);
  expect(store.snapshot('one').furniture.size).toBe(0);
  sample(900);
  const first = store.snapshot('one');
  sample(1200);
  sample(1500, false);
  sample(1800);
  sample(2100);
  sample(5000);
  store.pause();
  sample(5300);
  expect(first.furniture.get('cup')).toMatchObject({ visits: 1, occupied: 300 });
  const data = store.snapshot('one').furniture;
  expect(data.get('cup')).toMatchObject({ visits: 2, occupied: 900 });
  expect(JSON.stringify([...data])).not.toMatch(/private|table/);
});
