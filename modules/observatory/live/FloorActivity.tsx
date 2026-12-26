import { useRouter } from 'next/navigation';
import { share, snapshot, clearBrief } from './observationBrief';
import { minimumMs } from '../world-sim/pressure';
import { useEffect, useState } from 'react';
import type { ObservatoryLayoutDocument, ObservatoryMap } from '../engine/world/layoutTypes';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { createUsage, emptyUsage } from './usage';
import styles from './FloorActivity.module.css';

type Layer = 'off' | 'rooms' | 'traffic';
export function useFloorActivity(layout: ObservatoryLayoutDocument, owner?: string) {
  const [layer, setLayer] = useState<Layer>('off');
  // Keep the same session across floor switches. Discard it immediately
  // on layout replacement or when observation is switched off.
  const [session, setSession] = useState<{
    layout: ObservatoryLayoutDocument;
    store: ReturnType<typeof createUsage>;
  }>();
  const clear = () => setSession({ layout, store: createUsage() });
  if (session && session.layout !== layout) clear();
  function change(next: Layer) {
    if (next === 'off') setSession(undefined);
    else if (!session) clear();
    setLayer(next);
  }
  return {
    layer,
    store: session?.store,
    setLayer: (next: Layer) => {
      if (next === 'off' && owner) clearBrief(owner);
      change(next);
    },
    clear: () => {
      if (owner) clearBrief(owner);
      clear();
    },
    owner,
    layout,
  };
}
type Controls = ReturnType<typeof useFloorActivity>;
export function useFloorSample(floor: ObservatoryMap, camera: LiveCamera, controls?: Controls) {
  const store = controls?.store;
  const [frame, setFrame] = useState<{
    key: symbol;
    id: string;
    data: ReturnType<typeof emptyUsage>;
  }>();
  useEffect(() => {
    if (!store) return;
    const read = () => {
      if (document.hidden) {
        store.pause();
        return;
      }
      store.sample(floor, camera.markers(), performance.now());
      setFrame({ key: store.key, id: floor.id, data: store.snapshot(floor.id) });
    };
    read();
    const timer = window.setInterval(read, 300);
    document.addEventListener('visibilitychange', read);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
      store.pause();
    };
  }, [store, camera, floor]);
  const usage =
    store && frame?.key === store.key && frame.id === floor.id ? frame.data : emptyUsage();
  return controls ? { ...controls, usage } : undefined;
}
type Activity = NonNullable<ReturnType<typeof useFloorSample>>;
export function ActivityPicker({ activity }: { activity: Activity }) {
  return (
    <NativeSelect
      className={styles.picker}
      aria-label="Map layer"
      value={activity.layer}
      onChange={(e) => activity.setLayer(e.target.value as Layer)}
    >
      <option value="off">Live agents</option>
      <option value="rooms">Room use</option>
      <option value="traffic">Foot traffic</option>
    </NativeSelect>
  );
}
function peak(data: Map<number, number> | Map<string, number>) {
  let highest = 1;
  for (const value of data.values()) highest = Math.max(value, highest);
  return highest;
}
function heat(value: number, max: number) {
  if (!value) return undefined;
  return (
    'hsl(' +
    Math.round(50 - 42 * Math.sqrt(value / max)) +
    ' 89% ' +
    Math.round(77 - 29 * Math.sqrt(value / max)) +
    '%)'
  );
}
export function roomHeat(activity?: Activity) {
  if (activity?.layer !== 'rooms') return;
  const { rooms } = activity.usage;
  const max = peak(rooms);
  return (id: string) => heat(rooms.get(id) ?? 0, max);
}

export function Traffic({ activity, width }: { activity: Activity; width: number }) {
  const { tiles } = activity.usage;
  const max = peak(tiles);
  return (
    <g aria-hidden="true" style={{ pointerEvents: 'none', stroke: 'none' }}>
      {Array.from(tiles, ([index, count]) => (
        <rect
          key={index}
          x={index % width}
          y={Math.floor(index / width)}
          width={1}
          height={1}
          rx={0.16}
          fill={heat(count, max)}
        />
      ))}
    </g>
  );
}
export function ActivityReport({
  activity,
  floor,
  camera,
}: {
  activity: Activity;
  floor: ObservatoryMap;
  camera: LiveCamera;
}) {
  const { usage, layer, store, owner, layout } = activity;
  const [notice, notify] = useState('');
  const router = useRouter();
  const offer = () => {
    if (!owner || !store) return;
    const signal = snapshot(layout, store);
    if (!signal.length) {
      notify('No sustained room use yet.');
      return;
    }
    if (!share(layout, owner, signal)) {
      notify('Tab storage unavailable.');
      return;
    }
    router.push('/observatory/builder?review=usage');
  };
  const rooms = layer === 'rooms';
  const total = Array.from(rooms ? usage.rooms.values() : usage.tiles.values()).reduce(
    (sum, n) => sum + n,
    0
  );
  const popular = floor.rooms
    .filter((r) => usage.rooms.has(r.id))
    .sort((a, b) => usage.rooms.get(b.id)! - usage.rooms.get(a.id)!);
  const busy = Array.from(usage.tiles).sort((a, b) => b[1] - a[1])[0];
  return (
    <section className={styles.report} aria-label="Local floor activity">
      <div>
        <strong>
          {rooms ? Math.round(total / 1000) + ' person-sec' : total + ' tile entries'}
        </strong>{' '}
        · {Number((usage.elapsed / 1000).toFixed(1))}s observed
        <Button type="button" size="sm" variant="ghost" onClick={activity.clear}>
          Clear activity
        </Button>
      </div>
      <div>
        Low <span className={styles.scale} /> High{' '}
        {rooms ? '· Time in each room' : '· Entries per tile'}
      </div>
      {rooms ? (
        <ol>
          {popular.slice(0, 4).map((r) => (
            <li key={r.id}>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => camera.go({ kind: 'room', id: r.id })}
              >
                {r.name} <b>{Number((usage.rooms.get(r.id)! / 1000).toFixed(1))}s</b>
              </Button>
            </li>
          ))}
        </ol>
      ) : busy ? (
        <p>
          Busiest tile ({busy[0] % floor.size.width}, {Math.floor(busy[0] / floor.size.width)}) ·{' '}
          {busy[1]} entries
        </p>
      ) : (
        <p>Waiting for movement…</p>
      )}
      <small>
        Estimated from visible agents on this floor. Switch to Live agents to clear all floors.
        {owner && ' You can send room totals to the builder in this tab for 10 minutes.'}
      </small>
      {owner && (
        <Button
          type="button"
          disabled={usage.elapsed < minimumMs}
          variant="outline"
          size="sm"
          onClick={offer}
        >
          {usage.elapsed < minimumMs
            ? 'Observe ' + Math.ceil((minimumMs - usage.elapsed) / 1000) + 's more'
            : 'Review in builder'}
        </Button>
      )}
      {notice && <span role="status">{notice}</span>}
    </section>
  );
}
