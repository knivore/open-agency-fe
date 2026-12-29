import type { ObservatoryAgentVisualState } from '../engine/rendering/agentVisualState';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { pointInRoom } from '../engine/world/roomShape';

type Floor = Pick<ObservatoryMap, 'id' | 'rooms' | 'size'>;
type Dots = ReadonlyMap<string, { x: number; y: number }>;
// Work meetings and private breaks both have speech keys. Only an actual
// handoff at its assigned target may contribute to collaboration time.
export function settledHandoffs(
  states: readonly ObservatoryAgentVisualState[],
  settled?: (id: string) => { x: number; y: number } | undefined
) {
  const groups = new Map<string, string>();
  if (settled)
    for (const state of states) {
      if (state.visit?.purpose !== 'handoff' || !state.speechGroupKey || !state.targetPoint)
        continue;
      const tile = settled(state.agentId);
      if (tile && tile.x === state.targetPoint.x && tile.y === state.targetPoint.y)
        groups.set(state.agentId, state.speechGroupKey);
    }
  return groups;
}

export const emptyUsage = () => ({
  elapsed: 0,
  peak: new Map<string, number>(),
  crowding: new Map<number, number>(),
  handoffs: new Map<string, number>(),
  rooms: new Map<string, number>(),
  tiles: new Map<number, number>(),
});
export type Usage = ReturnType<typeof emptyUsage>;

// Keep only one previous frame, long enough to distinguish walking from
// sitting. Floor aggregates contain neither agent IDs nor recorded paths.
export function createUsage() {
  const floors = new Map<string, Usage>();
  let previous:
    | {
        floor: string;
        at: number;
        tiles: Map<string, number>;
        groups?: ReadonlyMap<string, string>;
      }
    | undefined;
  function sample(floor: Floor, dots: Dots, now: number, groups?: ReadonlyMap<string, string>) {
    const usage = floors.get(floor.id) ?? emptyUsage();
    floors.set(floor.id, usage);
    const { width, height } = floor.size;
    const frame = new Map<string, number>();
    const counts = new Map<string, number>();
    const shared = new Map<number, number>();
    const meetings = new Map<string, string>();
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
      const count = (counts.get(room.id) ?? 0) + 1;
      counts.set(room.id, count);
      if (count > (usage.peak.get(room.id) ?? 0)) usage.peak.set(room.id, count);
      const last = previous?.tiles.get(id);
      if (!duration || last === undefined) continue;
      const distance = Math.abs((last % width) - x) + Math.abs(Math.floor(last / width) - y);
      if (distance > 2) continue;
      usage.rooms.set(room.id, (usage.rooms.get(room.id) ?? 0) + duration);
      // Require the same people to remain for two samples. Count a shared
      // tile or meeting once per interval regardless of participant count.
      if (!distance) {
        const occupants = (shared.get(key) ?? 0) + 1;
        shared.set(key, occupants);
        if (occupants === 2) usage.crowding.set(key, (usage.crowding.get(key) ?? 0) + duration);
        const group = groups?.get(id);
        if (group && previous?.groups?.get(id) === group) {
          if (!meetings.has(group)) meetings.set(group, room.id);
          else if (meetings.get(group) === room.id) {
            usage.handoffs.set(room.id, (usage.handoffs.get(room.id) ?? 0) + duration);
            meetings.set(group, '');
          }
        }
      }
      if (distance) usage.tiles.set(key, (usage.tiles.get(key) ?? 0) + 1);
    }
    previous = { floor: floor.id, at: now, tiles: frame, groups };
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
        ? {
            elapsed: data.elapsed,
            peak: new Map(data.peak),
            crowding: new Map(data.crowding),
            handoffs: new Map(data.handoffs),
            rooms: new Map(data.rooms),
            tiles: new Map(data.tiles),
          }
        : emptyUsage();
    },
  };
}
