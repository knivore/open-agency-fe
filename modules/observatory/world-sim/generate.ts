import {
  addFacilities,
  size,
  key,
  groundIssue,
  entrance,
  footprint,
  type Grounds,
  type Kind,
} from './grounds';
export type Building = { id: string; desks: number };
export type Pattern = 'court' | 'grove';

// Assign high-demand buildings to the shortest walks to the shared green.
// Physical order is independent of floor order, links and seat identifiers.
export function generate(buildings: Building[], pattern: Pattern): Grounds {
  if (!buildings.length || buildings.length > 128)
    throw RangeError('Choose between 1 and 128 buildings.');
  if (buildings.some((b) => !Number.isSafeInteger(b.desks) || b.desks < 0))
    throw RangeError('Expected a non-negative desk count.');
  const { height, width } = size(buildings.length),
    mid = Math.floor(height / 2);
  const plots = buildings
    .map((_, i) => {
      const row = Math.floor(i / 2),
        right = i % 2 === 1;
      const offset = pattern === 'grove' ? (right ? 2 : -2) : 0;
      const x = (right ? 17 : 6) + offset;
      const y = 5 + row * 10;
      return { x, y, door: right ? -2 : 2 };
    })
    .sort((a, b) => Math.abs(a.y + 2 - mid) - Math.abs(b.y + 2 - mid));
  const ranking = buildings
    .map((_, i) => i)
    .sort((a, b) => buildings[b].desks - buildings[a].desks);
  const lots = buildings.map(({ id }, i) => ({ ...plots[ranking.indexOf(i)], id }));
  const g: Grounds = { lots, items: [] };
  const occupied = new Set(lots.flatMap(footprint).map(key));
  function add(kind: Kind, x: number, y: number) {
    if (x < 0 || x >= width || y < 0 || y >= height || occupied.has(key({ x, y }))) return;
    occupied.add(key({ x, y }));
    g.items.push({ x, y, kind });
  }
  // Two spines leave an alternative for simultaneous arrivals.
  for (let y = 2; y < height - 1; y++) {
    add('path', 11, y);
    add('path', 12, y);
  }
  for (const lot of lots) {
    const gate = entrance(lot);
    const sign = gate.x < 11 ? 1 : -1;
    for (let x = gate.x; x !== 11; x += sign) add('path', x, gate.y);
    for (let x = 2; x < 22; x++) add('path', x, lot.y + 2);
  }
  for (const [i, lot] of lots.entries()) {
    const { x, y } = lot,
      side = x < 11 ? -1 : 1;
    const count = buildings[i].desks;
    add('bench', x, y + 1);
    add('lamp', x - side, y + 1);
    // Leave a second meeting spot beside the bench, away from the lamp and gate.
    add('flowers', x + 2 * side, y + 1);
    add('tree', x + side * 4, y);
    add('tree', x + side * 4, y - 2);
    add('tree', x + side * 3, y + 3);
    add(count > 8 ? 'shelter' : 'picnic', x, y + 3);
    if (count > 8) add('bench', x - side * 2, y + 3);
    if (pattern === 'grove') for (const n of [1, 3]) add('tree', x - side * 4, y - n);
  }
  const plaza = plots[0].y + 3;
  add('fountain', 10, plaza);
  add('shelter', 13, plaza);
  add('picnic', 8, height - 3);
  add('bench', 15, height - 3);
  for (let x = 2; x < 22; x++) {
    add('path', x, height - 4);
    if (x % 4 === 1) add('tree', x, height - 2);
    else if (x % 4 !== 3) add('flowers', x, height - 2);
  }
  if (lots.length % 2) {
    const y = height - 10;
    add('shelter', 17, y);
    add('fountain', 17, y - 2);
    for (const x of [14, 20]) {
      add('tree', x, y - 3);
      add('tree', x + 1, y - 4);
      add('bench', x, y - 1);
      add('picnic', x, y + 1);
    }
  }
  addFacilities(g);
  const issue = groundIssue(g);
  if (issue) throw Error(issue);
  return g;
}
