import { memo, useId } from 'react';

// One stable path per layer, independent of event counts, camera updates and playback.
// Small round strokes give us thousands of stars without per-star DOM or frame loops.
function dust(count: number, arm = false) {
  let seed = count;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: count }, () => {
    const d = Math.pow(random(), 0.88) + 0.02;
    const spread = 0.028 + 0.116 * d;
    const angle =
      0.8 +
      1.59 * Math.log(0.12 + 2.2 * d) +
      1.5 * d +
      ((random() + random() + random() - 1.5) * spread) / Math.max(0.18, d);
    const radius = 100 * (d + (random() - 0.5) * spread * 0.8);
    const x = arm ? Math.cos(angle) * radius : random() * 1200;
    const y = arm ? Math.sin(angle) * radius : random() * 720;
    return 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'h.01';
  }).join('');
}

const nearStars = dust(175);
const farStars = dust(860);
const vapor = dust(440, true);
const armDust = dust(1320, true);
const brightStars = dust(112, true);

export const SpiralGalaxy = memo(function SpiralGalaxy({ variant = 0 }: { variant?: number }) {
  const id = useId();
  const arms = [3, 2, 3, 2, 4, 3][variant % 6];
  return (
    <g
      transform={
        'rotate(' + ((variant * 49) % 180) + ') scale(1 ' + (variant % 3 === 1 ? -1 : 1) + ')'
      }
      aria-hidden="true"
      pointerEvents="none"
      fill="none"
      strokeLinecap="round"
    >
      <defs>
        <radialGradient id={id}>
          <stop stopColor="white" stopOpacity=".95" />
          <stop offset=".17" stopColor="currentColor" stopOpacity=".26" />
          <stop offset=".54" stopColor="currentColor" stopOpacity=".08" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + '-fade'} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="105">
          <stop offset=".65" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <g id={id + '-arm'} stroke={'url(#' + id + '-fade)'}>
          <path d={vapor} strokeWidth="11" opacity=".04" />
          <path d={vapor} strokeWidth="4" opacity=".09" />
          <path d={armDust} strokeWidth=".83" opacity=".63" />
          <path d={brightStars} strokeWidth="1.35" opacity=".8" />
          <path d={brightStars} stroke="white" strokeWidth=".82" opacity=".76" />
        </g>
      </defs>
      <circle r="119" fill={'url(#' + id + ')'} />
      {Array.from({ length: arms }, (_, i) => (360 * i) / arms).map((angle) => (
        <use key={angle} href={'#' + id + '-arm'} transform={'rotate(' + angle + ')'} />
      ))}
    </g>
  );
});

const day =
  'radial-gradient(ellipse at 13% 80%, #bcdfe549, transparent 49%),radial-gradient(ellipse at 82% 16%, #cecdf747, transparent 52%),#f8f7f2';
const night =
  'radial-gradient(ellipse at 15% 75%, #16435877, transparent 54%),radial-gradient(ellipse at 85% 25%, #322c657a, transparent 57%),#081929';

export const ConstellationSky = memo(function ConstellationSky({
  theme,
  map = false,
}: {
  theme: 'light' | 'dark';
  map?: boolean;
}) {
  const light = theme === 'light';
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1200 720"
      preserveAspectRatio="xMidYMid slice"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: map ? -1 : undefined,
        background: light ? day : night,
        color: light ? '#4c5695' : '#d6e7ff',
      }}
    >
      <g
        transform="translate(600 360) rotate(-23)"
        fill="none"
        stroke="currentColor"
        opacity=".085"
      >
        {[190, 320, 450, 580, 710].map((r) => (
          <ellipse key={r} rx={r} ry={r * 0.56} />
        ))}
      </g>
      <g stroke="currentColor" strokeLinecap="round">
        <path d={farStars} strokeWidth="1.15" opacity=".29" />
        <path d={nearStars} strokeWidth="1.7" opacity=".43" />
      </g>
      {[
        [75, 212],
        [236, 82],
        [374, 551],
        [456, 188],
        [650, 634],
        [842, 363],
        [875, 133],
        [1043, 587],
        [1128, 224],
        [114, 455],
        [565, 323],
        [975, 489],
      ].map(([x, y]) => (
        <path
          key={x}
          transform={'translate(' + x + ' ' + y + ') scale(' + (0.48 + (x % 6) * 0.09) + ')'}
          fill="currentColor"
          opacity=".7"
          d="M0 -7 Q.6 -.7 5 0 Q.6 .7 0 7 Q-.6 .7 -5 0 Q-.6 -.7 0 -7"
        />
      ))}
      {!map && (
        <g
          transform="translate(600 345) rotate(-22) scale(5.6 2.45)"
          color={light ? '#6d65c5' : '#869af0'}
          opacity={light ? 0.14 : 0.23}
        >
          <SpiralGalaxy />
        </g>
      )}
    </svg>
  );
});
