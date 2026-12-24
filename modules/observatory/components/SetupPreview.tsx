import type { AssetIndex } from '../engine/world/setupCapture';
import type { ObservatoryObject } from '../engine/world/layoutTypes';
import {
  observatoryAssetSourceSize,
  observatoryObjectVisibleBounds,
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
}: {
  parts: ObservatoryObject[];
  assets: AssetIndex;
  tile?: number;
  highlight?: string;
  existing?: ObservatoryObject[];
  large?: boolean;
  room?: { x: number; y: number; width: number; height: number };
}) {
  const layers = parts
    .flatMap((o) => {
      const asset = assets.get(o.assetId);
      if (!asset) return [];
      const source = observatoryAssetSourceSize(asset);
      const crop = o.render?.sourceCrop ?? { x: 0, y: 0, ...source };
      const box = observatoryObjectVisibleBounds(o, asset, tile);
      return [{ o, box, crop, asset, source }];
    })
    .sort((a, b) => (a.o.render?.depth ?? 18) - (b.o.render?.depth ?? 18));
  if (!layers.length) return null;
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
      {layers.map(({ o, box, crop, asset, source }) => (
        <svg
          key={o.id}
          {...box}
          viewBox={[crop.x, crop.y, crop.width, crop.height].join(' ')}
          preserveAspectRatio="none"
          overflow="hidden"
          opacity={existing?.some((part) => part.id === o.id) ? 0.48 : 1}
        >
          {/* Retain the native sheet dimensions so the viewBox clips one
              frame instead of shrinking every animation frame into it. */}
          <image
            href={asset.source.uri}
            {...(asset.animation ? {} : source)}
            preserveAspectRatio="none"
          />
        </svg>
      ))}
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
