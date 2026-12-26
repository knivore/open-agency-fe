import { describe, it, expect } from 'vitest';
import published from '../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import {
  isObservatoryGridWalkable,
  isObservatorySeat,
  observatorySeatContact,
  resolveObservatoryGridPath,
} from '../engine/rendering/agentBehaviorTargets';
import { furnitureGroups } from '../engine/world/furnitureCombinations';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { passage } from '../engine/world/stairs';
import type { ObservatoryMap, ObservatoryRoom } from '../engine/world/layoutTypes';
import { furnishingOrder } from './furnishingNeeds';
import { furnishRoom } from './furnishRoom';
import { approaches } from './furnishingRoutes';

const layout = validateObservatoryLayout(published).layout!;
const tile = layout.world.grid.tileSize;
const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const catalog = [...furnitureGroups.flatMap((g) => g.options)];
const rooms = layout.world.maps.flatMap((map) =>
  map.rooms.filter((r) => !passage(r)).map((room) => ({ map, room }))
);
function clear(map: ObservatoryMap, room: ObservatoryRoom) {
  return {
    ...map,
    objects: map.objects.filter((o) => o.roomId !== room.id),
    agents: map.agents.filter((a) => a.roomId !== room.id),
  };
}
function plan(map: ObservatoryMap, room: ObservatoryRoom, style = '', variant = 0) {
  const doc = { ...layout, world: { ...layout.world, maps: [map] } };
  return furnishRoom(doc, map.id, room, catalog, assets, 3, { style, variant });
}
function verifyRoutes(proposal: ReturnType<typeof plan>) {
  const map = proposal.layout.world.maps[0];
  const seats = map.objects
    .filter(isObservatorySeat)
    .map((s) => observatorySeatContact(s, assets, tile).point);
  expect(proposal.routes.length).toBeGreaterThan(0);
  for (const path of proposal.routes) {
    const first = path[0],
      last = path[path.length - 1];
    expect(proposal.entrances).toContainEqual(first);
    const occupied = seats.filter((p) => p.x !== last.x || p.y !== last.y);
    for (const [index, p] of path.entries()) {
      expect(isObservatoryGridWalkable(map, p, assets)).toBe(true);
      expect(occupied).not.toContainEqual(p);
      if (index)
        expect(Math.abs(path[index - 1].x - p.x) + Math.abs(path[index - 1].y - p.y)).toBe(1);
    }
    expect(
      resolveObservatoryGridPath(map, first, last, assets, occupied, tile)?.length
    ).toBeGreaterThan(0);
  }
}
describe('room furnishing', () => {
  for (const { map, room } of rooms) {
    it('keeps the entrances and every suggested route usable in ' + room.name, () => {
      const start = clear(map, room);
      const p = plan(start, room);
      verifyRoutes(p);
      const after = p.layout.world.maps[0];
      expect(approaches(after, room, assets, tile).entrances).toEqual(
        approaches(start, room, assets, tile).entrances
      );
      expect(p.placed.length).toBeLessThanOrEqual(3);
    });
  }
  it('preserves manually placed kitchen fixtures and fills the missing dining area', () => {
    const { map, room } = rooms.find((v) => v.room.name === 'Pantry')!;
    const partial = clear(map, room);
    partial.objects.push(
      ...map.objects.filter(
        (o) =>
          o.roomId === room.id &&
          ['pantry-counter', 'pantry-fridge', 'floor-covering'].includes(o.runtime?.role ?? '')
      )
    );
    const original = structuredClone(partial);
    const p = plan(partial, room);
    expect(p.placed[0].id).toBe('combination:breakfast-table-for-two');
    expect(p.placed.flatMap((s) => s.parts).some((o) => o.runtime?.role === 'pantry-counter')).toBe(
      false
    );
    expect(partial).toEqual(original);
    expect(p.layout.world.maps[0].objects).toEqual(expect.arrayContaining(original.objects));
    verifyRoutes(p);
  });
  it('does not repeat the printer or repair benches in the furnished lab', () => {
    const { map, room } = rooms.find((v) => v.room.name === 'Runtime Lab')!;
    const p = plan(map, room);
    expect(p.layout).toBe(p.source);
    expect(p.message).toMatch(/already/);
  });
  it('asks for a usable entrance when all openings have been sealed', () => {
    const { map, room } = rooms.find((v) => v.room.name === 'Reception')!;
    const closed = { ...room, wallOpenings: [], wallDoors: [], wallEdgeOpenings: [] };
    const p = plan(
      { ...clear(map, room), rooms: map.rooms.map((r) => (r === room ? closed : r)) },
      closed
    );
    expect(p.layout).toBe(p.source);
    expect(p.message).toMatch(/doorway/);
  });
  it('varies workstations while respecting an explicit collection', () => {
    const { map, room } = rooms.find((v) => v.room.name === 'Common Work Area')!;
    const empty = clear(map, room);
    const a = plan(empty, room),
      b = plan(empty, room, '', 1);
    expect(a.placed.filter((s) => s.group === 'Workstations')).toHaveLength(3);
    expect(a.placed[0].id).not.toBe(b.placed[0].id);
    const alternate = plan(empty, room, 'Lounge');
    expect(alternate.placed.map((s) => s.group)).toEqual(['Lounge']);
  });
  it('matches table capacity and keeps full kitchens out of meeting rooms', () => {
    for (const [name, seats] of [
      ['Small Meeting A', 2],
      ['Medium Meeting Room', 6],
    ] as const) {
      const { map, room } = rooms.find((v) => v.room.name === name)!;
      const p = plan(clear(map, room), room);
      expect(p.placed[0].parts.filter((o) => o.runtime?.role === 'meeting-seat')).toHaveLength(
        seats
      );
      expect(p.placed.some((s) => s.parts.some((o) => o.runtime?.role === 'pantry-counter'))).toBe(
        false
      );
    }
  });
});

describe('whole-room redesign', () => {
  function redesign(
    map: ObservatoryMap,
    room: ObservatoryRoom,
    density: 'open' | 'balanced' | 'detailed' = 'balanced'
  ) {
    const draft = { ...layout, world: { ...layout.world, maps: [map] } };
    return furnishRoom(draft, map.id, room, catalog, assets, 3, { redesign: true, density });
  }

  it('spreads crowded desks into the unused half and retains assignments, trim and offsets', () => {
    const { map: source, room } = rooms.find(({ room }) => room.name === 'Common Work Area')!;
    const map = clear(source, room);
    const items = source.objects.filter((o) => o.roomId === room.id);
    const desks = items.filter((o) => o.runtime?.role === 'workstation').slice(0, 3);
    for (const [index, desk] of desks.entries()) {
      for (const piece of items.filter(
        (o) => o.id === desk.id || o.runtime?.targetObjectId === desk.id
      )) {
        map.objects.push({
          ...piece,
          position: { ...piece.position, x: piece.position.x - index },
        });
      }
    }
    const owner = source.agents.find((a) => a.runtime?.targetObjectId === desks[1].id)!;
    map.agents.push({ ...owner, position: { ...owner.position, x: owner.position.x - 1 } });
    const original = structuredClone(map);
    const p = redesign(map, room);
    const after = p.layout.world.maps[0];
    expect(map).toEqual(original);
    expect(p.moved.length).toBeGreaterThan(0);
    expect(p.accents.length).toBeGreaterThan(0);
    expect(after.agents).toEqual(original.agents);
    const find = (id: string) => after.objects.find((o) => o.id === id)!;
    expect(find(desks[1].id)).toEqual(original.objects.find((o) => o.id === desks[1].id));
    expect(desks.some((d) => find(d.id).position.y >= room.bounds.y + room.bounds.height / 2)).toBe(
      true
    );
    for (const { id } of desks) {
      const desk = original.objects.find((o) => o.id === id)!;
      const moved = find(desk.id);
      for (const old of original.objects.filter(
        (o) => o.id === desk.id || o.runtime?.targetObjectId === desk.id
      )) {
        const position = {
          x: old.position.x + moved.position.x - desk.position.x,
          y: old.position.y + moved.position.y - desk.position.y,
        };
        expect(find(old.id)).toEqual({ ...old, position });
      }
    }
    expect(approaches(after, room, assets, tile).entrances).toEqual(
      approaches(map, room, assets, tile).entrances
    );
    verifyRoutes(p);
  });

  it('offers different furnishing budgets without moving existing fixed appliances', () => {
    const { map: source, room } = rooms.find(({ room }) => room.name === 'Pantry')!;
    const empty = clear(source, room);
    const open = redesign(empty, room, 'open');
    const detailed = redesign(empty, room, 'detailed');
    expect(open.placed).toHaveLength(1);
    expect(open.accents.length).toBeLessThanOrEqual(1);
    expect(detailed.placed.length).toBeGreaterThan(open.placed.length);
    expect(detailed.accents.length).toBeLessThanOrEqual(3);
    verifyRoutes(detailed);
    const after = redesign(source, room).layout.world.maps[0];
    for (const o of source.objects.filter(
      (o) =>
        o.roomId === room.id && ['pantry-counter', 'pantry-fridge'].includes(o.runtime?.role ?? '')
    ))
      expect(after.objects).toContainEqual(o);
  });

  it('retains a seating group on its rug and keeps the nearby entry open', () => {
    const { map, room } = rooms.find(({ room }) => room.name === 'Executive Work Room')!;
    const p = redesign(map, room);
    const after = p.layout.world.maps[0];
    expect(p.accents).toContain('Round wall clock');
    for (const o of map.objects.filter(
      (o) =>
        o.roomId === room.id &&
        ['planning-surface', 'meeting-seat', 'floor-covering'].includes(o.runtime?.role ?? '')
    ))
      expect(after.objects).toContainEqual(o);
    const doors = approaches(after, room, assets, tile).lanes;
    for (const a of after.objects.slice(map.objects.length)) {
      expect(
        doors.some((l) => l.passage.some((p) => p.x === a.position.x && p.y === a.position.y))
      ).toBe(false);
    }
  });

  it('supports a movement-only proposal and preserves all other rooms', () => {
    const { map, room } = rooms.find(({ room }) => room.name === 'Runtime Lab')!;
    const p = redesign(map, room);
    expect(p.changed).toBe(true);
    expect(p.moved.length).toBeGreaterThan(0);
    expect(p.placed).toEqual([]);
    const outside = (o: { roomId?: string }) => o.roomId !== room.id;
    expect(p.layout.world.maps[0].objects.filter(outside)).toEqual(map.objects.filter(outside));
    verifyRoutes(p);
  });

  it('keeps the original document when a room has no valid entrance', () => {
    const { map, room } = rooms.find(({ room }) => room.name === 'Common Work Area')!;
    const sealed = { ...room, wallOpenings: [], wallDoors: [], wallEdgeOpenings: [] };
    const p = redesign({ ...map, rooms: map.rooms.map((r) => (r === room ? sealed : r)) }, sealed);
    expect(p.changed).toBe(false);
    expect(p.layout).toBe(p.source);
    expect([...p.accents, ...p.placed, ...p.moved]).toEqual([]);
  });
});
it('pairs a new desk with the existing finish but varies accessories and rejects an incomplete set', () => {
  const desk = (id: string) => catalog.find((s) => s.id === 'combination:' + id)!;
  const existing = desk('white-desk-with-flowers');
  const pair = desk('white-dual-screen-desk');
  const room = {
    ...rooms[0].room,
    name: 'Team workspace',
    kind: 'workspace' as const,
    runtime: undefined,
    bounds: { x: 0, y: 0, width: 18, height: 14 },
  };
  const incomplete = {
    ...pair,
    id: 'missing',
    parts: pair.parts.map((p, i) => (i ? { ...p, assetId: 'missing:asset' } : p)),
  };
  const options = furnishingOrder(
    room,
    existing.parts,
    3,
    [desk('maple-task-desk'), incomplete, existing, pair],
    assets,
    'Workstations',
    0
  );
  expect(options[0].id).toBe(pair.id);
  expect(options).not.toContain(incomplete);
});
it('layers accents over a furnished office without moving existing fixtures or adding another workstation', () => {
  const { map, room } = rooms.find((r) => r.room.name === 'Planning Lounge')!;
  const floor = {
    ...map,
    objects: map.objects.filter(
      (o) =>
        o.roomId !== room.id ||
        !(
          o.render?.depth === 12 ||
          (o.render?.depth ?? 18) <= 2 ||
          /plant|fern|lamp/.test(o.assetId)
        )
    ),
  };
  const doc = { ...layout, world: { ...layout.world, maps: [floor] } };
  const result = furnishRoom(doc, map.id, room, catalog, assets, 3, {
    decorateOnly: true,
    density: 'detailed',
  });
  expect(result.changed).toBe(true);
  expect(result.accents.length).toBeGreaterThan(0);
  expect(result.placed).toEqual([]);
  expect(result.moved).toEqual([]);
  expect(result.layout.world.maps[0].objects.slice(0, floor.objects.length)).toEqual(floor.objects);
  expect(result.layout.world.maps[0].agents).toEqual(floor.agents);
  expect(validateObservatoryLayout(result.layout).issues).toEqual([]);
});
