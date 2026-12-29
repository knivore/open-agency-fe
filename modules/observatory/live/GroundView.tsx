import type {
  ObservatoryAssetDefinition,
  ObservatoryCharacterDirection,
} from '../engine/assets/assetRegistry';
import { switchId, interactive as switchable } from '../world-sim/objects';
import { useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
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
  header?: ReactNode;
  children?: ReactNode;
};
const limit = (n: number, max: number) => Math.max(0, Math.min(max, n));
const pos = (i: number) => i * 10 + 5;
export function GroundView({
  grounds,
  disabled,
  onItem,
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
  const viewport = Math.min(height, 18);
  const setPose = (view?: View) =>
    setManual(view ? { view, object: objectId, agent: selected } : undefined);
  const reset = () => {
    setManual({ view: { x: width / 2, y: viewport / 2, zoom: 1 }, agent: selected });
    onItem?.('');
  };
  const pose = manual?.object === objectId && manual?.agent === selected ? manual?.view : undefined;
  if (manual && !pose) setManual(undefined);
  const drag = useRef<{ start: Point; origin: Point; moved: boolean } | undefined>(undefined);
  const walkers = spaceWalkers(rawWalkers);
  const follow = walkers.find((w) => w.id === selected);
  const focusPoint = target ?? follow?.point;
  const zoom = pose?.zoom ?? (focusPoint && interactive ? 1.7 : 1);
  const w = width / zoom,
    h = viewport / zoom;
  const left = limit((pose?.x ?? (focusPoint ? focusPoint.x + 0.5 : width / 2)) - w / 2, width - w);
  const top = limit(
    (pose?.y ?? (focusPoint ? focusPoint.y + 0.5 : viewport / 2)) - h / 2,
    height - h
  );
  const center = { x: left + w / 2, y: top + h / 2 };
  const change = (amount: number) =>
    setPose({ ...center, zoom: Math.min(4, Math.max(1, zoom * amount)) });
  const touch = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * w) / rect.width,
      y: ((event.clientY - rect.top) * h) / rect.height,
    };
  };
  const visible = (p: Point) => p.y >= top - 1 && p.y <= top + h + 2;
  const focus = (point: Point) => {
    if (onTile) {
      setCursor(point);
      onTile(point);
      return;
    }
    const match = grounds.items.find((i) => key(i) === key(point) && switchable(i));
    if (match && onItem) {
      setPose();
      onItem(switchId(match));
      return;
    }
    const i = grounds.lots.findIndex(
      (l) => Math.abs(l.x - point.x) <= 3 && point.y <= l.y && point.y >= l.y - 4
    );
    if (i >= 0) onEnter?.(i);
  };
  return (
    <>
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
      <div className={styles.scene}>
        <svg
          aria-label={interactive ? 'Outdoor grid' : 'Buildings connected by a garden path'}
          role={interactive ? 'application' : 'img'}
          tabIndex={interactive ? 0 : undefined}
          viewBox={[10 * left, 10 * top, w * 10, h * 10].join(' ')}
          shapeRendering="crispEdges"
          style={{
            aspectRatio: width + '/' + viewport,
            touchAction: interactive ? 'none' : undefined,
            filter: night ? 'saturate(.83) brightness(.87)' : undefined,
          }}
          onPointerDown={(e) => {
            if (!interactive) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { start: touch(e), origin: center, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const p = touch(e),
              dx = d.start.x - p.x,
              dy = d.start.y - p.y;
            if (Math.abs(dx) + Math.abs(dy) > 0.22) d.moved = true;
            if (d.moved) setPose({ zoom, x: d.origin.x + dx, y: d.origin.y + dy });
          }}
          onPointerCancel={() => {
            drag.current = undefined;
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = undefined;
            if (!d || d.moved) return;
            const p = touch(e),
              tile = { x: Math.floor(left + p.x), y: Math.floor(top + p.y) };
            const walker = walkers
              .map((w) => ({
                id: w.id,
                d: Math.hypot(w.point.x + 0.5 - left - p.x, w.point.y - top - p.y),
              }))
              .filter((w) => w.d < 0.95)
              .sort((a, b) => a.d - b.d)[0];
            if (walker && onFollow) {
              setPose();
              onItem?.('');
              onFollow(walker.id);
            } else focus(tile);
          }}
          onKeyDown={(e) => {
            if (!interactive) return;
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
            else if (e.key === '0') reset();
            else return;
            e.preventDefault();
          }}
        >
          <defs>
            <pattern id={id + 'grass'} width="48" height="40" patternUnits="userSpaceOnUse">
              <rect width="48" height="40" fill={winter ? '#e1f0f3' : '#9ecf85'} />
              <path
                d="M3 8h1v1h1v-2h1v3H4V9H3ZM27 25h.9v1H29v-2h1v3h-2v-1h-1ZM39 5h1v1h2v1h-3ZM7 29h2v.8H7ZM19 15h1v1h-1ZM43 19h2v1h-2ZM36 36h1v1h-1Z"
                fill={winter ? '#b8d7e9' : '#7eb774'}
              />
              <path
                d="M6 8h1v1H6ZM17 26h1v1h-1ZM25 6h2v1h-2ZM41 5h1V4h1v2h-2ZM9 28h1v1H9ZM30 24h1v1h-1ZM42 18h1v1h-1Z"
                fill={winter ? '#fcffff' : '#c3df87'}
              />
              <path d="M14 34h3v1h-3ZM34 13h2v1h-2Z" fill={winter ? '#d1e2ea' : '#77af66'} />
              <path
                d="M14 33h1v1h-1ZM16 32h1v1h-1ZM35 12h1v1h-1Z"
                fill={winter ? 'white' : '#fff2b5'}
              />
            </pattern>
            <pattern id={id + 'stones'} width="20" height="10" patternUnits="userSpaceOnUse">
              <rect width="20" height="10" fill="#dfbd91" />
              <path
                d="M.2 .2h9.5v4.5H.2ZM10.2 .2h9.5v4.5h-9.5ZM0 5.2h4.7v4.5H0ZM15.2 5.2H20v4.5h-4.8Z"
                fill="#efd4a4"
              />
              <rect x="5.2" y="5.2" width="9.5" height="4.5" fill="#f1d9ab" />
              <path
                d="M.5 .6H9M10.5 .6H19M5.5 5.6H14M0 5.6H4M15.5 5.6H20"
                stroke="#ffe9bf"
                strokeWidth=".45"
              />
              <path d="M2 3h1M12 7h1.3M16 1.8h.8M18 8h.7" stroke="#e7c798" strokeWidth=".6" />
            </pattern>
            {onTile && (
              <pattern id={id + 'grid'} width="10" height="10" patternUnits="userSpaceOnUse">
                <path d="M0 0H10V10H0Z" fill="none" stroke="#4578546b" strokeWidth=".45" />
              </pattern>
            )}
          </defs>
          <rect width={width * 10} height={height * 10} fill={'url(#' + id + 'grass)'} />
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
                  transform={'translate(' + pos(lot.x) + ' ' + (pos(lot.y) - 52) + ')'}
                  className={onEnter ? styles.enter : undefined}
                  onClick={() => {
                    if (!interactive) onEnter?.(i);
                  }}
                >
                  <title>{buildings[i].name}</title>
                  <Pavilion
                    facade={facades[i]}
                    snow={snow}
                    levels={buildings[i].floors.length}
                    index={i}
                    lit={night}
                    door={lot.door}
                  />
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
              const closed = item.kind !== 'lamp' && toggled;
              return (
                <g
                  key={key(item)}
                  transform={'translate(' + pos(item.x) + ' ' + pos(item.y) + ')'}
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
                    lit={toggled ? !night : night}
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
      </div>
    </>
  );
}
