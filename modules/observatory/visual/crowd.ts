import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { createFloorTraffic } from '../engine/rendering/floorTraffic';
import { floorStates } from '../live/floorTravel';
import { checkStride } from './journeyChecks';
import { same } from './itinerary';
import { rehearse } from './rehearsal';
import { staff, dispatch } from './workday';

// Stress the physical return on a fully staffed floor. Interrupt a staggered
// wave during its walk instead of teleporting everyone to their planner targets.
export async function crowd(map: ObservatoryMap, tile: number, count: number) {
  const roster = staff(map, tile, count);
  const { floor, clock, simulate } = roster;
  const ctx = await rehearse(floor, tile, floor.agents);
  const traffic = createFloorTraffic(floor, tile, ctx.office);
  const positions = () => floor.agents.map((a) => ctx.ground(a.id));
  const starts = floorStates(floor, simulate, [], clock(0), []);
  const wave = floorStates(floor, simulate, [], clock(26000), []);
  try {
    ctx.walk(starts, undefined, traffic.apply);
    ctx.tick(6);
    const before = positions();
    let last = before;
    for (let k = 0; k < 16; k++) {
      if (k % 4 === 0) traffic.apply(wave);
      ctx.tick();
      const current = positions();
      checkStride(last, current, tile);
      last = current;
    }
    const walking = last.filter(
      (p, i) => Math.hypot(p.x - before[i].x, p.y - before[i].y) > tile * 0.5
    ).length;
    if (!walking) throw Error('No motion during crowd replay');
    const ticks = ctx.walk(dispatch(roster), undefined, traffic.apply);
    const returned = floor.agents.filter((a) =>
      same(ctx.office.settledTile(a.id), a.position)
    ).length;
    if (returned !== count) throw Error('Missing workers after interruption');
    return { walking, returned, ticks };
  } finally {
    ctx.close();
  }
}
