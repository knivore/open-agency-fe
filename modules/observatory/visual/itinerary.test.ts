import { it, expect } from 'vitest';
import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import {
  isObservatorySeat,
  resolveObservatoryGridPath,
} from '../engine/rendering/agentBehaviorTargets';
import type { ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import { navigationMaps } from '../engine/world/stairs';
import published from '../layouts/publishedLayout.json';
import { itinerary } from './itinerary';

const { world } = published as ObservatoryLayoutDocument;
const tile = world.grid.tileSize;
const assets = getOfficeAssets();
const maps = navigationMaps(world.maps, assets, tile);
it('visits every room and individual chair, then returns to the starting contact by live routes', () => {
  for (const map of maps) {
    const stops = itinerary(map, tile);
    expect(new Set(stops.map((s) => s.room))).toEqual(new Set(map.rooms.map((r) => r.name)));
    const seats = stops.map((s) => s.slot.seatId);
    for (const seat of map.objects.filter(isObservatorySeat)) expect(seats).toContain(seat.id);
    expect(stops.at(-1)?.slot).toEqual(stops[0].slot);
    for (let i = 1; i < stops.length; i++) {
      const p = stops[i - 1].slot.point,
        q = stops[i].slot.point;
      if (p.x !== q.x || p.y !== q.y)
        expect(resolveObservatoryGridPath(map, p, q, assets, [], tile).at(-1)).toEqual(q);
    }
  }
});
it('uses a front contact for the fridge and animates the sofa at the cushion', () => {
  const stops = itinerary(maps[0], tile);
  const find = (name: string) => stops.find((s) => s.slot.furniture?.id === name)?.slot;
  expect(find('fridge')).toMatchObject({ action: 'pick-up', direction: 'up' });
  expect(find('coffee')?.furniture?.effect).toBe('steam');
  expect(find('relax')?.cushionPx).toBeDefined();
});
it('selects a real opening with room for a trailing walker and finds both stair directions', async () => {
  const { passageRoute, stairRoute } = await import('./traffic');
  for (const map of maps) {
    const route = passageRoute(map, tile);
    expect(route.length).toBeGreaterThanOrEqual(5);
    expect(
      map.rooms.some((r) =>
        r.wallOpenings?.some((p) => route.some((q) => p.x === q.x && p.y === q.y))
      )
    ).toBe(true);
    const other = maps.find((m) => m !== map)!;
    expect(stairRoute(maps, map, other)).toHaveLength(1);
    const broken = { ...map, stairs: [] };
    expect(() => stairRoute([broken, other], broken, other)).toThrow(/stairs/);
  }
});
it('keeps an arrival queued at a busy stair exit and admits the reverse traveller', async () => {
  const { stairTrip } = await import('./traffic');
  const { advanceTrips } = await import('../live/floorTravel');
  const trips = [stairTrip(maps, 0, tile), stairTrip(maps, 1, tile)];
  const clock = { elapsed: 2000, now: 2000, reduced: false };
  const camera = { settledTile: () => trips[0].route.out.entry, landingFree: () => false };
  const result = advanceTrips(trips, [], clock, maps[0], camera);
  expect(result.map((t) => t.phase)).toEqual(['visiting', 'leaving']);
  const both = advanceTrips(trips, [], clock, maps[0], { ...camera, landingFree: () => true });
  expect(both.map((t) => t.phase)).toEqual(['visiting', 'visiting']);
});
