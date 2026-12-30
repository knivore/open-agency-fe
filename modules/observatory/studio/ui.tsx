import { useEffect, useState } from 'react';
import { NativeSelect } from '@/components/library/shadcn/select';
import { SetupPreview } from '../components/SetupPreview';
import type { AssetIndex } from '../engine/world/setupCapture';
import type {
  ObservatoryLayoutDocument as Layout,
  ObservatoryMap as Floor,
  ObservatoryObject as Piece,
} from '../engine/world/layoutTypes';
import type { Report, Stop } from './inspect';
import type { Shelf } from './history';
import { preview } from './preview';
import styles from './studio.module.css';

export type Model = {
  report: Report;
  index: number;
  assets: AssetIndex;
  roomId?: string;
  shelf: Shelf;
  save?: (s: Shelf) => void;
  apply?: (l: Layout, message: string) => void;
  locate?: (objectId?: string, roomId?: string) => void;
};
export const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Could not complete this action.';
export function Picker({
  title,
  value,
  options,
  onChange,
}: {
  title: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <label>
      {title}
      <NativeSelect aria-label={title} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
export function Plan({
  map,
  assets,
  tile,
  focus,
  roomId,
  paths,
  heat,
  heatUnit = 'visits',
  children,
}: {
  map: Floor;
  assets: AssetIndex;
  tile: number;
  focus?: string;
  roomId?: string;
  paths?: Stop['out'][];
  heat?: Map<string, number>;
  heatUnit?: string;
  children?: React.ReactNode;
}) {
  const peak = Math.max(1, ...(heat?.values() ?? []));
  return (
    <div className={styles.plan}>
      <SetupPreview
        large
        floor={map}
        assets={assets}
        parts={map.objects}
        tile={tile}
        room={{ x: 0, y: 0, ...map.size }}
        highlight={focus}
        focusedRoom={roomId}
        routes={paths?.filter((p) => p.length)}
      >
        {heat &&
          [...heat].map(([id, count]) => {
            const [x, y] = id.split(',').map(Number);
            return (
              <rect
                key={id}
                x={x * tile}
                y={y * tile}
                width={tile}
                height={tile}
                fill="#df641a"
                opacity={0.16 + (0.68 * count) / peak}
              >
                <title>
                  {count} {heatUnit}
                </title>
              </rect>
            );
          })}
        {children}
      </SetupPreview>
    </div>
  );
}
export function Contact({
  objects,
  assets,
  tile,
  stop,
  focus,
}: {
  objects: Piece[];
  assets: AssetIndex;
  tile: number;
  stop?: Stop;
  focus?: string;
}) {
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [empty, setEmpty] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setTime((t) => t + 100), 100);
    return () => clearInterval(timer);
  }, [playing]);
  const scene = preview(objects, assets, tile, empty ? undefined : stop, time);
  return (
    <div className={styles.stack}>
      <SetupPreview {...scene} assets={assets} tile={tile} large highlight={focus} />
      <div className={styles.line}>
        {stop?.slot && (
          <button type="button" aria-pressed={!empty} onClick={() => setEmpty(!empty)}>
            {empty ? 'Show visitor' : 'Hide visitor'}
          </button>
        )}
        <button type="button" onClick={() => setPlaying(!playing)}>
          {playing ? 'Pause preview' : 'Play preview'}
        </button>
        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            setTime((t) => t + 150);
          }}
        >
          Step
        </button>
      </div>
    </div>
  );
}
