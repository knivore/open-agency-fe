import { roomOutline } from '../engine/world/roomShape';
import { useId } from 'react';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import type { AssetIndex } from '../engine/world/setupCapture';
import { passage } from '../engine/world/stairs';
import type { ObservatoryMap, ObservatoryObject } from '../engine/world/layoutTypes';
import {
  observatoryAssetSourceSize,
  observatoryObjectVisibleBounds,
  swapCenteredBounds,
} from '../engine/world/objectGeometry';
import styles from './SetupLibrary.module.css';

// Work in original world pixels, then let the viewBox fit the artwork. Crop
// each texture separately so a padded monitor can't change the desk scale.
export function SetupPreview({
  parts,
  assets,
  tile = 48,
  highlight,
  existing,
  large = false,
  room,
  outline = room
    ? [
        [0, 0],
        [room.width, 0],
        [room.width, room.height],
        [0, room.height],
      ]
    : [],
  routes,
  floor,
  focusedRoom,
  entrances,
  frames,
  children,
}: {
  frames?: ReadonlyMap<string, number>;
  children?: React.ReactNode;
  parts: ObservatoryObject[];
  assets: AssetIndex;
  tile?: number;
  highlight?: string;
  existing?: ObservatoryObject[];
  large?: boolean;
  outline?: number[][];
  floor?: ObservatoryMap;
  focusedRoom?: string;
  routes?: Point[][];
  entrances?: Point[];
  room?: { x: number; y: number; width: number; height: number };
}) {
  const layers = parts
    .flatMap((o) => {
      const asset = assets.get(o.assetId);
      if (!asset) return [];
      const source = observatoryAssetSourceSize(asset);
      const local = o.render?.sourceCrop ?? { x: 0, y: 0, ...source };
      const frame = frames?.get(o.id) ?? 0;
      const columns = asset.characterSheet?.columns ?? Number.MAX_SAFE_INTEGER;
      const crop = {
        ...local,
        x: local.x + (frame % columns) * (asset.source.frameWidth ?? source.width),
        y: local.y + Math.floor(frame / columns) * (asset.source.frameHeight ?? source.height),
      };
      const box = observatoryObjectVisibleBounds(o, asset, tile);
      return [{ o, box, crop, asset, source }];
    })
    .sort((a, b) => (a.o.render?.depth ?? 18) - (b.o.render?.depth ?? 18));
  const gridId = useId();
  if (!layers.length && !room) return null;
  const left = room ? room.x * tile : Math.min(...layers.map((l) => l.box.x));
  const top = room ? room.y * tile : Math.min(...layers.map((l) => l.box.y));
  const width = room
    ? room.width * tile
    : Math.max(...layers.map((l) => l.box.x + l.box.width)) - left;
  const height = room
    ? room.height * tile
    : Math.max(...layers.map((l) => l.box.y + l.box.height)) - top;
  const pad = Math.max(8, Math.max(width, height) * 0.06);
  return (
    <svg
      aria-hidden="true"
      className={large ? styles.hero : styles.tile}
      viewBox={[left - pad, top - pad, width + pad * 2, height + pad * 2].join(' ')}
    >
      {room && (
        <g>
          <defs>
            <pattern id={gridId} width={tile} height={tile} patternUnits="userSpaceOnUse">
              <rect width={tile} height={tile} fill="#fbfdfd" stroke="#d8e4e7" strokeWidth={1.5} />
            </pattern>
          </defs>
          {floor ? (
            floor.rooms.map((r) => (
              <polygon
                key={r.id}
                points={roomOutline(r)
                  .map(([x, y]) => [(r.bounds.x + x) * tile, (r.bounds.y + y) * tile].join(','))
                  .join(' ')}
                fill={
                  passage(r) ? '#d7ece8' : r.id === focusedRoom ? '#fef0cf' : 'url(#' + gridId + ')'
                }
                stroke={r.id === focusedRoom ? '#bc6a15' : '#839eac'}
                strokeWidth={tile * (r.id === focusedRoom ? 0.28 : 0.1)}
              />
            ))
          ) : (
            <polygon
              points={outline
                .map(([x, y]) => [left + x * tile, top + y * tile].join(','))
                .join(' ')}
              fill={'url(#' + gridId + ')'}
              stroke="#8da5b4"
              strokeWidth={2}
            />
          )}
        </g>
      )}
      {layers.map(({ o, box, crop, asset, source }) => (
        <svg
          key={o.id}
          {...((o.render?.quarterTurns ?? 0) % 2 ? swapCenteredBounds(box) : box)}
          transform={
            o.render?.quarterTurns
              ? `rotate(${o.render.quarterTurns * 90} ${box.x + box.width / 2} ${box.y + box.height / 2})`
              : undefined
          }
          viewBox={[crop.x, crop.y, crop.width, crop.height].join(' ')}
          preserveAspectRatio="none"
          overflow="hidden"
          opacity={
            (focusedRoom && o.roomId !== focusedRoom) || existing?.some((part) => part.id === o.id)
              ? 0.48
              : 1
          }
        >
          {/* Retain the native sheet dimensions so the viewBox clips one
              frame instead of shrinking every animation frame into it. */}
          <image
            href={asset.source.uri}
            {...(asset.animation || asset.characterSheet ? {} : source)}
            preserveAspectRatio="none"
          />
        </svg>
      ))}
      {routes?.map((route, index) => (
        <g
          key={index}
          stroke="#078369"
          strokeWidth={tile * (floor ? 0.19 : 0.09)}
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="none"
        >
          <polyline
            points={route.map((p) => [(p.x + 0.5) * tile, (p.y + 0.5) * tile].join(',')).join(' ')}
          />
          <circle
            cx={(route[route.length - 1].x + 0.5) * tile}
            cy={(route[route.length - 1].y + 0.5) * tile}
            r={tile * 0.125}
            fill="white"
          />
        </g>
      ))}
      {floor?.stairs?.map((s) => (
        <g
          key={s.destination}
          transform={`translate(${s.x * tile} ${s.y * tile}) scale(${tile / 48})`}
        >
          <rect
            x={-2}
            y={-9}
            width={s.width * 48 + 4}
            height={60}
            rx={8}
            fill="#284b82"
            stroke="#fff"
            strokeWidth={4}
          />
          <text
            x={s.width * 24}
            y={33}
            fontSize={s.width === 2 ? 28 : 34}
            fontWeight={750}
            textAnchor="middle"
            fill="#fff"
          >
            {s.step > 0 ? '↑' : '↓'}L{s.level}
          </text>
        </g>
      ))}
      {entrances?.map(({ x, y }, index) => (
        <rect
          key={index}
          x={(x + 0.23) * tile}
          y={(y + 0.23) * tile}
          width={tile * 0.54}
          height={tile * 0.54}
          rx={tile * 0.12}
          fill="#c26916"
          stroke="white"
          strokeWidth={2}
        />
      ))}
      {children}
      {layers
        .filter((l) => l.o.id === highlight)
        .map(({ o, box }) => (
          <g key={o.id} className={styles.focus}>
            <rect
              {...box}
              rx={3}
              stroke="#078369"
              fill="#19b18b"
              fillOpacity=".16"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
    </svg>
  );
}
