import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { pointInRoom } from '../engine/world/roomShape';

type Floor = Pick<ObservatoryMap, 'id' | 'rooms' | 'size'>;
type Dots = ReadonlyMap<string, { x: number; y: number }>;
export const emptyUsage = () => ({
  elapsed: 0,
  rooms: new Map<string, number>(),
  tiles: new Map<number, number>(),
});
export type Usage = ReturnType<typeof emptyUsage>;

// Keep only one previous frame, long enough to distinguish walking from
// sitting. Floor aggregates contain neither agent IDs nor recorded paths.
export function createUsage() {
  const floors = new Map<string, Usage>();
  let previous: { floor: string; at: number; tiles: Map<string, number> } | undefined;
  function sample(floor: Floor, dots: Dots, now: number) {
    const usage = floors.get(floor.id) ?? emptyUsage();
    floors.set(floor.id, usage);
    const { width, height } = floor.size;
    const frame = new Map<string, number>();
    const elapsed = previous?.floor === floor.id ? now - previous.at : 0;
    // Skip tab suspensions, scene changes and long frames. Never infer a
    // route across walls from two positions separated by a teleport.
    const duration = elapsed > 0 && elapsed <= 1000 ? elapsed : 0;
    usage.elapsed += duration;
    for (const [id, p] of dots) {
      const x = Math.floor(p.x),
        y = Math.floor(p.y);
      if (!(x >= 0 && x < width && y >= 0 && y < height)) continue;
      const room = floor.rooms.find((r) => pointInRoom({ x, y }, r));
      if (!room) continue;
      const key = y * width + x;
      frame.set(id, key);
      const last = previous?.tiles.get(id);
      if (!duration || last === undefined) continue;
      const distance = Math.abs((last % width) - x) + Math.abs(Math.floor(last / width) - y);
      if (distance > 2) continue;
      usage.rooms.set(room.id, (usage.rooms.get(room.id) ?? 0) + duration);
      if (distance) usage.tiles.set(key, (usage.tiles.get(key) ?? 0) + 1);
    }
    previous = { floor: floor.id, at: now, tiles: frame };
    return usage;
  }
  return {
    key: Symbol(),
    sample,
    pause() {
      previous = undefined;
    },
    snapshot(id: string) {
      const data = floors.get(id);
      return data
        ? { elapsed: data.elapsed, rooms: new Map(data.rooms), tiles: new Map(data.tiles) }
        : emptyUsage();
    },
  };
}
