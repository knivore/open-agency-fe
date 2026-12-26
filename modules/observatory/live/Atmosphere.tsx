import { useMemo, useSyncExternalStore } from 'react';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import type { skyAt } from './environment';
import styles from './Atmosphere.module.css';

type Sky = ReturnType<typeof skyAt>;
export function Weather({ sky, outside = false }: { sky: Sky; outside?: boolean }) {
  const { period, weather, warmth, darkness } = sky;
  return (
    <div
      aria-hidden="true"
      className={styles.sky}
      data-period={period}
      data-weather={weather}
      data-outside={outside || undefined}
    >
      <div className={styles.twilight} style={{ opacity: darkness }} />
      {warmth > 0 && (
        <div
          className={styles.sun}
          style={{ opacity: warmth, transform: period === 'dawn' ? 'scaleX(-1)' : undefined }}
        />
      )}
      {weather !== 'clear' && <div className={styles.front} />}
    </div>
  );
}
export function Lamps({
  camera,
  floor,
  darkness,
}: {
  camera: LiveCamera;
  floor: ObservatoryMap;
  darkness: number;
}) {
  const view = useSyncExternalStore(camera.subscribe, camera.overview);
  const lights = useMemo(
    () => floor.objects.filter((o) => /lamp|lantern|candle|torch/.test(o.assetId)).slice(0, 80),
    [floor]
  );
  if (!view) return null;
  // Use the camera's sampled grid rectangle so lamps stay fixed to their
  // furniture through room focus, floor switches and letterboxing.
  return (
    <div className={styles.lamps} aria-hidden="true" style={{ opacity: darkness }}>
      {lights.map((o) => {
        const x = o.position.x + (o.size?.width ?? 1) / 2;
        const y = o.position.y + 0.35;
        if (Math.abs(x - view.x) > view.width / 2 + 3 || Math.abs(y - view.y) > view.height / 2 + 3)
          return null;
        return (
          <span
            key={o.id}
            style={{
              left: (0.5 + (x - view.x) / view.width) * 100 + '%',
              top: (0.5 + (y - view.y) / view.height) * 100 + '%',
              width: 520 / view.width + '%',
            }}
          />
        );
      })}
    </div>
  );
}
