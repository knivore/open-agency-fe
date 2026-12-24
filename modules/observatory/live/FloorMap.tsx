import { useSyncExternalStore } from 'react';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { ObservatoryAgentVisualState } from '../engine/rendering/agentVisualState';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import styles from './live.module.css';

type Props = { camera: LiveCamera; floor: ObservatoryMap };

export function RoomPicker({
  camera,
  floor,
  auto,
  reduced,
  onAuto,
}: Props & { auto: boolean; reduced: boolean; onAuto: () => void }) {
  const focus = useSyncExternalStore(camera.subscribe, camera.current);
  return (
    <NativeSelect
      className={styles.rooms}
      aria-label="Camera view"
      value={auto ? 'auto' : focus.kind === 'room' ? focus.id : focus.kind}
      onChange={(e) =>
        e.target.value === 'auto'
          ? onAuto()
          : camera.go(
              e.target.value === 'floor' ? { kind: 'floor' } : { kind: 'room', id: e.target.value }
            )
      }
    >
      <option value="floor">Whole floor</option>
      {focus.kind === 'free' && (
        <option value="free" disabled>
          Custom view
        </option>
      )}
      {focus.kind === 'agent' && (
        <option value="agent" disabled>
          Following {floor.agents.find((a) => a.id === focus.id)?.name}
        </option>
      )}
      {floor.rooms.map((room) => (
        <option key={room.id} value={room.id}>
          {room.name}
        </option>
      ))}
      <option value="auto" disabled={reduced}>
        Auto · Follow activity
      </option>
    </NativeSelect>
  );
}

export function FloorMap({
  camera,
  floor,
  states,
}: Props & { states: ObservatoryAgentVisualState[] }) {
  const dots = useSyncExternalStore(camera.subscribe, camera.markers);
  const view = useSyncExternalStore(camera.subscribe, camera.viewport);
  const focus = useSyncExternalStore(camera.subscribe, camera.current);
  const { width, height } = floor.size;
  return (
    <div className={styles.navigator}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Floor mini-map">
        {floor.rooms.map((room) => (
          <g
            key={room.id}
            data-active={(focus.kind === 'room' && focus.id === room.id) || undefined}
            onClick={() => camera.go({ kind: 'room', id: room.id })}
          >
            <title>{room.name}</title>
            <rect {...room.bounds} />
          </g>
        ))}
        {view && (
          <rect
            className={styles.bounds}
            width={view.width}
            height={view.height}
            x={view.x - view.width / 2}
            y={view.y - view.height / 2}
          />
        )}
        {floor.agents.map((a, i) => {
          const p = dots.get(a.id);
          return (
            p && (
              <circle
                key={a.id}
                cx={p.x}
                cy={p.y}
                r=".76"
                data-status={states[i]?.status}
                data-visit={states[i]?.visit?.purpose}
                onClick={() => camera.go({ kind: 'agent', id: a.id })}
              >
                <title>
                  {a.name} · {states[i]?.status}
                </title>
              </circle>
            )
          );
        })}
      </svg>
      <p>
        {floor.stairs?.length ? 'Tap the stairs to change levels. ' : ''}
        Drag to pan, scroll or pinch to zoom. Press Home for the whole floor.
      </p>
    </div>
  );
}
