import { expect, it } from 'vitest';
import { readSwitches, flipped } from './objects';
import { basicGrounds } from './grounds';
it('restores object switches only for the same kind and tile and ignores corrupt saves', () => {
  const g = basicGrounds(['main']);
  const item = g.items.find((i) => i.kind === 'games')!;
  const saved = flipped([], item);
  expect(saved).toHaveLength(1);
  expect(flipped(saved, item)).toEqual([]);
  expect(readSwitches(g, JSON.stringify([...saved, ...saved, 123, 'unknown']))).toEqual(saved);
  expect(readSwitches(g, '{')).toEqual([]);
  item.kind = 'tree';
  expect(readSwitches(g, JSON.stringify(saved))).toEqual([]);
  expect(flipped([], item)).toEqual([]);
});
