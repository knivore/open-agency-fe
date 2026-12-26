import { Button } from '@/components/library/shadcn/button';
import type { Project } from './projects';
import type { Bookmark } from './preferences';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import styles from './live.module.css';

export function ProjectRooms({
  rooms,
  maps,
  open,
  inspect,
}: {
  rooms: Project[];
  maps: ObservatoryMap[];
  open: (location: Bookmark) => void;
  inspect: (key: string, id?: string) => void;
}) {
  if (!rooms.length) return null;
  return (
    <section className={styles.projects} aria-label="Project rooms">
      <strong>Project rooms</strong>
      {rooms.map((p) => {
        const place = p.place;
        const floor = maps.findIndex((m) => m.id === place?.floor);
        const room = maps[floor]?.rooms.find((r) => r.id === place?.room);
        const approvals = p.runs.filter((w) => w.approval).length;
        return (
          <details key={p.id} open={rooms.length === 1}>
            <summary>
              {p.title} · {p.runs.length} {p.runs.length === 1 ? 'run' : 'runs'}
              {approvals ? ' · ' + approvals + ' pending' : ''}
            </summary>
            {place && room ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => open({ kind: 'room', floor: place.floor, id: place.room })}
              >
                L{floor + 1} · {room.name}
              </Button>
            ) : (
              <span>Remote · No shared room available</span>
            )}
            {p.runs.map((run, i) => (
              <Button
                key={run.key}
                size="sm"
                variant="ghost"
                onClick={() => inspect(run.key, run.agentId)}
              >
                Run {i + 1} · {run.status}
              </Button>
            ))}
          </details>
        );
      })}
    </section>
  );
}
