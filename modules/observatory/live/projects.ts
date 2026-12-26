import type { Work } from './activity';
import type { ObservatoryMap, ObservatoryRoom } from '../engine/world/layoutTypes';
import { passage } from '../engine/world/stairs';

type Place = NonNullable<Work['project']>;
export type Project = { id: string; title: string; runs: Work[]; place?: Place };
const shared =
  /meeting|war room|planning|project|collaboration|conference|briefing|boardroom|workshop/i;
function linked(room: ObservatoryRoom) {
  const meta = room.runtime;
  return !!(meta?.workflowId || meta?.runId || meta?.assignedWorkflows?.length);
}

// Attach room hints to a copy of the current work, never to the layout,
// agent assignments, or workflow records. A finished run releases its room.
export function projectRooms(
  maps: ObservatoryMap[],
  seats: ReadonlyMap<string, { floorId: string }>,
  work: Work[]
) {
  const groups = new Map<string, Project>();
  const byRun = new Map<string, Project>();
  for (const item of work) {
    if (!item.runId || !item.key.startsWith('run:')) continue;
    const id = item.workflowId ? 'workflow:' + item.workflowId : item.key;
    const group = groups.get(id) ?? { id, title: item.title, runs: [] as Work[] };
    group.runs.push(item);
    groups.set(id, group);
    byRun.set(item.runId, group);
  }
  if (!groups.size) return { rooms: [], work };
  const candidates = maps.flatMap((map) =>
    map.rooms.flatMap((room) => {
      if (passage(room) || room.runtime?.department || room.runtime?.role === 'team-workspace')
        return [];
      const props = map.objects.filter((o) => o.roomId === room.id);
      if (
        !linked(room) &&
        (!shared.test(room.name) ||
          !props.some((o) =>
            [
              'planning-surface',
              'project-board',
              'presentation',
              'video-link',
              'reading-table',
            ].includes(o.runtime?.role ?? '')
          ))
      )
        return [];
      return [
        {
          room,
          place: { floor: map.id, room: room.id },
          table: props.some((o) => o.runtime?.role === 'planning-surface'),
        },
      ];
    })
  );
  const rooms = [...groups.values()];
  // Explicit run bindings win, followed by workflow bindings and available
  // shared rooms. Equal names on different floors are independent.
  for (const group of [...rooms].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const people = new Set(
      group.runs.flatMap((w) =>
        [w.agentId, w.handoff?.from, w.handoff?.to].filter((id): id is string => !!id)
      )
    );
    const peers = [...people].map((id) => seats.get(id)?.floorId);
    let best = -1,
      score = -1;
    for (const [i, candidate] of candidates.entries()) {
      const meta = candidate.room.runtime;
      const match = meta?.runId
        ? group.runs.some((w) => w.runId === meta.runId)
          ? 3
          : 0
        : group.runs.some(
              (w) =>
                w.workflowId &&
                (w.workflowId === meta?.workflowId ||
                  meta?.assignedWorkflows?.some((binding) => binding.id === w.workflowId))
            )
          ? 2
          : 0;
      if (!match && linked(candidate.room)) continue;
      const weight =
        match * 4 +
        (peers.filter((f) => f === candidate.place.floor).length / Math.max(peers.length, 1)) * 2 +
        Number(candidate.table);
      if (weight > score) {
        best = i;
        score = weight;
      }
    }
    if (best !== -1) group.place = candidates.splice(best, 1)[0].place;
  }
  return {
    rooms,
    work: work.map((item) => {
      const project = item.runId && byRun.get(item.runId)?.place;
      return project ? { ...item, project } : item;
    }),
  };
}
