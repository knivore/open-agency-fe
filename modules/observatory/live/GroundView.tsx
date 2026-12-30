import { GardenBanks, GroundPatterns } from './GardenBanks';
import { useGroundInput } from './useGroundInput';
import type {
  ObservatoryAssetDefinition,
  ObservatoryCharacterDirection,
} from '../engine/assets/assetRegistry';
import { switchId, interactive as switchable } from '../world-sim/objects';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { size, key, type Grounds, type Item, type Point } from '../world-sim/grounds';
import { spaceWalkers } from './walkerSpacing';
import { Amenity, Walker } from './GardenArt';
import { Pavilion, exterior } from './Pavilion';
import styles from './Campus.module.css';
import { Button } from '@/components/library/shadcn/button';
import { Minus, Plus, Scan } from 'lucide-react';

export type Outside = {
  face?: ObservatoryCharacterDirection;
  asset?: ObservatoryAssetDefinition;
  walking?: ObservatoryCharacterDirection;
  object?: string;
  id: string;
  point: Point;
  atStop?: boolean;
  name: string;
};
type Props = {
  grounds: Grounds;
  disabled?: Set<string>;
  onItem?: (id: string) => void;
  onLamp?: (id: string) => void;
  lamps?: ReadonlyMap<string, boolean>;
  buildings: { name: string; floors: { id?: string; name?: string }[] }[];
  snow?: boolean;
  target?: Item;
  night: boolean;
  walkers: Outside[];
  selected?: string;
  onTile?: (p: Point) => void;
  onEnter?: (index: number) => void;
  onFollow?: (id: string) => void;
  interactive?: boolean;
  full?: boolean;
  power?: boolean;
  onReturn?: () => void;
  action?: ReactNode;
  header?: ReactNode;
  children?: ReactNode;
};
const limit = (n: number, max: number) => Math.max(0, Math.min(max, n));
const pos = (i: number) => i * 10 + 5;
export function GroundView({
  grounds,
  disabled,
  onItem,
  onLamp,
  lamps,
  buildings,
  snow = false,
  target,
  night,
  walkers: rawWalkers,
  selected,
  onTile,
  onEnter,
  onFollow,
  interactive,
  full = false,
  power,
  onReturn,
  action,
  header,
  children,
}: Props) {
  const id = useId().replaceAll(':', '');
  const { width, height } = size(grounds.lots.length);
  // Tall props can overhang clear grass. Keep tight rows and the edges of user maps inside their tiles.
  const props = useMemo(() => {
    const items = grounds.items.filter((i) => i.kind !== 'path').sort((a, b) => a.y - b.y);
    const occupied = new Set(items.map(key));
    return items.map((item) => {
      const { x, y } = item;
      const compact =
        x === 0 ||
        x === width - 1 ||
        occupied.has(key({ x: x - 1, y })) ||
        occupied.has(key({ x: x + 1, y })) ||
        occupied.has(key({ x, y: y - 1 }));
      // Each building supplies the style for its nearest garden, including after a lot moves.
      let lot = 0;
      let shortest = Infinity;
      grounds.lots.forEach((site, index) => {
        const distance = (site.x - x) ** 2 + (site.y - y) ** 2;
        if (distance < shortest) {
          lot = index;
          shortest = distance;
        }
      });
      return { item, compact, lot };
    });
  }, [grounds.items, grounds.lots, width]);
  const facades = useMemo(() => buildings.map((b, i) => exterior(b.floors, i)), [buildings]);
  const winter = snow;
  const [cursor, setCursor] = useState({ x: 0, y: 0 });
  // A deliberate pan takes precedence until the user chooses a different destination.
  type View = Point & { zoom: number };
  const [manual, setManual] = useState<{ view: View; object?: string; agent?: string }>();
  const objectId = target && switchId(target);
  const viewport = full ? height : Math.min(height, 18);
  const setPose = (view?: View) =>
    setManual(view ? { view, object: objectId, agent: selected } : undefined);
  const reset = () => {
    setManual({ view: { x: width / 2, y: viewport / 2, zoom: 1 }, agent: selected });
    onItem?.('');
  };
  const pose = manual?.object === objectId && manual?.agent === selected ? manual?.view : undefined;
  if (manual && !pose) setManual(undefined);
  const { grid, aspect } = useGroundInput(!!interactive, full, { gesture, tap });
  const walkers = spaceWalkers(rawWalkers);
  const follow = walkers.find((w) => w.id === selected);
  const focusPoint = target ?? follow?.point;
  // Extend the grass on the short axis, keeping the actual map square-tiled
  // even when the workspace changes from landscape to portrait.
  const ratio = aspect ?? width / viewport;
  const baseWidth = Math.max(width, viewport * ratio);
  const baseHeight = Math.max(viewport, width / ratio);
  const zoom = pose?.zoom ?? (focusPoint && interactive ? Math.max(1.7, baseWidth / 14) : 1);
  const w = baseWidth / zoom,
    h = baseHeight / zoom;
  const origin = (n: number, span: number, extent: number) =>
    span > extent ? (extent - span) / 2 : limit(n - span / 2, extent - span);
  const left = origin(pose?.x ?? (focusPoint ? focusPoint.x + 0.5 : width / 2), w, width);
  const top = origin(pose?.y ?? (focusPoint ? focusPoint.y + 0.5 : viewport / 2), h, height);
  const center = { x: left + w / 2, y: top + h / 2 };
  const change = (amount: number) => gesture({ x: 0, y: 0 }, { x: 0, y: 0 }, amount);
  function gesture(from: Point, to: Point, factor: number) {
    if (full && factor < 1 && zoom * factor <= 1) {
      reset();
      return;
    }
    // Two touches dispatch separate moves in one frame. Accumulate both
    // deltas against the latest view so zoom tracks the fingers exactly.
    setManual((previous) => {
      const before =
        previous?.object === objectId && previous?.agent === selected ? previous?.view : undefined;
      const current = before?.zoom ?? zoom;
      const next = Math.min(Math.max(5, baseWidth / 5), Math.max(1, current * factor));
      const anchor = (point: number, base: number, extent: number, start: number, end: number) => {
        const span = base / current;
        const mid = origin(point, span, extent) + span / 2;
        return mid + start * span - (end * base) / next;
      };
      return {
        object: objectId,
        agent: selected,
        view: {
          zoom: next,
          x: anchor(before?.x ?? center.x, baseWidth, width, from.x, to.x),
          y: anchor(before?.y ?? center.y, baseHeight, height, from.y, to.y),
        },
      };
    });
  }
  function activate(sprite?: Element) {
    const building = sprite?.closest('[data-entrance]')?.getAttribute('data-entrance');
    const item = sprite?.closest('[data-outdoor-item]')?.getAttribute('data-outdoor-item');
    if (building != null) onEnter?.(Number(building));
    else if (item && onLamp && item.startsWith('lamp@')) onLamp(item);
    else if (item && onItem) {
      setPose();
      onItem(item === objectId ? '' : item);
    } else return false;
    return true;
  }
  function tap(at: Point, sprite?: Element) {
    const x = center.x + at.x * w,
      y = center.y + at.y * h;
    const tile = { x: Math.floor(x), y: Math.floor(y) };
    if (!onTile && activate(sprite)) return;
    const walker = walkers
      .map((w) => ({ id: w.id, d: Math.hypot(w.point.x + 0.5 - x, w.point.y - y) }))
      .filter((w) => w.d < 0.95)
      .sort((a, b) => a.d - b.d)[0];
    if (walker && onFollow) {
      setPose();
      onItem?.('');
      onFollow(walker.id);
    } else focus(tile);
  }
  const visible = (p: Point) => p.y >= top - 1 && p.y <= top + h + 2;
  const focus = (point: Point) => {
    if (onTile) {
      setCursor(point);
      onTile(point);
      return;
    }
    const match = grounds.items.find((i) => key(i) === key(point) && switchable(i));
    if (match?.kind === 'lamp' && onLamp) {
      onLamp(switchId(match));
      return;
    }
    if (match && onItem) {
      setPose();
      onItem(switchId(match));
      return;
    }
    const i = grounds.lots.findIndex(
      (l) => Math.abs(l.x - point.x) <= 3 && point.y <= l.y && point.y >= l.y - 4
    );
    if (i >= 0 && !full) onEnter?.(i);
    else if (target) reset();
  };
  return (
    <>
      {!full && (
        <div className={styles.title}>
          {header}
          {interactive && (
            <div className={styles.tools}>
              <Button
                size="icon"
                type="button"
                variant="ghost"
                aria-label="Zoom grounds out"
                onClick={() => change(0.75)}
              >
                <Minus />
              </Button>
              <Button
                size="icon"
                type="button"
                variant="ghost"
                aria-label="Fit grounds"
                onClick={reset}
              >
                <Scan />
              </Button>
              <Button
                size="icon"
                type="button"
                variant="ghost"
                aria-label="Zoom grounds in"
                onClick={() => change(1.35)}
              >
                <Plus />
              </Button>
            </div>
          )}
        </div>
      )}
      <div
        className={styles.scene}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && onReturn) {
            e.preventDefault();
            onReturn();
          }
        }}
      >
        <svg
          ref={grid}
          aria-description={
            full
              ? 'Choose a building to enter. Drag or use arrows to move, pinch or scroll to zoom. Home fits the garden. Escape returns indoors.'
              : undefined
          }
          aria-label={interactive ? 'Outdoor grid' : 'Buildings connected by a garden path'}
          role={interactive ? 'application' : 'img'}
          tabIndex={interactive ? 0 : undefined}
          viewBox={[10 * left, 10 * top, w * 10, h * 10].join(' ')}
          shapeRendering="crispEdges"
          style={{
            aspectRatio: full ? undefined : width + '/' + viewport,
            touchAction: interactive ? 'none' : undefined,
            filter: night ? 'saturate(.83) brightness(.87)' : undefined,
          }}
          onClick={(event) => {
            // Assistive technology can activate an SVG button without pointer events.
            if (full && event.detail === 0) activate(event.target as Element);
          }}
          onKeyDown={(e) => {
            if (!interactive || e.altKey || e.ctrlKey || e.metaKey) return;
            if ((e.key === 'Enter' || e.key === ' ') && activate(e.target as Element)) {
              e.preventDefault();
              return;
            }
            const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
              dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
            if (dx || dy) {
              if (onTile) {
                const next = {
                  x: limit(cursor.x + dx, width - 1),
                  y: limit(cursor.y + dy, height - 1),
                };
                setCursor(next);
                if (zoom > 1 || height > viewport) setPose({ ...next, zoom });
              } else setPose({ x: center.x + dx, y: center.y + dy, zoom });
            } else if (e.key === 'Enter' && onTile) focus(cursor);
            else if (e.key === '+' || e.key === '=') change(1.35);
            else if (e.key === '-') change(0.75);
            else if (e.key === '0' || e.key === 'Home') reset();
            else return;
            e.preventDefault();
          }}
        >
          <defs>
            <GroundPatterns id={id} winter={winter} />
            {onTile && (
              <pattern id={id + 'grid'} width="10" height="10" patternUnits="userSpaceOnUse">
                <path d="M0 0H10V10H0Z" fill="none" stroke="#4578546b" strokeWidth=".45" />
              </pattern>
            )}
          </defs>
          <rect
            x={left * 10 - 1}
            y={top * 10 - 1}
            width={w * 10 + 2}
            height={h * 10 + 2}
            fill={'url(#' + id + 'grass)'}
          />
          {full && baseHeight - height > 8 && facades[0] && (
            <GardenBanks snow={winter} facade={facades[0]} height={height} />
          )}
          {grounds.items
            .filter((i) => visible(i) && i.kind === 'path')
            .map((item) => (
              <rect
                key={key(item)}
                x={item.x * 10}
                y={item.y * 10}
                width="10.05"
                height="10.05"
                fill={'url(#' + id + 'stones)'}
              />
            ))}
          {onTile && <rect width={width * 10} height={height * 10} fill={'url(#' + id + 'grid)'} />}
          {grounds.lots.map(
            (lot, i) =>
              lot.y >= top - 1 &&
              lot.y < top + h + 6 && (
                <g
                  key={lot.id}
                  data-entrance={full && onEnter ? i : undefined}
                  role={full && onEnter ? 'button' : undefined}
                  tabIndex={full && onEnter ? 0 : undefined}
                  aria-label={full && onEnter ? 'Enter ' + buildings[i].name : undefined}
                  transform={'translate(' + pos(lot.x) + ' ' + (pos(lot.y) - 52) + ')'}
                  className={onEnter ? styles.enter : undefined}
                  onClick={() => {
                    if (!interactive) onEnter?.(i);
                  }}
                >
                  <title>{full ? 'Enter ' + buildings[i].name : buildings[i].name}</title>
                  <Pavilion
                    name={full ? buildings[i].name : undefined}
                    facade={facades[i]}
                    snow={snow}
                    levels={buildings[i].floors.length}
                    index={i}
                    lit={night}
                    door={lot.door}
                  />
                  {full && (
                    <g
                      transform={'translate(' + lot.door * 10 + ' 43)'}
                      className={styles.entryMark}
                    >
                      <path d="M-4 5V3H-3V2H-2V1H-1V0H1V1H2V2H3V3H4V5H2V8H-2V5Z" fill="#20344a" />
                      <path d="M-3 4H3V3H2V2H1V1H-1V2H-2V3H-3ZM-1 4V7H1V4Z" fill="#ffef9e" />
                    </g>
                  )}
                  <rect x={lot.door * 10 - 4} y="58" width="8" height="4" fill="#debf8f" />
                </g>
              )
          )}
          {props
            .filter(({ item }) => visible(item))
            .map(({ item, compact, lot }) => {
              const object = switchId(item);
              const inUse = walkers.some((w) => w.atStop && w.object === object);
              const toggled = disabled?.has(object);
              const actionable =
                full && switchable(item) && (item.kind === 'lamp' ? !!onLamp : !!onItem);
              const lit = lamps?.get(object) ?? (toggled ? !(power ?? night) : (power ?? night));
              const closed = item.kind !== 'lamp' && toggled;
              return (
                <g
                  key={key(item)}
                  transform={'translate(' + pos(item.x) + ' ' + pos(item.y) + ')'}
                  data-outdoor-lamp={item.kind === 'lamp' ? object : undefined}
                  data-outdoor-item={actionable ? object : undefined}
                  className={actionable ? styles.enter : undefined}
                  tabIndex={actionable ? 0 : undefined}
                  role={actionable ? 'button' : undefined}
                  aria-pressed={
                    actionable ? (item.kind === 'lamp' ? lit : object === objectId) : undefined
                  }
                  aria-label={
                    actionable ? item.kind + ' at ' + (item.x + 1) + ', ' + (item.y + 1) : undefined
                  }
                  data-selected={object === objectId || undefined}
                  data-in-use={inUse || undefined}
                  data-disabled={closed || undefined}
                >
                  <title>{item.kind}</title>
                  {object === objectId && (
                    <g fill="none" strokeWidth=".75">
                      <ellipse cy="2.7" rx="7.5" ry="3.4" stroke="#114b57" />
                      <ellipse cy="2.7" rx="6.85" ry="2.85" stroke="#fff9af" />
                    </g>
                  )}
                  <Amenity
                    snow={snow}
                    facade={facades[lot]}
                    item={item}
                    compact={compact}
                    inUse={inUse}
                    lit={lit}
                  />
                  {closed && <path d="M-4 -4L4 3" stroke="#993638" strokeWidth="2" />}
                </g>
              );
            })}
          {walkers.map(({ id, point, name, atStop, face, asset, walking }, i) => (
            <g
              key={id}
              className={styles.walker}
              style={{
                transform: 'translate(' + pos(point.x) + 'px,' + (pos(point.y) + 2) + 'px)',
              }}
            >
              <title>{name}</title>
              <Walker
                asset={asset}
                walking={walking}
                active={id === selected}
                color={i}
                face={atStop ? face : undefined}
              />
              {atStop && id !== selected && (
                <g transform="translate(-4 -19)">
                  <path d="M0 0H8V4H5L3 6V4H0Z" fill="#fffde4" stroke="#334454" strokeWidth=".45" />
                  <path d="M1.5 2h1M3.5 2h1M5.5 2h1" stroke="#334454" strokeWidth="1" />
                </g>
              )}
            </g>
          ))}
          {onTile && (
            <rect
              x={cursor.x * 10}
              y={cursor.y * 10}
              width="10"
              height="10"
              fill="#ffffff40"
              stroke="#174956"
            />
          )}
        </svg>
        {children}
        {action && target && (
          <div
            className={styles.controls}
            style={{
              left:
                'clamp(min(125px, 50%), ' +
                ((target.x + 0.5 - left) / w) * 100 +
                '%, max(50%, 100% - 125px))',
              ...((target.y + 1 - top) / h < 0.7
                ? { top: 'calc(' + ((target.y + 1 - top) / h) * 100 + '% + 12px)' }
                : { bottom: 'calc(' + ((top + h - target.y + 1) / h) * 100 + '% + 10px)' }),
            }}
          >
            {action}
          </div>
        )}
      </div>
    </>
  );
}
