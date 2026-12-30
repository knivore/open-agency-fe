import type { ObservatoryMap } from '../engine/world/layoutTypes';
import {
  gridToWorldCenter,
  worldToGrid,
  type ObservatoryGridPoint as Point,
} from '../engine/world/grid';
import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import {
  isObservatoryGridWalkable,
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  observatorySeatContact,
  resolveObservatoryGridPath,
} from '../engine/rendering/agentBehaviorTargets';
import { passage, stairTiles } from '../engine/world/stairs';
import { pointInRoom } from '../engine/world/roomShape';
import { crossings, walkToStairs } from '../engine/world/stairJourney';
import { checkLanding } from './journeyChecks';
import { same } from './itinerary';
import { actor, columns, move, rehearse, strip, type Rehearsal } from './rehearsal';
import { createFloorSimulation } from '../live/simulation';
import { advanceTrips, floorStates, tripFloor, type Trip } from '../live/floorTravel';

const assets = getOfficeAssets();
export function passageRoute(map: ObservatoryMap, tile: number) {
  const blocked = [
    ...stairTiles(map),
    ...map.objects
      .filter(isObservatorySeat)
      .map((s) => observatorySeatContact(s, assets, tile).point),
  ];
  const clear = (p: Point) =>
    !blocked.some((q) => same(p, q)) && isObservatoryGridWalkable(map, p, assets);
  // Pick a straight run over an actual room boundary where both walkers must
  // use the opening. Exclude endpoints so each walker clears it in both directions.
  for (const room of map.rooms.filter((r) => !passage(r))) {
    const { bounds: b } = room;
    for (let y = b.y; y < b.y + b.height; y++)
      for (let x = b.x; x < b.x + b.width; x++) {
        if (!isObservatoryRoomTransitionPoint(room, { x, y })) continue;
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ]) {
          const line = Array.from({ length: 6 }, (_, k) => ({
            x: x + dx * (k - 2),
            y: y + dy * (k - 2),
          }));
          if (pointInRoom(line[2], room) && !pointInRoom(line[3], room) && line.every(clear))
            return line;
        }
      }
  }
  throw Error('No two-agent crossing in ' + map.name);
}
export function stairRoute(maps: ObservatoryMap[], from: ObservatoryMap, to: ObservatoryMap) {
  const legs = crossings(maps, from, to);
  if (!legs.length) throw Error('Unpaired stairs between ' + from.name + ' and ' + to.name);
  for (const { depart, arrive } of legs) {
    checkLanding(depart.entry, depart.exit);
    checkLanding(arrive.entry, arrive.exit);
  }
  return legs;
}

export async function doorway(map: ObservatoryMap, tile: number) {
  const route = passageRoute(map, tile);
  const people = [actor(route[1]), actor(route[0], true)];
  const ctx = await rehearse(map, tile, people);
  const film = strip(2);
  const rows = [];
  const stages = ['Queue', 'Approach', 'Enter', 'Follow', 'Clear', 'Arrive'];
  try {
    for (const returning of [false, true]) {
      const line = returning ? [...route].reverse() : route;
      const order = returning ? [...people].reverse() : people;
      const label = returning ? 'Doorway · return' : 'Doorway · outbound';
      let samples = 0;
      const seen = new Set<string>();
      function snap() {
        const [a, b] = people.map((p) => ctx.ground(p.id));
        film.sample(
          ctx,
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - tile * 0.75 },
          label + ' · ' + stages[samples++],
          // A second walker can temporarily detour through the neighbouring
          // aisle. Keep both heads and feet inside the frame as they separate.
          Math.ceil(
            Math.max(tile * 6, Math.abs(a.x - b.x) + tile * 2, Math.abs(a.y - b.y) + tile * 3)
          )
        );
      }
      snap();
      const ticks = ctx.walk(
        order.map((a, i) => move(a, line[5 - i])),
        (positions) => {
          const lead = positions[0];
          for (const [i, p] of positions.entries()) {
            // The second walker can legitimately take the neighbouring lane of a double door.
            const q = worldToGrid(p, { tileSize: tile });
            const parallel = route[0].x === route[1].x ? q.y === route[2].y : q.x === route[2].x;
            if (
              parallel &&
              Math.hypot(q.x - route[2].x, q.y - route[2].y) <= 1 &&
              map.rooms.some((room) => isObservatoryRoomTransitionPoint(room, q))
            )
              seen.add(order[i].id);
          }
          const origin = gridToWorldCenter(line[1], { tileSize: tile });
          if (
            samples <= 4 &&
            Math.hypot(lead.x - origin.x, lead.y - origin.y) > tile * (samples - 0.5)
          )
            snap();
        }
      );
      if (seen.size !== 2 || samples !== 5)
        throw Error(
          label + ' did not clear the opening ' + JSON.stringify({ line, seen: [...seen], samples })
        );
      snap();
      rows.push({ label, ticks, route: line });
    }
    return { ...film.finish(), rows, stages };
  } finally {
    ctx.close();
  }
}

// Build just the trip data normally provided by the roster. The production
// scheduler owns admission, including the one-arrival-per-exit rule.
export function stairTrip(maps: ObservatoryMap[], i: number, tile: number): Trip {
  const from = maps[i],
    to = maps[1 - i];
  const outChain = stairRoute(maps, from, to),
    backChain = stairRoute(maps, to, from);
  const out = outChain[0].depart,
    back = outChain[0].arrive;
  const origin = { ...out.entry, y: out.entry.y + 1 };
  const visit = { ...back.entry, y: back.entry.y + 1 };
  const person = actor(origin, i === 1);
  const path = (map: ObservatoryMap, a: Point, b: Point) =>
    resolveObservatoryGridPath(map, a, b, assets, [], tile);
  const outward = walkToStairs(outChain, origin, path),
    inward = walkToStairs(backChain, visit, path);
  const paths = {
    leaving: outward[0].path,
    visiting: path(to, back.exit, visit),
    returning: inward[0].path,
    home: path(from, out.exit, origin),
  };
  if (Object.values(paths).some((p) => !p.length))
    throw Error('Inaccessible stair lane in ' + from.name);
  return {
    phase: 'leaving',
    since: 0,
    route: {
      id: person.id,
      from,
      to,
      out,
      back,
      guest: person,
      seat: { agent: person, floorId: from.id },
      visit: move(person, visit),
      automatic: false,
      paths,
      outward,
      inward,
      turnarounds: [],
    },
  };
}

export async function stairway(maps: ObservatoryMap[], tile: number) {
  const stages = ['Approach', 'Step', 'Entry', 'Exit', 'Clear', 'Arrive'];
  const film = strip(4);
  const rows: { label: string; departing: string; entry: Point; exit: Point }[] = [];
  const contexts: Rehearsal[] = [];
  let trips = maps.map((_, i) => stairTrip(maps, i, tile));
  const residents = trips.map((t) => t.route.guest);
  const identities = new Map(residents.map((a) => [a.id, a.id]));
  const simulations = maps.map((m, i) =>
    createFloorSimulation({ ...m, agents: [residents[i]] }, identities, assets, tile)
  );
  let elapsed = 0;
  const clock = () => ({ elapsed, now: elapsed, reduced: false });
  const advance = (ms: number) => {
    elapsed += ms;
    trips = advanceTrips(trips, [], clock(), maps[0], contexts[0].office);
  };
  // Keep each floor's resident simulation alive while travellers swap places.
  function state(i: number) {
    const states = floorStates(maps[i], simulations[i], [], clock(), trips);
    if (
      states.length !== 1 ||
      !trips.some((t) => t.route.id === states[0].agentId && tripFloor(t) === maps[i])
    )
      throw Error('Incorrect traveller on ' + maps[i].name);
    return states[0];
  }
  try {
    for (const [i, map] of maps.entries()) contexts.push(await rehearse(map, tile, [residents[i]]));
    for (const returning of [false, true]) {
      const base = returning ? 2 : 0;
      const starts = maps.map((_, i) => state(i));
      const lanes = maps.map(
        (map, i) => map.stairs!.find((s) => s.destination === maps[1 - i].id)!
      );
      function take(i: number, k: number) {
        const p = gridToWorldCenter(lanes[i].entry, { tileSize: tile });
        const center = {
          x: p.x + ((lanes[i].exit.x - lanes[i].entry.x) * tile) / 2,
          y: p.y - tile * 0.35,
        };
        film.sample(
          contexts[i],
          center,
          rows[base + i].label + ' · ' + stages[k],
          tile * 5,
          (base + i) * columns + k
        );
      }
      for (const [i, ctx] of contexts.entries()) {
        rows.push({
          label: maps[i].name + (returning ? ' · return' : ' · outbound'),
          departing: starts[i].agentId,
          entry: lanes[i].entry,
          exit: lanes[i].exit,
        });
        take(i, 0);
        ctx.office.applyAgentVisualStates([starts[i]]);
      }
      // Keep both renderers on the same clock up to the transfer pulse.
      for (let k = 0; k < 24; k++) {
        for (const [i, ctx] of contexts.entries()) {
          ctx.tick();
          if (k === 3) take(i, 1);
        }
        if (
          contexts.every((ctx, i) =>
            same(ctx.office.settledTile(starts[i].agentId), lanes[i].entry)
          )
        )
          break;
      }
      for (const [i, ctx] of contexts.entries()) {
        if (
          !same(ctx.office.settledTile(starts[i].agentId), lanes[i].entry) ||
          !ctx.office.landingFree(lanes[i].exit)
        )
          throw Error('Blocked departure on ' + maps[i].name);
        take(i, 2);
      }
      advance(2000);
      if (trips.length !== 2 || trips.some((t) => t.phase !== (returning ? 'home' : 'visiting')))
        throw Error('Missed simultaneous transfer');
      for (const [i, ctx] of contexts.entries()) {
        const arrival = state(i);
        ctx.office.syncTravellers([arrival]);
        const exit = lanes[i].exit;
        if (
          ctx.office.agentGroundPosition(starts[i].agentId) ||
          !same(ctx.office.settledTile(arrival.agentId), exit) ||
          ctx.office.landingFree(exit)
        )
          throw Error('Lost or duplicate traveller on ' + maps[i].name);
        take(i, 3);
        ctx.walk([arrival], (_, k) => {
          if (k === 4) take(i, 4);
        });
        if (!ctx.office.landingFree(exit)) throw Error('Occupied exit on ' + maps[i].name);
        take(i, 5);
      }
      advance(4000);
      if (!returning) advance(10000);
    }
    if (trips.length) throw Error('Stair bookings not released');
    return { ...film.finish(), rows, stages };
  } finally {
    for (const ctx of contexts) ctx.close();
  }
}
