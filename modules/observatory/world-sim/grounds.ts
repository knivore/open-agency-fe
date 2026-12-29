export type Point = { x: number; y: number };
export const kinds = [
  'path',
  'bench',
  'picnic',
  'tree',
  'lamp',
  'fountain',
  'flowers',
  'shelter',
  'cafeteria',
  'gym',
  'games',
] as const;
export type Kind = (typeof kinds)[number];
export type Item = Point & { kind: Kind };
export type Lot = Point & { id: string; door: number };
export type Grounds = { lots: Lot[]; items: Item[] };
export const key = (p: Point) => p.x + ',' + p.y;
export const size = (n: number) => ({ width: 24, height: Math.max(14, Math.ceil(n / 2) * 10 + 4) });
export const entrance = (lot: Lot) => ({ x: lot.x + lot.door, y: lot.y + 1 });
export function footprint(lot: Lot) {
  return Array.from({ length: 35 }, (_, i) => ({
    x: lot.x - 3 + (i % 7),
    y: lot.y - Math.floor(i / 7),
  }));
}
export const around = ({ x, y }: Point) => [
  { x, y: y + 1 },
  { x: x + 1, y },
  { x: x - 1, y },
  { x, y: y - 1 },
];
const inside = (p: Point, bounds: ReturnType<typeof size>) =>
  Number.isInteger(p.x) &&
  Number.isInteger(p.y) &&
  p.x >= 0 &&
  p.y >= 0 &&
  p.x < bounds.width &&
  p.y < bounds.height;
const blocks = (g: Grounds) =>
  new Set([...g.lots.flatMap(footprint), ...g.items.filter((i) => i.kind !== 'path')].map(key));
// Grass remains passable. A paved detour costs less than a shortcut across a lawn.
export function trail(g: Grounds, a: Point, b: Point, avoid: Point[] = []): Point[] {
  const bounds = size(g.lots.length),
    wall = blocks(g),
    paving = new Set(g.items.filter((i) => i.kind === 'path').map(key));
  for (const p of avoid) wall.add(key(p));
  const valid = (p: Point) => inside(p, bounds) && !wall.has(key(p));
  if (!valid(a) || !valid(b)) return [];
  const queue = [{ point: a, cost: 0 }],
    costs = new Map([[key(a), 0]]),
    previous = new Map<string, Point>();
  while (queue.length) {
    queue.sort((a, b) => b.cost - a.cost);
    const { point, cost } = queue.pop()!;
    if (cost !== costs.get(key(point))) continue;
    if (key(point) === key(b)) {
      const path = [point];
      for (let p = previous.get(key(point)); p; p = previous.get(key(p))) path.push(p);
      return path.reverse();
    }
    for (const next of around(point)) {
      const id = key(next),
        price = cost + (paving.has(id) ? 1 : 3);
      if (!valid(next) || price >= (costs.get(id) ?? Infinity)) continue;
      costs.set(id, price);
      previous.set(id, point);
      queue.push({ point: next, cost: price });
    }
  }
  return [];
}
// A building can replace paving in a preview. Keep all other objects so
// validation can flag conflicts instead of silently losing placed furniture.
export function moveLot(g: Grounds, index: number, point: Point): Grounds {
  const lots = g.lots.map((l, i) => (i === index ? { ...l, x: point.x, y: point.y } : l));
  if (!lots[index]) return g;
  const under = new Set(footprint(lots[index]).map(key));
  return { lots, items: g.items.filter((i) => i.kind !== 'path' || !under.has(key(i))) };
}
export function groundIssue(value: unknown): string {
  const g = value as Grounds;
  if (
    !g ||
    !Array.isArray(g.lots) ||
    !Array.isArray(g.items) ||
    g.lots.length < 1 ||
    g.lots.length > 128 ||
    g.items.length > size(g.lots.length).height * size(g.lots.length).width
  )
    return 'Invalid campus size.';
  const extent = size(g.lots.length),
    ids = new Set<string>(),
    occupied = new Set<string>();
  const take = (p: Point) => inside(p, extent) && !occupied.has(key(p)) && occupied.add(key(p));
  for (const lot of g.lots) {
    if (
      !lot ||
      typeof lot.id !== 'string' ||
      !lot.id.trim() ||
      ids.has(lot.id) ||
      !inside(lot, extent) ||
      ![-2, 0, 2].includes(lot.door) ||
      !footprint(lot).every(take)
    )
      return 'Place buildings on clear ground inside the boundary.';
    ids.add(lot.id);
  }
  for (const item of g.items)
    if (!item || !kinds.includes(item.kind) || !take(item))
      return 'Keep objects on separate clear tiles.';
  const wall = blocks(g),
    start = entrance(g.lots[0]),
    seen = new Set<string>(),
    queue = [start];
  for (const p of queue) {
    if (!inside(p, extent) || wall.has(key(p)) || seen.has(key(p))) continue;
    seen.add(key(p));
    queue.push(...around(p));
  }
  if (!g.lots.every((l) => seen.has(key(entrance(l)))))
    return 'Keep each entrance connected to the other buildings.';
  const entrances = new Set(g.lots.map((l) => key(entrance(l))));
  for (const item of g.items)
    if (
      !['tree', 'flowers', 'path'].includes(item.kind) &&
      !around(item).some((p) => seen.has(key(p)) && !entrances.has(key(p)))
    )
      return 'Leave a reachable tile beside each amenity.';
  return '';
}
export function basicGrounds(ids: string[]): Grounds {
  const lots = ids.map((id, i) => ({
    id,
    x: 6 + (i % 2) * 11,
    y: 5 + Math.floor(i / 2) * 10,
    door: 0,
  }));
  const items: Item[] = [];
  for (const lot of lots) {
    const { x, y } = lot;
    for (const sign of [-1, 1]) {
      items.push(
        { kind: 'tree', x: x + 5 * sign, y: y - 2 },
        { kind: 'tree', x: x + 4 * sign, y },
        { kind: 'lamp', x: x + sign, y: y + 1 }
      );
    }
    items.push(
      { kind: 'bench', x: x - 3, y: y + 1 },
      { kind: 'picnic', x: x + 3, y: y + 1 },
      { kind: 'flowers', x: x - 2, y: y + 3 },
      { kind: 'path', x, y: y + 1 }
    );
  }
  for (let row = 0; row < Math.ceil(lots.length / 2); row++) {
    const y = row * 10 + 7;
    for (let x = 1; x <= 22; x++) items.push({ kind: 'path', x, y });
    if (row)
      for (let j = 1; j < 10; j++)
        if (!items.some((p) => p.x === 12 && p.y === y - j))
          items.push({ kind: 'path', x: 12, y: y - j });
  }
  addFacilities({ lots, items });
  const bottom = size(lots.length).height - 3;
  items.push(
    { kind: 'shelter', x: 5, y: bottom },
    { kind: 'fountain', x: 12, y: bottom },
    { kind: 'picnic', x: 18, y: bottom }
  );
  // The last unpaired building has room for a small garden. Keep its paths
  // clear for a future second building and leave the main facility IDs stable.
  if (lots.length % 2) {
    const row = bottom - 11;
    const add = (kind: Kind, x: number, y: number) => items.push({ kind, x, y: row + y });
    for (const [x, y] of [
      [13, 2],
      [16, 1],
      [21, 2],
      [22, 4],
      [18, 1],
    ])
      add('tree', x, y);
    for (const [x, y] of [
      [14, 3],
      [19, 2],
      [20, 5],
      [22, 5],
    ])
      add('flowers', x, y);
    add('shelter', 17, 3);
    add('bench', 20, 3);
    add('lamp', 19, 5);
    add('picnic', 21, 6);
    for (let y = 3; y <= 6; y++) add('path', 16, y);
    for (let x = 17; x <= 19; x++) add('path', x, 4);
    add('path', 18, 3);
  }
  // Make the shared facilities a connected terrace instead of a line of isolated props.
  for (let x = 2; x <= 21; x++) items.push({ kind: 'path', x, y: bottom - 1 });
  for (const x of [6, 16])
    for (const y of [bottom - 3, bottom - 2]) items.push({ kind: 'path', x, y });
  for (const x of [1, 7, 15, 22]) items.push({ kind: 'tree', x, y: bottom + 1 });
  for (const x of [2, 5, 8, 14, 17, 21]) items.push({ kind: 'flowers', x, y: bottom + 1 });
  return { lots, items };
}
export function resolveGrounds(ids: string[], saved?: Grounds) {
  if (!saved) return basicGrounds(ids);
  if (ids.length === saved.lots.length && ids.every((id, i) => saved.lots[i].id === id))
    return saved;
  // Keep custom paths and landscaping through a campus split or reserve-floor restoration.
  const defaults = basicGrounds(ids);
  const lots = ids.map((id, i) => saved.lots.find((l) => l.id === id) ?? defaults.lots[i]);
  const used = new Set(lots.flatMap(footprint).map(key));
  const adapted = {
    lots,
    items: saved.items.filter((it) => inside(it, size(ids.length)) && !used.has(key(it))),
  };
  return groundIssue(adapted) ? defaults : adapted;
}
export const activities = {
  bench: 'Garden rest',
  picnic: 'Picnic',
  shelter: 'Covered break',
  fountain: 'Fountain walk',
  cafeteria: 'Lunch',
  gym: 'Workout',
  games: 'Table tennis',
} as const;
export type Facility = keyof typeof activities;
export function isFacility(kind: Kind): kind is Facility {
  return Object.hasOwn(activities, kind);
}
export function addFacilities(g: Grounds) {
  const y = size(g.lots.length).height - 3;
  for (const [kind, x] of [
    ['cafeteria', 3],
    ['gym', 10],
    ['games', 20],
  ] as const)
    g.items.push({ kind, x, y });
}
export const pauseMs = 10000;
export type Stop = { item: Item; path: Point[]; stay: number };
export function stopAt(
  grounds: Grounds,
  start: Point,
  item: Item,
  others: Stop[] = []
): Stop | undefined {
  if (!grounds.items.includes(item) || !isFacility(item.kind)) return;
  const taken = others.map((s) => s.path.at(-1)!);
  const reserved = new Set([...taken, ...grounds.lots.map(entrance)].map(key));
  // Tall artwork projects onto the tile behind the object. Prefer facing one
  // another across the table, then the front, and use the rear only as a fallback.
  const candidates = around(item).filter((p) => !reserved.has(key(p)));
  const rank = (p: Point) => (p.y === item.y ? 0 : p.y > item.y ? 1 : 2);
  candidates.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      Math.abs(a.x - start.x) +
        Math.abs(a.y - start.y) -
        (Math.abs(b.x - start.x) + Math.abs(b.y - start.y))
  );
  for (const point of candidates) {
    const path = trail(grounds, start, point, taken);
    if (path.length) return { item, path, stay: pauseMs };
  }
}
export function location(path: Point[], progress: number) {
  const index = Math.min(1, Math.max(0, progress)) * (path.length - 1);
  const a = path[Math.floor(index)],
    b = path[Math.ceil(index)],
    ratio = index % 1;
  return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
}
