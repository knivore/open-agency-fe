import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import {
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
} from '../engine/rendering/agentBehaviorTargets';
import { createFloorTraffic } from '../engine/rendering/floorTraffic';
import { stairTiles } from '../engine/world/stairs';
import {
  gridToWorldCenter,
  worldToGrid,
  type ObservatoryGridPoint as Point,
} from '../engine/world/grid';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { same } from './itinerary';
import { actor, move, rehearse, type strip } from './rehearsal';

function lane(map: ObservatoryMap, tile: number) {
  const assets = getOfficeAssets();
  const blocked = [
    ...stairTiles(map, true),
    ...map.objects
      .filter(isObservatorySeat)
      .map((s) => observatorySeatContact(s, assets, tile).point),
  ];
  const clear = (p: Point) =>
    !blocked.some((q) => same(p, q)) &&
    !map.rooms.some((r) => isObservatoryRoomTransitionPoint(r, p)) &&
    isObservatoryGridWalkable(map, p, assets);
  for (const room of map.rooms) {
    const b = room.bounds;
    for (let y = b.y + 1; y < b.y + b.height - 1; y++)
      for (let x = b.x + 1; x < b.x + b.width - 1; x++) {
        if ([-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => clear({ x: x + dx, y: y + dy }))))
          return { x, y };
      }
  }
  throw Error('No clear aisle');
}

// A stationary third resident forces both directions around the middle.
// Interrupt the return at a stride boundary, then finish at the original homes.
export async function aisle(map: ObservatoryMap, tile: number, film: ReturnType<typeof strip>) {
  const center = lane(map, tile);
  const start = { ...center, x: center.x - 1 },
    end = { ...center, x: center.x + 1 };
  const people = [
    actor(start),
    actor(center, true),
    { ...actor({ ...center, y: center.y - 1 }), assetId: 'human:clio', id: 'C' },
  ];
  const ctx = await rehearse(map, tile, people);
  const traffic = createFloorTraffic(ctx.map, tile, ctx.office);
  const stages = ['Blocked', 'Around', 'Arrived', 'Returning', 'Interrupted', 'Home'];
  let steps = 0,
    detours = 0;
  const p = gridToWorldCenter(center, { tileSize: tile });
  const snap = (k: number) =>
    film.sample(ctx, { x: p.x, y: p.y - tile * 0.6 }, 'Aisle · ' + stages[k], tile * 5);
  const home = people.map((a) => move(a, a.position));
  const outward = [move(people[0], end), ...home.slice(1)];
  const last = people.map((a) => a.position);
  const walk = (states: typeof home, at?: number) => {
    let sampled = false;
    ctx.walk(
      states,
      (positions) => {
        for (const [i, position] of positions.entries()) {
          const grid = worldToGrid(position, { tileSize: tile });
          if (i === 0 && same(grid, center)) throw Error('Crossed busy tile');
          if (!same(grid, last[i])) steps++;
          last[i] = grid;
        }
        if (at !== undefined && !sampled && last[0].y > center.y) {
          snap(at);
          sampled = true;
        }
      },
      (pulse) => {
        detours += traffic.apply(pulse).detours.length;
      }
    );
    if (at !== undefined && !sampled) throw Error('Missing side route');
  };
  try {
    walk(home);
    snap(0);
    walk(outward, 1);
    snap(2);
    traffic.apply(home);
    ctx.tick(3);
    snap(3);
    if (ctx.office.settledTile(people[0].id)) throw Error('Expected an in-flight return');
    walk(outward);
    snap(4);
    walk(home);
    snap(5);
    if (steps < 8) throw Error('Missing detour steps');
    return { row: { label: 'Blocked aisle and mid-stride recall', stages }, steps, detours };
  } finally {
    ctx.close();
  }
}
