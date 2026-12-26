import { pointInRoom } from '../engine/world/roomShape';
import type { ObservatoryMap, ObservatoryRoom } from '../engine/world/layoutTypes';
import { passage } from '../engine/world/stairs';
import type { floorRoutes } from './floorRoutes';
import { roomGroups } from './furnishingNeeds';

const uses = [
  { group: 'Workstations', name: 'Team workspace', kind: 'workspace', area: 120 },
  { group: 'Pantry', name: 'Pantry', kind: 'commons', area: 64 },
  { group: 'Meetings', name: 'Meeting room', kind: 'workspace', area: 96 },
  { group: 'Welcome', name: 'Reception', kind: 'commons', area: 70 },
  { group: 'Lounge', name: 'Reading lounge', kind: 'commons', area: 70 },
  { group: 'Technology', name: 'Server lab', kind: 'runtime', area: 90 },
] as const;

// Room ids are only unique within one map. Even an empty room with a named
// purpose or workflow belongs to its author. Only assign generic spare space.
export function flexible(map: ObservatoryMap, room: ObservatoryRoom) {
  return (
    /^(?:(?:manual|new|empty|spare|untitled) )?room(?: [0-9]+)?$/i.test(room.name.trim()) &&
    !room.runtime &&
    ![...map.objects, ...map.agents].some(
      (o) => o.roomId === room.id || pointInRoom(o.position, room)
    )
  );
}

export function distributeRooms(
  maps: ObservatoryMap[],
  networks: ReturnType<typeof floorRoutes>[]
) {
  const assigned = maps.map(() => new Map<string, ObservatoryRoom>());
  const counts = maps.map((map) => {
    const groups = new Map<string, number>();
    for (const room of map.rooms) {
      if (passage(room) || flexible(map, room)) continue;
      const group = roomGroups(room)[0];
      groups.set(group, (groups.get(group) ?? 0) + 1);
    }
    return groups;
  });
  const free = maps.flatMap((map, i) =>
    map.rooms.flatMap((room) => {
      if (passage(room) || !flexible(map, room)) return [];
      const door = networks[i].thresholds.get(room.id);
      const cut = room.recess;
      const removed = cut ? cut.width * cut.depth * (cut.side === 'both' ? 2 : 1) : 0;
      const walk = networks[i].routes.find((p) => p.at(-1) === door);
      return [
        {
          room,
          i,
          area: room.bounds.width * room.bounds.height - removed,
          steps: walk?.length ?? 0,
        },
      ];
    })
  );
  // Allocate the most useful room/slot pair first, then recompute the gaps.
  // A shared service on the next floor is cheaper than a three-flight trip.
  while (free.length) {
    const choices = free.flatMap((slot, index) =>
      uses.flatMap((use) => {
        const { room, i, steps, area } = slot;
        const { group } = use;
        const count = counts[i].get(group) ?? 0;
        const distance = counts.reduce(
          (best, f, j) => (f.has(group) ? Math.min(best, Math.abs(i - j)) : best),
          3
        );
        if (group === 'Welcome' && (i !== 0 || counts.some((f) => f.has(group)))) return [];
        const work = counts[i].get('Workstations') ?? 0;
        const centrality = Math.min(i, maps.length - i - 1);
        const demand = {
          Workstations: work ? 25 + maps[i].agents.length * 2 : 135,
          Pantry: 68 + Math.min(work, 3) * 8,
          Meetings: 73 + centrality * 5,
          Welcome: maps[i].rooms.filter((r) => !passage(r)).length > 1 ? 95 : 25,
          Lounge: 51,
          Technology: 42,
        }[group];
        const fit = Math.abs(area - use.area) / 3;
        const access = ['Welcome', 'Meetings', 'Pantry'].includes(group) ? steps * 1.4 : 0;
        const preference =
          room.kind === 'runtime' && group === 'Technology'
            ? 100
            : room.kind === 'commons' && use.kind === 'commons'
              ? 30
              : 0;
        return [
          { index, use, score: demand + preference + distance * 14 - fit - access - count * 45 },
        ];
      })
    );
    const { index, use } = choices.sort((a, b) => b.score - a.score)[0];
    const [{ room, i }] = free.splice(index, 1);
    const names = new Set([...maps[i].rooms, ...assigned[i].values()].map((r) => r.name));
    let name: string = use.name;
    for (let n = 2; names.has(name); n++) name = use.name + ' ' + n;
    assigned[i].set(room.id, { ...room, kind: use.kind, name });
    counts[i].set(use.group, (counts[i].get(use.group) ?? 0) + 1);
  }
  return assigned;
}
