import { expect, it } from 'vitest';
import { generate } from './generate';
import { key, groundIssue, entrance, trail, stopAt, isFacility } from './grounds';
const teams = Array.from({ length: 7 }, (_, i) => ({ id: 'floor' + i, desks: i === 6 ? 80 : 4 }));
it('locates the busiest building near the central commons without reordering floors', () => {
  const g = generate(teams, 'court');
  expect(g.lots.map((l) => l.id)).toEqual(teams.map((b) => b.id));
  expect(g.lots[6].y).toBeLessThan(g.lots[0].y + 20);
  expect(Math.abs(g.lots[6].y - 20)).toBeLessThan(8);
  expect(generate(teams, 'grove').lots).not.toEqual(g.lots);
});
it('paves an uninterrupted walk between every pair of adjacent gates', () => {
  for (const count of [1, 2, 3, 4, 7, 12, 25]) {
    for (const pattern of ['grove', 'court'] as const) {
      const g = generate(
        Array.from({ length: count }, (_, i) => ({ id: 'b' + i, desks: i % 4 })),
        pattern
      );
      expect(groundIssue(g)).toBe('');
      const paths = new Set(g.items.filter((i) => i.kind === 'path').map(key));
      for (const [i, l] of g.lots.entries()) {
        const path = trail(g, entrance(l), entrance(g.lots[i + 1] ?? g.lots[0]));
        expect(path.length).toBeGreaterThan(0);
        expect(path.every((p) => paths.has(key(p)))).toBe(true);
      }
    }
  }
});
it('handles the full range offered by the builder', () => {
  const input = Array.from({ length: 128 }, (_, id) => ({ id: String(id), desks: 10 }));
  expect(groundIssue(generate(input, 'grove'))).toBe('');
  expect(() => generate([], 'court')).toThrow(/building/);
  expect(() => generate([{ id: 'a', desks: -1 }], 'court')).toThrow(/desk/);
});

it('provides separate standing places for two visitors at each generated facility', () => {
  for (const pattern of ['grove', 'court'] as const) {
    const g = generate(teams.slice(0, 3), pattern);
    for (const item of g.items.filter((i) => isFacility(i.kind))) {
      const first = stopAt(g, entrance(g.lots[0]), item)!;
      expect(first, item.kind).toBeDefined();
      const second = stopAt(g, entrance(g.lots[1]), item, [first]);
      expect(second, pattern + ' ' + item.kind + ' ' + key(item)).toBeDefined();
      expect(second!.path.at(-1)).not.toEqual(first.path.at(-1));
    }
  }
});
