import { useEffect, useMemo, useRef, useState } from 'react';
import { isGate, pointName, type ActivityGroup, type ActivityLink } from './activityLinks';
import { ConstellationSky, SpiralGalaxy } from '@/modules/sigma-graph/ConstellationSky';
import { useOptionalAgencyTheme } from '@/app/providers';
import styles from './activity.module.css';

const tones = [
  'var(--map-sky)',
  'var(--map-teal)',
  'var(--map-violet)',
  'var(--warning)',
  'var(--map-rose)',
  'hsl(var(--primary))',
];
const tilts = [-23, 13, -17, 20, -12, 24];

// Keep data targets separate from the decorative dust. The inspector exposes
// the same records at full button size even when a dense projection overlaps.
function positionRuns(group: ActivityGroup, tilt: number) {
  const count = group.runs.length;
  return group.runs.map((run, i) => {
    const angle = count > 6 ? i * 2.399963 : (i * 2 * Math.PI) / count - 0.32;
    const radius = count > 6 ? Math.sqrt(700 + (5700 * i) / count) : count === 1 ? 50 : 69;
    const x = Math.cos(angle) * radius,
      y = Math.sin(angle) * radius * tilt;
    const n = run.events.length;
    const dense = n > 10;
    const spread = count > 6 ? 16 : count > 3 ? 26 : 32;
    const events = run.events.map((point, j) => {
      const a = angle + (dense ? j * 2.399963 : ((j + 0.5) / n - 0.5) * 4.9);
      const d = dense
        ? Math.sqrt(120 + ((spread * spread - 120) * (j + 1)) / n)
        : spread * (j % 2 ? 0.7 : 1);
      return { point, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * (tilt + 0.35) };
    });
    return { run, x, y, events, dense };
  });
}

type ClusterProps = {
  group: ActivityGroup;
  index: number;
  overhead: boolean;
  name: string;
  active?: string;
  compact?: boolean;
  connections?: ReadonlyMap<string, ReadonlySet<string>>;
  onSelect: (group: string, run?: string, event?: string) => void;
  preview?: (name: string) => void;
};
export function Cluster({
  group,
  index,
  overhead,
  name,
  active,
  compact,
  connections,
  onSelect,
  preview,
}: ClusterProps) {
  const angle = overhead ? 0 : tilts[index % tilts.length];
  const tilt = overhead ? 1 : 0.62;
  const runs = useMemo(() => (compact ? [] : positionRuns(group, tilt)), [compact, group, tilt]);
  const select = () => onSelect(group.id);
  const starfield = (
    <svg
      aria-hidden="true"
      viewBox={overhead ? '-123 -115 246 230' : '-124 -86 248 172'}
      className={styles.orbit}
      style={{ color: tones[index % tones.length] }}
    >
      <g transform={'rotate(' + angle + ')'}>
        <g transform={'scale(1 ' + tilt + ')'}>
          <SpiralGalaxy variant={index} />
        </g>
        {runs.map(({ run, x, y, events, dense }) => {
          const selected = active === run.id;
          const byNode = new Map(events.map((e) => [e.point.node.id, e]));
          const r = group.runs.length > 8 ? 4 : 6;
          return (
            <g key={run.id} opacity={!active || selected ? 1 : 0.34}>
              <g pointerEvents="none" stroke="currentColor">
                <line x2={x} y2={y} strokeWidth={selected ? 1.6 : 1} opacity=".8" />
                {events.map((e) => (
                  <line
                    key={e.point.id}
                    x1={x}
                    y1={y}
                    x2={e.x}
                    y2={e.y}
                    strokeDasharray="1 2"
                    strokeWidth=".65"
                    opacity=".55"
                  />
                ))}
                {events.map((e) =>
                  Array.from(connections?.get(e.point.node.id) ?? [], (id) => {
                    const other = byNode.get(id);
                    return (
                      other && (
                        <line
                          data-activity-link=""
                          key={e.point.id + '/' + id}
                          x1={e.x}
                          y1={e.y}
                          x2={other.x}
                          y2={other.y}
                          stroke="var(--map-muted)"
                          strokeWidth=".85"
                        />
                      )
                    );
                  })
                )}
              </g>
              {events.map(({ point, x: ex, y: ey }) => {
                const gate = isGate(point);
                const title = pointName(point);
                return (
                  <g
                    key={point.id}
                    data-activity-event={point.node.id}
                    transform={'translate(' + ex + ' ' + ey + ')'}
                    className={styles.point}
                    onClick={() => onSelect(group.id, run.id, point.id)}
                    onMouseEnter={() => preview?.(title + ' · ' + run.id)}
                    onMouseLeave={() => preview?.('')}
                  >
                    <title>{title}</title>
                    <circle r={dense ? 3 : 7} fill="transparent" />
                    {gate ? (
                      <path
                        d="M0 -4 4 0 0 4 -4 0Z"
                        stroke="var(--warning)"
                        strokeWidth="1.4"
                        fill="var(--map-field)"
                      />
                    ) : (
                      <circle
                        r={dense ? 1.5 : 2.2}
                        fill="var(--map-event)"
                        stroke="var(--map-rim)"
                        strokeWidth=".8"
                      />
                    )}
                  </g>
                );
              })}
              <g
                className={styles.point}
                data-activity-run={run.id}
                transform={'translate(' + x + ' ' + y + ')'}
                color={/fail|error/i.test(run.status ?? '') ? 'var(--agency-failure)' : undefined}
                onMouseEnter={() => preview?.(run.id)}
                onMouseLeave={() => preview?.('')}
                onClick={() => onSelect(group.id, run.id)}
              >
                <title>{run.id}</title>
                <circle r={r + 6} fill="transparent" />
                <Marker radius={r} selected={selected} />
              </g>
            </g>
          );
        })}
        {!compact && (
          <g
            data-activity-group={group.id}
            className={styles.point}
            onClick={select}
            onMouseEnter={() => preview?.(name)}
            onMouseLeave={() => preview?.('')}
          >
            <title>{name}</title>
            <circle r="15" fill="transparent" />
            <Marker radius={8} core />
          </g>
        )}
      </g>
    </svg>
  );
  const label = (
    <>
      {name}{' '}
      <span>
        · {group.runs.length} {group.runs.length === 1 ? 'run' : 'runs'}
      </span>
    </>
  );
  if (compact)
    return (
      <button className={styles.satellite} type="button" title={name} onClick={select}>
        {starfield}
        <span className={styles.label}>{label}</span>
      </button>
    );
  return (
    <div className={styles.cluster}>
      {starfield}
      <button className={styles.label} type="button" onClick={select}>
        {label}
      </button>
    </div>
  );
}

export type SceneLink = Pick<ActivityLink, 'name' | 'direction' | 'event' | 'kind'>;
type SceneProps = {
  center: string;
  gate: boolean;
  links: SceneLink[];
  overhead?: boolean;
  isolate?: string;
  onToggle?: (id: string) => void;
  onFollow?: (id: string) => void;
  arrival?: { token: string; edge: string; speed: number };
  children?: React.ReactNode;
};

function Marker({
  selected = false,
  gate = false,
  core = false,
  radius = selected ? 12 : 7.5,
}: {
  selected?: boolean;
  gate?: boolean;
  core?: boolean;
  radius?: number;
}) {
  return (
    <g pointerEvents="none" transform={'scale(' + radius / 8 + ')'}>
      {selected && <circle r="12" stroke="var(--map-selection)" strokeWidth="1.4" fill="none" />}
      <g fill="currentColor" stroke="var(--map-rim)" strokeWidth="1.7" className={styles.beacon}>
        {gate ? <path d="M0 -10 10 0 0 10 -10 0Z" /> : <circle r="8" />}
      </g>
      {core ? (
        <path fill="white" d="M0 -6Q.85 -.85 6 0Q.85 .85 0 6Q-.85 .85 -6 0Q-.85 -.85 0 -6" />
      ) : (
        <circle r="2.8" fill="white" />
      )}
    </g>
  );
}

export function ActivitySky() {
  const theme = useOptionalAgencyTheme()?.theme ?? 'light';
  return <ConstellationSky map theme={theme} />;
}

// Keep a fixed slot for every visible path during isolation. The inspector retains
// all links on high-degree events and can bring any off-canvas link into view.
function slots(links: SceneLink[], isolate?: string) {
  const visible = links.slice(0, 3);
  const isolated = links.find((l) => l.event === isolate);
  if (isolated && !visible.includes(isolated)) visible[2] = isolated;
  return visible;
}

export function FocusScene({
  center,
  gate,
  links,
  overhead,
  isolate,
  onToggle,
  onFollow,
  arrival,
  children,
}: SceneProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, resize] = useState({ width: 800, height: 500 });
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) resize({ width, height });
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;
  const cx = width * (!children && links.length === 1 ? 0.66 : 0.5),
    cy = height / 2;
  const small = width < 555;
  const dx = width * (!children ? 0.36 : small ? 0.34 : 0.264);
  const dy = Math.min(height * (children ? 0.16 : 0.26), 114);
  const left = slots(
    links.filter((l) => l.direction === 'Incoming'),
    isolate
  );
  const right = slots(
    links.filter((l) => l.direction !== 'Incoming'),
    isolate
  );
  const visible = [left, right].flatMap((list, side) =>
    list.map((link, i) => {
      const sign = side ? 1 : -1;
      const offset = (i - (list.length - 1) / 2) * dy;
      const x = cx + sign * dx * (small ? 1 : offset ? 0.84 : 1);
      const y = cy + offset;
      const incoming = !side;
      const bend = (offset === 0 ? -1 : Math.sign(offset)) * Math.min(27, dx * 0.135);
      const midX = (cx + x) / 2,
        midY = (cy + y) / 2 + bend;
      const path = incoming
        ? `M${x} ${y} Q${midX} ${midY} ${cx} ${cy}`
        : `M${cx} ${cy} Q${midX} ${midY} ${x} ${y}`;
      const color =
        link.kind === 'approval'
          ? 'var(--warning)'
          : link.kind === 'association'
            ? 'var(--map-muted)'
            : incoming
              ? 'var(--map-sky)'
              : 'var(--map-violet)';
      // Halfway along this quadratic the tangent is parallel to the endpoints.
      const angle =
        (Math.atan2(incoming ? cy - y : y - cy, incoming ? cx - x : x - cx) * 180) / Math.PI;
      const arrow = `translate(${midX} ${midY - bend / 2}) rotate(${angle})`;
      return { link, x, y, path, color, arrow, above: offset < 0 };
    })
  );
  const orbitScale = Math.min(
    width * (small ? 0.003 : 0.0024),
    height * (overhead ? (children ? 0.0025 : 0.0037) : children ? 0.0039 : 0.0061)
  );
  return (
    <div className={styles.scene} data-compact={!children} ref={ref}>
      {children || <ActivitySky />}
      <svg className={styles.network} viewBox={'0 0 ' + width + ' ' + height}>
        <g
          transform={
            'translate(' +
            cx +
            ' ' +
            cy +
            ') rotate(' +
            (overhead ? 0 : -9) +
            ') scale(' +
            orbitScale +
            ' ' +
            orbitScale * (overhead ? 1 : 0.57) +
            ')'
          }
          color="var(--map-sky)"
          opacity={isolate ? 0.23 : 0.46}
        >
          <SpiralGalaxy />
        </g>
        {visible.map(({ link, x, y, path, color, arrow }) => {
          const picked = link.event === isolate;
          return (
            <g key={link.event} color={color} opacity={!isolate || picked ? 1 : 0.28}>
              <path d={path} stroke="var(--map-field)" strokeWidth="5" fill="none" />
              <path
                d={path}
                stroke="currentColor"
                fill="none"
                strokeWidth={picked ? 2.7 : 1.85}
                strokeDasharray={
                  link.kind === 'approval' ? '6 5' : link.kind === 'association' ? '2 5' : undefined
                }
              />
              {link.direction !== 'Related' && (
                <path d="M-5 -4 5 0 -5 4 -2 0Z" transform={arrow} fill="currentColor" />
              )}
              {arrival?.edge === link.event && (
                <g
                  key={arrival.token}
                  data-transfer-arrival=""
                  pointerEvents="none"
                  aria-hidden="true"
                  style={{ '--travel': 0.9 / arrival.speed + 's' } as React.CSSProperties}
                >
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <path
                      key={i}
                      d={path}
                      fill="none"
                      pathLength="100"
                      className={styles.packet}
                      strokeDasharray={i === 0 ? '0.1 110' : '3 110'}
                      strokeLinecap="round"
                      stroke={i === 0 ? 'var(--map-glint)' : 'currentColor'}
                      opacity={1 - i * 0.15}
                      strokeWidth={i === 0 ? 7 : 5 - i * 0.7}
                      style={{ '--lag': i * 2.5 + 'px' } as React.CSSProperties}
                    />
                  ))}
                  <circle
                    cx={cx}
                    cy={cy}
                    r="17"
                    stroke="var(--map-core)"
                    fill="none"
                    className={styles.arrival}
                  />
                </g>
              )}
              {onToggle && (
                <path
                  d={path}
                  stroke="transparent"
                  fill="none"
                  strokeWidth="24"
                  className={styles.hit}
                  aria-pressed={picked}
                  aria-label={(picked ? 'Show all links for ' : 'Isolate ') + link.name}
                  tabIndex={0}
                  role="button"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onToggle(link.event);
                    }
                  }}
                  onClick={(e) => {
                    e.currentTarget.focus();
                    onToggle(link.event);
                  }}
                />
              )}
              <g
                transform={'translate(' + x + ' ' + y + ')'}
                className={onFollow ? styles.point : undefined}
                onClick={onFollow ? () => onFollow(link.event) : undefined}
              >
                <circle r={22} fill="transparent" />
                <Marker gate={link.kind === 'approval'} />
              </g>
            </g>
          );
        })}
        <g
          transform={'translate(' + cx + ' ' + cy + ')'}
          color={gate ? 'var(--warning)' : 'var(--map-core)'}
        >
          <Marker selected gate={gate} />
        </g>
      </svg>
      <span className={styles.central} style={{ left: cx }} title={center}>
        {center}
      </span>
      {visible.map(({ link, x, y, color, above }) => {
        const attrs = {
          className: styles.caption,
          title: link.name,
          style: {
            left: x,
            top: y + (above ? -29 : 29),
            color,
            opacity: isolate && isolate !== link.event ? 0.6 : 1,
          },
        };
        return onFollow ? (
          <button
            type="button"
            key={link.event}
            {...attrs}
            aria-label={'Focus ' + link.name}
            onClick={() => onFollow(link.event)}
          >
            {link.name}
          </button>
        ) : (
          <span key={link.event} {...attrs}>
            {link.name}
          </span>
        );
      })}
    </div>
  );
}
