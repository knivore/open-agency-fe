import { useEffect, useMemo, useReducer } from 'react';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import { pointInRoom } from '../engine/world/roomShape';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { Work } from './activity';

export type AgentContext = {
  visits: RoomVisit[];
  tasks: Work[];
  following: boolean;
  onPause: () => void;
  onFollow: () => void;
  onTask: (key: string) => void;
};

export type RoomVisit = {
  at: number;
  level: string;
  floorId: string;
  room: string;
  roomId: string;
};

type Options = {
  camera: Pick<LiveCamera, 'markers' | 'settledTile'>;
  floor: ObservatoryMap;
  ids: ReadonlyMap<string, string>;
  work: Work[];
  personId?: string;
  selectedKey: string;
  now: number;
  following: boolean;
  onPause: () => void;
  onInspect: (key: string, id: string) => void;
};

type Sample = Pick<Options, 'floor' | 'ids' | 'now'> & {
  markers: ReturnType<LiveCamera['markers']>;
};
type History = Map<string, RoomVisit[]>;

// Only rendered positions count. Travel plans and desk assignments describe
// intended destinations, which can change or be interrupted before arrival.
function recordRooms(history: History, { floor, ids, markers, now }: Sample) {
  let next = history;
  for (const agent of floor.agents) {
    const id = ids.get(agent.id);
    const point = markers.get(agent.id);
    if (!id || !point) continue;
    const room = floor.rooms.find((candidate) => pointInRoom(point, candidate));
    if (!room) continue;
    const visits = history.get(id) ?? [];
    if (visits[0]?.floorId === floor.id && visits[0].roomId === room.id) continue;
    const visit: RoomVisit = {
      at: now,
      level: floor.name.split(' - ')[0],
      floorId: floor.id,
      room: room.name,
      roomId: room.id,
    };
    if (next === history) next = new Map(history);
    next.set(id, [visit, ...visits.slice(0, 7)]);
  }
  return next;
}

export function useAgentContext({
  camera,
  floor,
  ids,
  work,
  personId,
  selectedKey,
  now,
  following,
  onPause,
  onInspect,
}: Options): AgentContext | undefined {
  const [history, sample] = useReducer(recordRooms, new Map<string, RoomVisit[]>());
  useEffect(() => {
    // Reuse the office clock instead of subscribing the workspace to every
    // Phaser frame. History stays in memory for this account's mounted view.
    const markers = new Map(camera.markers());
    // A seated pose can shift the feet toward the table. At rest use the
    // exact interaction tile, even between mini-map updates.
    for (const { id } of floor.agents) {
      const position = camera.settledTile?.(id);
      if (position) markers.set(id, { ...position });
    }
    if (markers.size) sample({ floor, ids, now, markers });
  }, [camera, floor, ids, now]);
  const tasks = useMemo(
    () => (personId ? work.filter((task) => task.agentId === personId) : []),
    [work, personId]
  );
  if (!personId) return;
  return {
    visits: history.get(personId) ?? [],
    tasks,
    following,
    onPause,
    onFollow: () => onInspect(selectedKey, personId),
    onTask: (key) => {
      if (tasks.some((task) => task.key === key)) onInspect(key, personId);
    },
  };
}
