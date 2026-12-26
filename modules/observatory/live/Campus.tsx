import { useId } from 'react';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { sites } from '../generation/campus';
import { outdoorMs, type Trip } from './floorTravel';
import { Weather } from './Atmosphere';
import type { skyAt } from './environment';
import styles from './Campus.module.css';
import { Button } from '@/components/library/shadcn/button';

type Props = {
  maps: ObservatoryMap[];
  current?: string;
  onEnter?: (id: string) => void;
  sky?: ReturnType<typeof skyAt>;
  trips?: Trip[];
  elapsed?: number;
};
const roofs = ['#436c92', '#a95447', '#33756e', '#765d96', '#926637'];
function Pavilion({ index, levels, lit }: { index: number; levels: number; lit: boolean }) {
  const base = 51,
    top = base - Math.min(3, levels) * 14 - 10;
  const roof = roofs[index % roofs.length];
  return (
    <>
      <path fill="#406a535c" d={`M-32 ${top}h68l18 14v${base - top - 2}h-73l-13-10Z`} />
      <rect x="-34" y={top + 1} width="68" height={base - top} fill="#43394b" />
      <rect x="-32" y={top + 2} width="64" height={base - top - 3} fill="#f0d7af" />
      <rect x="25" y={top + 2} width="7" height={base - top - 3} fill="#c69880" />
      {Array.from({ length: Math.min(3, levels) }, (_, i) => (
        <g key={i} transform={`translate(0 ${36 - i * 14})`}>
          <rect x="-32" width="64" height="2" fill="#b88571" />
          {[-26, -13, 0, 13, 26].map((x) =>
            !i && !x ? null : (
              <g key={x} transform={`translate(${x} 4)`}>
                <rect x="-5" width="10" height="9" fill="#334356" />
                <rect x="-4" y="1" width="8" height="6" fill={lit ? '#ffce69' : '#6aa0b4'} />
                <path d="M-4 1h6L-4 7Z" fill={lit ? '#fff2bb' : '#b8e0e7'} />
                <rect x="-6" y="8" width="12" height="2" fill="#fff3d8" />
              </g>
            )
          )}
        </g>
      ))}
      <path d={`M-37 ${top + 10}v-6l6-10h62l6 10v6Z`} fill="#363e56" />
      <path d={`M-35 ${top + 6}l6-10h58l6 10Z`} fill={roof} />
      <path d={`M-30 ${top - 4}h60v2h-60ZM-35 ${top + 6}h70v2h-70Z`} fill="#fff5d7" opacity=".6" />
      <rect x="-15" y={top - 2} width="30" height="8" fill="#353e55" />
      <text x="0" y={top + 4} fontWeight="bold" textAnchor="middle" fontSize="6" fill="#fff7e4">
        {String.fromCharCode(65 + index)} · {levels}F
      </text>
      <path d="M-7 51V38H7V51Z" fill="#313c4e" />
      <path d="M-5 49V40H-1V49ZM1 49V40H5V49Z" fill="#89c4bb" />
      <rect x="-10" y="35" width="20" height="5" fill={roof} />
      {[-8, -2, 4].map((x) => (
        <rect key={x} x={x} y="35" width="3" height="5" fill="#fff8dc" />
      ))}
      <path d="M-9 53h18v2h-18Zm-2 3h22v2h-22Z" fill="#9d8871" />
    </>
  );
}

export function Campus({ maps, current, onEnter, sky, trips = [], elapsed = 0 }: Props) {
  const places = sites(maps);
  const prefix = useId().replaceAll(':', '');
  const width = places.length * 145;
  const active = places.findIndex((site) => site.floors.some((f) => f.id === current));
  const night = sky?.period === 'night';
  const x = (i: number) => 72 + i * 145;
  const walkers = trips.flatMap((trip) => {
    if (trip.outsideSince === undefined) return [];
    const path = trip.phase === 'leaving' ? trip.route.outward : trip.route.inward;
    const leg = path[trip.leg ?? 0];
    if (!leg?.depart.outdoor) return [];
    const from = places.findIndex((s) => s.floors.some((f) => f.id === leg.map.id));
    if (from < 0) return [];
    return [
      {
        id: trip.route.id,
        from,
        step: leg.depart.step,
        progress: Math.min(1, (elapsed - trip.outsideSince) / outdoorMs),
      },
    ];
  });
  const follow = (i: number) => onEnter?.(places[i].floors[0].id);
  return (
    <section className={styles.panel} aria-label={onEnter ? 'Campus grounds' : 'Campus preview'}>
      <div className={styles.title}>
        <strong>{onEnter ? 'Campus' : 'Campus preview'}</strong>
        <span>
          {places.length} {places.length === 1 ? 'building' : 'buildings'} · {maps.length} levels
          {onEnter ? ' · ' + walkers.length + ' outside' : ''}
        </span>
      </div>
      <div className={styles.scene}>
        <svg
          viewBox={`0 -12 ${width} 116`}
          role="img"
          aria-label="Buildings connected by a garden path"
          shapeRendering="crispEdges"
          style={night ? { filter: 'saturate(.8) brightness(.85)' } : undefined}
        >
          <defs>
            <pattern id={prefix + 'grass'} width="27" height="18" patternUnits="userSpaceOnUse">
              <rect width="27" height="18" fill="#95c783" />
              <path d="M6 6h3v2H6ZM20 13h5v1h-5Z" fill="#80b876" />
              <path d="M8 4h1v2H8ZM16 10h2v1h-2Z" fill="#c4e298" />
            </pattern>
            <g id={prefix + 'tree'}>
              <ellipse cx="3" cy="1" rx="11" ry="4" fill="#43644866" />
              <path d="M-2 1v-13h5V1Z" fill="#80573e" />
              <path d="M-9-6v-11h3v-6h12v6h4v11H7v2H-6v-2Z" fill="#27594c" />
              <path d="M-8-8v-9h4v-6h9v7h2v6H1v2Z" fill="#41966b" />
              <path d="M-8-13v-4h4v-6h7v5h-4v5Z" fill="#8dcc64" />
            </g>
            <g id={prefix + 'bench'}>
              <path d="M-10 0H10V5H-10Z" fill="#83533c" />
              <rect x="-10" y="1" width="20" height="2" fill="#f7b473" />
              <path d="M-8 5h2v3h-2Zm14 0h2v3H6Z" fill="#364259" />
            </g>
          </defs>
          <rect y="-12" width={width} height="116" fill={`url(#${prefix}grass)`} />
          <path d={`M0 73H${width}`} stroke="#a89e78" strokeWidth="17" />
          <path d={`M0 72H${width}`} stroke="#eed6aa" strokeWidth="15" />
          {places.map(({ name, floors }, i) => (
            <g key={floors[0].id} transform={`translate(${x(i)} 0)`}>
              <path d="M-10 69V50H10V69Z" fill="#eed6aa" />
              <path d="M-70 76h138" stroke="#d5bc8d" strokeDasharray="2 9" />
              {[-1, 1].map((side) => (
                <g key={side}>
                  <use href={'#' + prefix + 'tree'} x={side * 54} y={20 + (i % 2) * 10} />
                  <use href={'#' + prefix + 'tree'} x={side * 47} y="53" />
                  <use href={'#' + prefix + 'bench'} x={side * 32} y="56" />
                  <path d={`M${side * 16} 66v-11`} stroke="#415364" strokeWidth="2" />
                  <rect
                    x={side * 16 - 2}
                    y="52"
                    width="4"
                    height="6"
                    fill="#ffeb92"
                    stroke="#495567"
                  />
                  {night && <circle cx={side * 16} cy="55" r="10" fill="#ffe5a455" />}
                  <use href={'#' + prefix + 'tree'} x={side * 61} y="103" />
                </g>
              ))}
              {i % 2 ? (
                <>
                  <ellipse cx="2" cy="96" rx="34" ry="11" fill="#599b86" />
                  <ellipse cx="2" cy="95" rx="31" ry="9" fill="#7fcada" />
                  <path d="M-15 92H2m6 5h10" stroke="#d8fff3" strokeWidth="2" />
                </>
              ) : (
                <>
                  {[-30, 0, 30].map((v) => (
                    <g key={v}>
                      <rect x={v - 12} y="89" width="24" height="8" fill="#4b925f" />
                      <path
                        d={`M${v - 10} 92h20`}
                        stroke="#ffdb85"
                        strokeDasharray="3 3"
                        strokeWidth="3"
                      />
                      <path
                        d={`M${v - 7} 94h16`}
                        stroke="#ff9182"
                        strokeDasharray="3 4"
                        strokeWidth="3"
                      />
                    </g>
                  ))}
                </>
              )}
              <g className={onEnter ? styles.enter : undefined} onClick={() => follow(i)}>
                <title>{name}</title>
                <Pavilion levels={floors.length} index={i} lit={night || sky?.period === 'dusk'} />
              </g>
              {active === i && <path d="M-5 60H5L0 65Z" fill="#145d57" />}
            </g>
          ))}
          {walkers.map(({ id, from, step, progress }, i) => {
            const lane = step === 1 ? 70 : 77;
            const py =
              progress < 0.1
                ? 55 + (lane - 55) * progress * 10
                : progress > 0.9
                  ? lane + (55 - lane) * (progress - 0.9) * 10
                  : lane;
            return (
              <g
                key={id}
                className={styles.walker}
                style={{
                  transform:
                    'translate(' +
                    (x(from) +
                      step * 145 * Math.min(1, Math.max(0, (progress - 0.1) / 0.8)) +
                      (i % 3) * 2) +
                    'px,' +
                    py +
                    'px)',
                }}
              >
                <ellipse rx="4" ry="1.6" fill="#57473c66" />
                <rect x="-2" y="-6" width="4" height="6" fill="#36485c" />
                <rect x="-3" y="-8" width="6" height="5" fill={roofs[(i + 2) % 5]} />
                <rect x="-3" y="-13" width="6" height="6" fill="#ffca96" />
                <path d="M-3-10v-4H3v3H0v1Z" fill="#543c3b" />
              </g>
            );
          })}
        </svg>
        {sky && <Weather sky={sky} outside />}
      </div>
      <div className={styles.list}>
        {places.map(({ name, floors }, i) => {
          const label = (
            <>
              {String.fromCharCode(65 + i)} · {name}
            </>
          );
          return onEnter ? (
            <Button
              key={floors[0].id}
              variant="outline"
              size="sm"
              aria-label={'Enter ' + name}
              aria-pressed={active === i}
              onClick={() => follow(i)}
            >
              {label}
            </Button>
          ) : (
            <span key={floors[0].id}>{label}</span>
          );
        })}
      </div>
    </section>
  );
}
