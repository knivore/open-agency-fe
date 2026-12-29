import { indexAgents } from './agentIndex';
import { roomOutline } from '../engine/world/roomShape';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { ObservatoryAgentVisualState } from '../engine/rendering/agentVisualState';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import {
  ActivityPicker,
  ActivityReport,
  roomHeat,
  Traffic,
  useFloorSample,
  type useFloorActivity,
} from './FloorActivity';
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
  controls,
}: Props & {
  states: ObservatoryAgentVisualState[];
  controls?: ReturnType<typeof useFloorActivity>;
}) {
  const byAgent = useMemo(() => indexAgents(states), [states]);
  const activity = useFloorSample(floor, camera, states, controls);
  const color = roomHeat(activity);
  const dots = useSyncExternalStore(camera.subscribe, camera.markers);
  const view = useSyncExternalStore(camera.subscribe, camera.overview);
  const focus = useSyncExternalStore(camera.subscribe, camera.current);
  const selected = useSyncExternalStore(camera.subscribe, camera.currentObject);
  const item = selected && floor.objects.find((o) => o.id === selected);
  const [large, setLarge] = useState(false);
  const [preview, setPreview] = useState<string>();
  const { width, height } = floor.size;
  const current =
    focus.kind === 'room'
      ? floor.rooms.find((r) => r.id === focus.id)?.name
      : focus.kind === 'agent'
        ? floor.agents.find((a) => a.id === focus.id)?.name
        : item
          ? floor.rooms.find((r) => r.id === item.roomId)?.name
          : focus.kind === 'free'
            ? 'Custom view'
            : 'Whole floor';
  const target = (kind: 'room' | 'agent', id: string, name: string) => {
    const go = () => camera.go({ kind, id });
    return {
      role: 'button',
      tabIndex: 0,
      'aria-label': (kind === 'room' ? 'View ' : 'Follow ') + name,
      'aria-pressed': focus.kind === kind && focus.id === id,
      onPointerEnter: () => setPreview(name),
      onPointerLeave: () => setPreview(undefined),
      onFocus: () => setPreview(name),
      onBlur: () => setPreview(undefined),
      onClick: go,
      onKeyDown: (event: React.KeyboardEvent<SVGElement>) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          go();
        }
      },
    };
  };
  return (
    <div className={styles.navigator} data-large={large || undefined}>
      <div className={styles.mapTitle}>
        <strong>{preview ?? current ?? 'Floor map'}</strong>
        {activity && <ActivityPicker activity={activity} />}
        <span>{view ? Math.round(view.zoom * 100) + '%' : ''}</span>
        <Button
          variant="ghost"
          size="icon"
          aria-pressed={large}
          aria-label="Enlarge mini-map"
          title={large ? 'Shrink mini-map' : 'Enlarge mini-map'}
          onClick={() => setLarge(!large)}
        >
          {large ? <Minimize2 /> : <Maximize2 />}
        </Button>
      </div>
      <svg
        viewBox={`-0.25 -0.25 ${width + 0.5} ${height + 0.5}`}
        role="group"
        aria-label="Floor mini-map"
      >
        {floor.rooms.map((room) => (
          <g
            key={room.id}
            style={{ fill: color?.(room.id) }}
            {...target('room', room.id, room.name)}
          >
            <title>{room.name}</title>
            {room.recess ? (
              <polygon
                points={roomOutline(room)
                  .map(([x, y]) => [x + room.bounds.x, y + room.bounds.y].join(','))
                  .join(' ')}
              />
            ) : (
              <rect {...room.bounds} rx=".32" />
            )}
          </g>
        ))}
        {activity?.layer === 'traffic' && <Traffic activity={activity} width={width} />}
        {view && (
          <rect
            className={styles.bounds}
            width={Math.min(view.width, width)}
            height={Math.min(view.height, height)}
            x={Math.max(0, view.x - view.width / 2)}
            y={Math.max(0, view.y - view.height / 2)}
          />
        )}
        {item && (
          <rect
            className={styles.pin}
            {...item.position}
            width={item.size?.width ?? 1}
            height={item.size?.height ?? 1}
          />
        )}
        {floor.agents.map((a) => {
          const p = dots.get(a.id);
          const state = byAgent.get(a.id);
          return (
            p && (
              <circle
                key={a.id}
                cx={p.x}
                cy={p.y}
                r={focus.kind === 'agent' && focus.id === a.id ? 1 : 0.76}
                data-status={state?.status}
                data-visit={state?.visit?.purpose}
                {...target('agent', a.id, a.name)}
              >
                <title>
                  {a.name} · {state?.status ?? 'idle'}
                </title>
              </circle>
            )
          );
        })}
      </svg>
      <div className={styles.legend}>
        <span>Idle</span>
        <span>Working</span>
        <span>Blocked</span>
      </div>
      {activity && activity.layer !== 'off' && (
        <ActivityReport activity={activity} floor={floor} camera={camera} />
      )}
      {large && (
        <p>
          Select a room or agent on the map. Drag the main view to pan, pinch or scroll to zoom, or
          press Home to fit the floor.
        </p>
      )}
    </div>
  );
}
