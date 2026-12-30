import { passage, flightAt } from '../engine/world/stairs';
import { useMemo, useSyncExternalStore } from 'react';
import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { observatoryObjectVisibleBounds } from '../engine/world/objectGeometry';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import type { skyAt } from './environment';
import { onScreen } from './officeDisplays';
import styles from './Atmosphere.module.css';

export function Weather({ sky }: { sky: ReturnType<typeof skyAt> }) {
  const { period, weather, darkness, warmth } = sky;
  return (
    <div
      className={styles.sky}
      aria-hidden="true"
      data-outside
      data-weather={weather}
      data-period={period}
    >
      <div className={styles.twilight} style={{ opacity: darkness }} />
      {warmth > 0 && (
        <div
          className={styles.sun}
          style={{
            opacity: warmth,
            transform: period === 'dawn' ? 'scaleX(-1)' : undefined,
          }}
        />
      )}
      {weather !== 'clear' && <div className={styles.front} />}
    </div>
  );
}

// Reuse the same stepped halo indoors and on garden lanterns. The artwork
// underneath stays at its original scale and supplies the shade and stem.
export function LightPixels({ lit }: { lit: boolean }) {
  return (
    <g shapeRendering="crispEdges" data-lit={lit} className={styles.glow}>
      <path
        fill="#ffbd4e"
        opacity=".09"
        d="M-6 -15H6V-13H9V-11H11V-9H13V-6H15V6H13V9H11V11H9V13H6V15H-6V13H-9V11H-11V9H-13V6H-15V-6H-13V-9H-11V-11H-9V-13H-6Z"
      />
      <path
        fill="#ffcc6a"
        opacity=".16"
        d="M-4 -11H4V-10H6V-8H8V-6H10V-4H11V4H10V6H8V8H6V10H4V11H-4V10H-6V8H-8V6H-10V4H-11V-4H-10V-6H-8V-8H-6V-10H-4Z"
      />
      <path
        fill="#ffe387"
        opacity=".27"
        d="M-3 -7H3V-6H5V-5H6V-3H7V3H6V5H5V6H3V7H-3V6H-5V5H-6V3H-7V-3H-6V-5H-5V-6H-3Z"
      />
      <path fill="#ffeb91" d="M-2 -3H2V-2H3V2H2V3H-2V2H-3V-2H-2Z" />
      <rect x="-2" y="-2" width="4" height="4" fill="#ffffdf" />
    </g>
  );
}

export function lampFixtures(
  floor: ObservatoryMap,
  assets: ReadonlyMap<string, ObservatoryAssetDefinition>,
  tile: number
) {
  const lamps = [];
  for (const o of floor.objects) {
    if (!/lamp|lantern|candle|torch/.test(o.assetId)) continue;
    const bounds = observatoryObjectVisibleBounds(
      o,
      assets.get(o.assetId),
      tile
    );
    const turns = o.render?.quarterTurns ?? 0;
    const w = turns % 2 ? bounds.height : bounds.width;
    const h = turns % 2 ? bounds.width : bounds.height;
    // Art is cropped, offset from its tile and sometimes rotated in the builder.
    // Anchor the light to the bulb, not the object's footprint on the floor.
    const arm = o.assetId.includes('anglepoise');
    let dx = arm ? (o.assetId.includes('-left-') ? 0.25 : -0.25) * w : 0;
    let dy =
      (arm ? 0.32 : o.assetId.includes('cream-floor-lamp') ? 0.33 : 0.2) * h -
      h / 2;
    for (let i = 0; i < turns; i++) [dx, dy] = [-dy, dx];
    const room = floor.rooms.find((r) => r.id === o.roomId)?.name ?? floor.name;
    lamps.push({
      id: o.id,
      parent: o.runtime?.targetObjectId,
      label:
        room +
        ' · ' +
        (o.runtime?.targetObjectId ? 'Desk lamp' : 'Lamp') +
        ' ' +
        (lamps.length + 1),
      x: (bounds.x + bounds.width / 2 + dx) / tile,
      y: (bounds.y + bounds.height / 2 + dy) / tile,
      size: Math.min(2.85, Math.max(0.85, (w / tile) * (arm ? 2.65 : 3.4))),
    });
  }
  return lamps;
}

export function Lamps({
  camera,
  floorId,
  lamps,
  working,
  power,
  overrides,
  toggle,
}: {
  camera: LiveCamera;
  floorId: string;
  lamps: ReturnType<typeof lampFixtures>;
  power?: boolean;
  working: ReadonlySet<string | undefined>;
  overrides: ReadonlyMap<string, boolean>;
  toggle: (id: string, on: boolean) => void;
}) {
  const view = useSyncExternalStore(camera.subscribe, camera.overview);
  if (!view) return null;
  return (
    <div className={styles.lamps}>
      {lamps.map((lamp) => {
        const { left, top } = onScreen(lamp, view);
        if (left < 0 || left > 100 || top < 0 || top > 100) return null;
        const id = floorId + '/' + lamp.id;
        const manual = overrides.get(id);
        const on =
          manual ?? power ?? (!!lamp.parent && working.has(lamp.parent));
        return (
          <button
            type="button"
            key={id}
            data-lamp={lamp.id}
            aria-label={lamp.label}
            aria-pressed={on}
            title={
              lamp.label +
              ' · ' +
              (on ? 'On' : 'Off') +
              (manual === undefined && power === undefined ? ' · Auto' : '')
            }
            style={{
              left: left + '%',
              top: top + '%',
              width: (25 * lamp.size) / view.width + '%',
            }}
            onClick={() => toggle(id, !on)}
          >
            <svg viewBox="-16 -16 32 32" aria-hidden="true">
              <LightPixels lit={on} />
              {!on && (
                <path
                  fill="#ffe39b"
                  shapeRendering="crispEdges"
                  d="M-1 -1h2v2h-2z"
                />
              )}
            </svg>
          </button>
        );
      })}
    </div>
  );
}
// Look for a clear bay on an outside corridor wall before using a room in
// custom layouts. The door is a camera target, never a new routing obstacle.
function exitPosition(
  floor: ObservatoryMap,
  assets: ReadonlyMap<string, ObservatoryAssetDefinition>,
  tile: number
) {
  const art = floor.objects.map((o) =>
    observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile)
  );
  const rooms = [...floor.rooms].sort(
    (a, b) => Number(passage(b)) - Number(passage(a)) || a.bounds.x - b.bounds.x
  );
  for (const { bounds: room } of rooms) {
    const { x, y, width, height } = room;
    if (width < 1 || height < 2) continue;
    for (const column of [x, x + width - 1]) {
      for (let row = y; row <= y + height - 2; row++) {
        if (flightAt(floor.stairs ?? [], { x: column + 0.5, y: row + 1 }, 1))
          continue;
        if (
          art.some(
            (b) =>
              b.x < (column + 1) * tile &&
              b.x + b.width > column * tile &&
              b.y < (row + 1.85) * tile &&
              b.y + b.height > (row + 0.15) * tile
          )
        )
          continue;
        // Leave the lower edge of short corridors free for room names.
        return { x: column + 0.5, y: row + (height === 2 ? 0.84 : 1) };
      }
    }
  }
  const first = rooms[0]?.bounds;
  return { x: (first?.x ?? 0) + 0.5, y: (first?.y ?? 0) + 1 };
}

export function GardenExit({
  camera,
  floor,
  assets,
  tile,
  onExit,
}: {
  camera: LiveCamera;
  floor: ObservatoryMap;
  assets: ReadonlyMap<string, ObservatoryAssetDefinition>;
  tile: number;
  onExit: () => void;
}) {
  const view = useSyncExternalStore(camera.subscribe, camera.overview);
  const point = useMemo(
    () => exitPosition(floor, assets, tile),
    [floor, assets, tile]
  );
  if (!view) return null;
  const { left, top } = onScreen(point, view);
  if (left < 0 || top < 0 || left > 100 || top > 100) return null;
  return (
    <button
      type="button"
      aria-label="Exit to garden"
      title="Exit to garden"
      className={styles.exit}
      onClick={onExit}
      style={{
        left: left + '%',
        top: top + '%',
        width: 84 / view.width + '%',
      }}
    >
      <svg viewBox="0 0 18 30" shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#343749" d="M1 5H17V28H18V30H0V28H1Z" />
        <path fill="#c0ccc9" d="M2 6H16V28H2Z" />
        <path fill="#646681" d="M3 7H16V28H3Z" />
        <path fill="#293446" d="M4 8H15V28H4Z" />
        <g className={styles.leaf}>
          <path fill="#307275" d="M4 8H14V28H4Z" />
          <path fill="#54a699" d="M4 8H14V9H5V27H4Z" />
          <path fill="#20394c" d="M5 10H13V19H5Z" />
          <path fill="#94d2d6" d="M6 11H12V18H6Z" />
          <path
            fill="#e0fded"
            d="M6 11H10V12H9V13H8V14H7V15H6ZM10 17H11V16H12V18H10Z"
          />
          <path fill="#293446" d="M11 19H14V23H11Z" />
          <path fill="#ffd580" d="M10 20H13V21H10Z" />
          <path fill="#285463" d="M6 24H11V25H6ZM6 26H11V27H6Z" />
        </g>
        <path fill="#ced5c7" d="M1 28H17V29H1Z" />
        <path fill="#153e42" d="M0 0H18V8H0Z" />
        <path fill="#137654" d="M1 1H17V7H1Z" />
        <path
          fill="#edffd8"
          d="M2 1H5V2H3V3H5V4H3V5H5V6H2ZM6 1H7V3H6ZM8 1H9V3H8ZM7 3H8V4H7ZM6 4H7V6H6ZM8 4H9V6H8ZM10 1H11V6H10ZM12 1H16V2H15V6H14V2H12Z"
        />
        <path
          className={styles.spark}
          fill="#ffefa3"
          d="M16 5H17V7H19V8H17V10H16V8H14V7H16Z"
        />
      </svg>
    </button>
  );
}
