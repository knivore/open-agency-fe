import { LightPixels } from './Atmosphere';
import styles from './Campus.module.css';
import type {
  ObservatoryAssetDefinition,
  ObservatoryCharacterDirection,
} from '../engine/assets/assetRegistry';
import type { Facade } from './Pavilion';
import type { Item } from '../world-sim/grounds';
const roofs = ['#436c92', '#a95447', '#33756e', '#765d96', '#926637'];
type Prop = Exclude<Item['kind'], 'path'>;
// Source pixels preserve aspect ratio. Preferred width is in map units (10 per tile).
const sprites = {
  tree: [95, 96, 18],
  fir: [67, 96, 14],
  lamp: [36, 96, 5.7],
  flowers: [96, 59, 10],
  shrub: [96, 81, 10],
  bench: [96, 62, 11.5],
  picnic: [96, 60, 12],
  shelter: [83, 96, 14],
  fountain: [96, 76, 14],
  cafeteria: [96, 94, 13.5],
  gym: [96, 69, 12],
  games: [96, 67, 13],
  blossom: [96, 94, 18],
  maple: [96, 90, 17],
  cypress: [40, 96, 7.6],
  spruce: [80, 96, 16],
  'iron-bench': [96, 74, 11.5],
  parasol: [90, 96, 13],
  pergola: [96, 84, 14],
  lanterns: [72, 96, 10],
  'coffee-cart': [96, 94, 13.5],
  lotus: [96, 76, 14],
  hydrangea: [96, 76, 10],
  sunflowers: [96, 66, 10],
} as const satisfies Record<string, readonly [number, number, number]>;
type Sprite = keyof typeof sprites;
const trees = ['tree', 'fir', 'maple', 'blossom', 'cypress'] as const;
const beds = ['flowers', 'sunflowers', 'hydrangea', 'shrub'] as const;

// Select art from stable coordinates. The simulation still sees the original kind and tile.
function variant(kind: Prop, x: number, y: number, snow: boolean, facade: Facade): Sprite {
  const seed = x * 3 + y * 7 + Math.floor(x / 3);

  switch (kind) {
    case 'tree':
      return snow ? 'spruce' : trees[seed % trees.length];
    case 'flowers':
      return beds[seed % beds.length];
    case 'picnic':
      return !snow && (x + y) % 3 !== 0 ? 'parasol' : 'picnic';
    case 'bench':
      return (x + y) % 2 ? 'iron-bench' : 'bench';
    case 'lamp':
      return (x + y) % 3 === 1 ? 'lanterns' : 'lamp';
    case 'fountain':
      return (x + y) % 2 ? 'lotus' : 'fountain';
    case 'shelter':
      return y % 3 === 0 || (x + y) % 4 === 1 ? 'pergola' : 'shelter';
    case 'cafeteria':
      return snow || facade === 'terrace' ? 'coffee-cart' : 'cafeteria';
    default:
      return kind;
  }
}

export function Amenity({
  snow,
  facade,
  item,
  lit,
  compact,
  inUse,
}: {
  snow: boolean;
  facade: Facade;
  item: Item;
  lit: boolean;
  compact: boolean;
  inUse: boolean;
}) {
  const { kind, x, y } = item;
  if (kind === 'path') return null;
  const sprite = variant(kind, x, y, snow, facade);
  const [w, h, preferred] = sprites[sprite];
  const width = Math.min(compact ? Math.min(10, preferred) : preferred, ((y * 10 + 9.5) * w) / h);
  const height = (width * h) / w;
  const top = 4.5 - height;
  return (
    <>
      <ellipse cy="3.5" rx={width * (kind === 'tree' ? 0.32 : 0.46)} ry="1.15" fill="#36543f59" />
      <image
        href={'/observatory-assets/garden/' + sprite + '.png'}
        x={-width / 2}
        y={top}
        width={width}
        height={height}
        style={{ imageRendering: 'pixelated' }}
      />
      {kind === 'lamp' &&
        (sprite === 'lanterns' ? [-0.3, 0.3] : [0]).map((offset) => (
          <g
            key={offset}
            transform={`translate(${width * offset} ${top + height * 0.27}) scale(${sprite === 'lanterns' ? 0.32 : 0.43})`}
          >
            <LightPixels lit={lit} />
          </g>
        ))}
      {kind === 'fountain' && y > 0 && (
        <g transform={`translate(0 ${top + height * 0.11})`}>
          <path
            className={styles.water}
            d="M0 0v-3.5M0 -.4l-1.3-2h-1M0 -.4l1.3-2h1"
            stroke="#ceffff"
            strokeWidth=".55"
            fill="none"
          />
        </g>
      )}
      {kind === 'cafeteria' && inUse && (
        <g transform={`translate(2 ${top})`}>
          <path
            className={styles.steam}
            d="M-2 0v-1h-1v-2M1 0v-2h1v-2"
            stroke="#fff9df"
            strokeWidth=".7"
            fill="none"
          />
        </g>
      )}
      {kind === 'games' && inUse && (
        <circle
          className={styles.ball}
          cx="3"
          cy={top}
          r=".72"
          fill="white"
          stroke="#375068"
          strokeWidth=".24"
        />
      )}
      {kind === 'gym' && inUse && (
        <g transform={`translate(0 ${top - 1.3})`}>
          <g className={styles.weights}>
            <path d="M-4 0h8" stroke="#384861" />
            <path d="M-2.5 -1.2v2.4M2.5 -1.2v2.4" stroke="#253149" strokeWidth="1.6" />
          </g>
        </g>
      )}
    </>
  );
}

type WalkerProps = {
  color: number;
  active: boolean;
  face?: ObservatoryCharacterDirection;
  asset?: ObservatoryAssetDefinition;
  walking?: ObservatoryCharacterDirection;
};
export function Walker({ asset, walking, ...props }: WalkerProps) {
  const columns = asset?.characterSheet?.columns;
  const width = asset?.source.frameWidth;
  const height = asset?.source.frameHeight;
  if (!asset || !columns || !width || !height) return <Placeholder {...props} />;
  const direction = walking ?? props.face ?? 'down';
  const action = asset.characterActions?.find(
    (a) => a.action === (walking ? 'walk' : 'face') && a.direction === direction
  );
  const frame = action?.startFrame ?? asset.frame ?? 0;
  // Only step through a contiguous strip. Other sheets keep the first usable pose.
  const frames =
    walking && action && Math.floor(action.endFrame / columns) === Math.floor(frame / columns)
      ? action.frameCount
      : 1;
  const strip =
    frames > 1
      ? {
          '--stride': -frames * width + 'px',
          animationDuration: frames / (action?.frameRate || 8) + 's',
          animationTimingFunction: 'steps(' + frames + ')',
        }
      : undefined;
  return (
    <>
      <ellipse rx="3" ry="1" fill="#42382f52" />
      <svg
        x="-4"
        y="-15.2"
        width="8"
        height="16"
        viewBox={[
          (frame % columns) * width,
          Math.floor(frame / columns) * height,
          width,
          height,
        ].join(' ')}
        overflow="hidden"
      >
        <image
          href={asset.source.uri}
          className={strip ? styles.walkCycle : undefined}
          style={{ ...strip, imageRendering: 'pixelated' }}
        />
      </svg>
      {props.active && (
        <path d="M-2.3 -16H2.3L0 -13.5Z" fill="#fffab2" stroke="#324c59" strokeWidth=".55" />
      )}
    </>
  );
}

function Placeholder({
  color,
  active,
  face,
}: {
  color: number;
  active: boolean;
  face?: ObservatoryCharacterDirection;
}) {
  return (
    <g transform={face === 'left' ? 'scale(-.72 .72)' : 'scale(.72)'}>
      <ellipse rx="4" ry="1.6" fill="#57473c66" />
      <path d="M-2 0v-6h4V0Z" fill="#36485c" />
      <rect x="-3" y="-8" width="6" height="6" fill={roofs[color % 5]} />
      <rect x="-3" y="-13" width="6" height="6" fill="#ffca96" />
      <path d="M-3-10v-4H3v3H0v1Z" fill="#543c3b" />
      {(face === 'left' || face === 'right') && (
        <>
          <path d="M1 -10h1v1H1Z" fill="#42313e" />
          <path d="M2 -8h1v1H2Z" fill="#a56249" />
        </>
      )}
      {active && <path d="M-4 -18H4L0 -14Z" fill="#fffab2" stroke="#324c59" />}
    </g>
  );
}
