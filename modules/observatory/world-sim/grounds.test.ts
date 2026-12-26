import { expect, it } from 'vitest';
import { moveLot, groundIssue, trail, entrance, stopAt, key, basicGrounds } from './grounds';

it('uses an alternate route around blocked paths and keeps different contacts for shared meals', () => {
  const g = basicGrounds(['a', 'b']);
  const [a, b] = g.lots.map(entrance);
  g.items = g.items.filter((p) => p.x !== 10 || p.y !== 7);
  g.items.push({ kind: 'tree', x: 10, y: 7 });
  const path = trail(g, a, b);
  expect(path[0]).toEqual(a);
  expect(path.at(-1)).toEqual(b);
  expect(path.map(key)).not.toContain('10,7');
  const item = g.items.find((i) => i.kind === 'picnic')!;
  const first = stopAt(g, a, item)!,
    second = stopAt(g, b, item, [first])!;
  expect(second.path.at(-1)).not.toEqual(first.path.at(-1));
});
it('keeps a continuous walkable path across several rows of buildings', () => {
  const g = basicGrounds(['a', 'b', 'c', 'd', 'e']);
  expect(groundIssue(g)).toBe('');
  expect(trail(g, entrance(g.lots[1]), entrance(g.lots[4]))).not.toHaveLength(0);
  const p = entrance(g.lots[4]);
  g.items = g.items.filter((i) => key(i) !== key(p));
  g.items.push({ ...p, kind: 'tree' });
  expect(groundIssue(g)).toContain('entrance');
});
it('provides reservable dining, exercise and game facilities without sharing a standing tile', () => {
  const g = basicGrounds(['a', 'b']);
  for (const kind of ['cafeteria', 'gym', 'games']) {
    const item = g.items.find((i) => i.kind === kind);
    expect(item).toBeDefined();
    const s = stopAt(g, entrance(g.lots[0]), item!)!;
    expect(s).toBeDefined();
    const t = stopAt(g, entrance(g.lots[1]), item!, [s])!;
    expect(t.path.at(-1)).not.toEqual(s.path.at(-1));
  }
});
it('places dining companions on opposite sides, clear of the cafe roof and gate', () => {
  const g = basicGrounds(['a', 'b']);
  const item = g.items.find((i) => i.kind === 'cafeteria')!;
  const first = stopAt(g, entrance(g.lots[0]), item)!;
  const second = stopAt(g, entrance(g.lots[1]), item, [first])!;
  expect([first, second].map((s) => key(s.path.at(-1)!)).sort()).toEqual(['2,11', '4,11']);
  expect(second.path.map(key)).not.toContain(key(first.path.at(-1)!));
});
it('rejects a facility whose only usable contact would block an entrance', () => {
  const g = basicGrounds(['a']);
  g.items = [
    { kind: 'bench', x: 6, y: 7 },
    { kind: 'tree', x: 5, y: 7 },
    { kind: 'tree', x: 7, y: 7 },
    { kind: 'tree', x: 6, y: 8 },
  ];
  expect(groundIssue(g)).toContain('amenity');
});
it('repaves the footprint of a moved building without deleting furniture or changing the original', () => {
  const old = basicGrounds(['main']);
  const next = moveLot(old, 0, { x: 15, y: 8 });
  expect(groundIssue(next)).toBe('');
  expect(old.lots[0].x).toBe(6);
  expect(next.items.filter((i) => i.kind !== 'path')).toEqual(
    old.items.filter((i) => i.kind !== 'path')
  );
  expect(groundIssue(moveLot(old, 0, { x: 6, y: 6 }))).not.toBe('');
});
