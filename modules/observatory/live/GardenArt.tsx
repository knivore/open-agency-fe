import styles from './Campus.module.css';
import type {
  ObservatoryAssetDefinition,
  ObservatoryCharacterDirection,
} from '../engine/assets/assetRegistry';
import type { Item } from '../world-sim/grounds';
const roofs = ['#436c92', '#a95447', '#33756e', '#765d96', '#926637'];
export const buildingLabel = (index: number) =>
  index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
export function Pavilion({
  index,
  levels,
  lit,
  door,
}: {
  door: number;
  index: number;
  levels: number;
  lit: boolean;
}) {
  const base = 51,
    top = base - Math.min(3, levels) * 14 - 10;
  const roof = roofs[index % roofs.length];
  return (
    <>
      <path fill="#406a535c" d={`M-32 ${top}h66l9 9v${base - top - 2}h-66l-9-7Z`} />
      <rect x="-34" y={top + 1} width="68" height={base - top} fill="#43394b" />
      <rect x="-32" y={top + 2} width="64" height={base - top - 3} fill="#f0d7af" />
      <rect x="25" y={top + 2} width="7" height={base - top - 3} fill="#c69880" />
      {Array.from({ length: Math.min(3, levels) }, (_, i) => (
        <g key={i} transform={`translate(0 ${36 - i * 14})`}>
          <rect x="-32" width="64" height="2" fill="#b88571" />
          {[-26, -13, 0, 13, 26].map((x) =>
            !i && Math.abs(x - door * 10) < 14 ? null : (
              <g key={x} transform={`translate(${x} 4)`}>
                <rect x="-5" width="10" height="9" fill="#334356" />
                <rect x="-4" y="1" width="8" height="6" fill={lit ? '#ffce69' : '#6aa0b4'} />
                <path d="M-4 1h6L-4 7Z" fill={lit ? '#fff2bb' : '#b8e0e7'} />
                <path d="M0 1v6M-4 3h8" stroke="#345068" strokeWidth=".65" />
                <rect x="-6" y="8" width="12" height="2" fill="#fff3d8" />
              </g>
            )
          )}
        </g>
      ))}
      <path d={`M-37 ${top + 10}v-6l6-10h62l6 10v6Z`} fill="#363e56" />
      <path d={`M-35 ${top + 6}l6-10h58l6 10Z`} fill={roof} />
      <path d={`M-30 ${top - 4}h60v2h-60ZM-35 ${top + 6}h70v2h-70Z`} fill="#fff5d7" opacity=".6" />
      <g transform={`translate(0 ${top})`}>
        <path d="M-32 0h64M-34 3h68" stroke="#242d5059" strokeWidth=".6" />
        <path
          d="M-30 3v3M-25 0v3M-20 3v3M20 0v3M25 3v3M30 0v3"
          stroke="#ffffff40"
          strokeWidth=".7"
        />
        <path d="M-34 10h68v1h-68Z" fill="#493c5159" />
      </g>
      <rect x="-15" y={top - 2} width="30" height="8" fill="#353e55" />
      <text x="0" y={top + 4} fontWeight="bold" textAnchor="middle" fontSize="6" fill="#fff7e4">
        {buildingLabel(index)} · {levels}F
      </text>
      <g transform={`translate(${door * 10} 0)`}>
        <rect x="-8" y="38" width="16" height="12" fill={roof} />
        <path d="M-7 51V38H7V51Z" fill="#313c4e" />
        <path d="M-5 49V40H-1V49ZM1 49V40H5V49Z" fill="#89c4bb" />
        <path d="M-4 41h2l-3 4v-2ZM2 41h3l-4 5v-3Z" fill="#d1f2e6" />
        <path d="M-2 45v1M2 45v1" stroke="#f8dc87" strokeWidth=".7" />
        <rect x="-10" y="35" width="20" height="5" fill={roof} />
        {[-8, -2, 4].map((x) => (
          <rect key={x} x={x} y="35" width="3" height="5" fill="#fff8dc" />
        ))}
        <path d="M-9 53h18v2h-18Zm-2 3h22v2h-22Z" fill="#9d8871" />
      </g>
    </>
  );
}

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
} as const satisfies Record<Prop | 'fir' | 'shrub', readonly [number, number, number]>;

export function Amenity({
  item,
  lit,
  compact,
  inUse,
}: {
  item: Item;
  lit: boolean;
  compact: boolean;
  inUse: boolean;
}) {
  const { kind, x, y } = item;
  if (kind === 'path') return null;
  // Vary plantings deterministically without adding new kinds to saved layouts.
  const alternate = (x + Math.floor(y / 2)) % 3 === 0;
  const sprite =
    alternate && kind === 'tree' ? 'fir' : alternate && kind === 'flowers' ? 'shrub' : kind;
  const [w, h, preferred] = sprites[sprite];
  const width = Math.min(preferred, compact ? 10 : preferred, ((y * 10 + 9.5) * w) / h);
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
      {kind === 'lamp' && lit && (
        <g transform={`translate(0 ${top + height * 0.27})`}>
          <circle r="6.6" fill="#ffde6c48" />
          <circle r="3.7" fill="#ffde6c70" />
          <circle r="1.6" fill="#fff7bc" />
        </g>
      )}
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
