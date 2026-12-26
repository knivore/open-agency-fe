import type { ObservatoryLayoutDocument as Layout } from '../engine/world/layoutTypes';
import type { createUsage } from './usage';
import type { Observation } from '../world-sim/pressure';
import { demand, minimumMs } from '../world-sim/pressure';
import { pointInRoom } from '../engine/world/roomShape';
export function snapshot(layout: Layout, store: ReturnType<typeof createUsage>): Observation[] {
  return layout.world.maps.flatMap((floor) => {
    const { elapsed, rooms, tiles } = store.snapshot(floor.id);
    if (elapsed < minimumMs) return [];
    const entries = new Map<string, number>();
    for (const [n, count] of tiles) {
      const room = floor.rooms.find((r) =>
        pointInRoom({ x: n % floor.size.width, y: Math.floor(n / floor.size.width) }, r)
      );
      if (room) entries.set(room.id, (entries.get(room.id) ?? 0) + count);
    }
    return floor.rooms
      .map((room) => ({
        key: JSON.stringify([floor.id, room.id]),
        elapsed,
        personMs: rooms.get(room.id) ?? 0,
        entries: entries.get(room.id) ?? 0,
      }))
      .filter((o) => demand(o) > 0);
  });
}
// A local change detector keeps a summary from being applied to another
// draft. No serialized world, roster, coordinates or paths go into storage.
function revision(layout: Layout) {
  const raw = JSON.stringify(layout.world);
  let sum = 0;
  for (let i = 0; i < raw.length; i++) sum = (Math.imul(31, sum) + raw.charCodeAt(i)) >>> 0;
  return raw.length + '-' + sum;
}
const key = (owner: string) => JSON.stringify(['open-agency', 'room-brief-v1', owner]);
export function clearBrief(owner: string) {
  try {
    sessionStorage.removeItem(key(owner));
  } catch {
    /* Storage is optional. */
  }
}
export function share(
  layout: Layout,
  owner: string,
  observations: Observation[],
  now = Date.now()
) {
  if (!owner || !observations.length) return false;
  try {
    sessionStorage.setItem(
      key(owner),
      JSON.stringify({ at: now, layout: revision(layout), observations })
    );
    return true;
  } catch {
    return false;
  }
}
export function readBrief(layout: Layout, owner: string, now = Date.now()): Observation[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(owner)) ?? 'null');
    if (!saved || !owner) return [];
    if (!Number.isFinite(saved.at) || now < saved.at || now - saved.at >= 600000) {
      clearBrief(owner);
      return [];
    }
    if (saved.layout !== revision(layout) || !Array.isArray(saved.observations)) return [];
    const valid = new Set(
      layout.world.maps.flatMap((m) => m.rooms.map((r) => JSON.stringify([m.id, r.id])))
    );
    return saved.observations.filter((o: Observation) => demand(o) > 0 && valid.has(o.key));
  } catch {
    return [];
  }
}
