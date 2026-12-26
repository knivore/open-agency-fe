import { it, expect } from 'vitest';
import { createUsage } from './usage';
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
