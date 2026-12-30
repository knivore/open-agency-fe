import type {
  ObservatoryAssetDefinition,
  ObservatoryCharacterDirection,
} from '../engine/assets/assetRegistry';
import { buildingLabel } from './Pavilion';
import { interactive, switchId } from '../world-sim/objects';
import type { useGroundObjects } from './useGroundObjects';
import { useMemo, useState } from 'react';
import { GroundView, type Outside } from './GroundView';
import { resolveGrounds, type Grounds, type Point } from '../world-sim/grounds';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { sites } from '../generation/campus';
import { createCrossings, visitFrame } from '../world-sim/journey';
import type { Trip } from './floorTravel';
import { Weather } from './Atmosphere';
import { WeatherCredit, type useGardenWeather } from './GardenWeather';
import type { skyAt } from './environment';
import styles from './Campus.module.css';
import { Button } from '@/components/library/shadcn/button';

function heading(previous: Point, current: Point): ObservatoryCharacterDirection | undefined {
  const dx = current.x - previous.x,
    dy = current.y - previous.y;
  if (!dx && !dy) return;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

type Props = {
  assets?: ReadonlyMap<string, ObservatoryAssetDefinition>;
  objects?: ReturnType<typeof useGroundObjects>;
  maps: ObservatoryMap[];
  current?: string;
  onEnter?: (id: string) => void;
  sky?: ReturnType<typeof skyAt>;
  weather?: ReturnType<typeof useGardenWeather>;
  trips?: Trip[];
  elapsed?: number;
  grounds?: Grounds;
  onTile?: (p: Point) => void;
  onExplore?: () => void;
  full?: boolean;
  power?: boolean;
  selected?: string;
  name?: (id: string) => string;
  onFollow?: (id: string) => void;
};

export function Campus({
  assets,
  maps,
  current,
  onEnter,
  sky,
  weather,
  trips = [],
  elapsed = 0,
  grounds: saved,
  objects,
  onTile,
  onExplore,
  full,
  power,
  selected,
  name,
  onFollow,
}: Props) {
  const places = useMemo(() => sites(maps), [maps]);
  const grounds = useMemo(
    () =>
      resolveGrounds(
        places.map((s) => s.floors[0].id),
        saved
      ),
    [saved, places]
  );
  const cross = useMemo(() => createCrossings(grounds), [grounds]);
  const [selection, select] = useState('');
  const options = grounds.items.filter(interactive);
  const chosen = options.find((i) => switchId(i) === selection);
  const booked = new Set(
    trips.flatMap((t) => (t.route.garden ? [switchId(t.route.garden.item)] : []))
  );
  const closed = !!chosen && objects?.closed.has(switchId(chosen));
  const toggleLamp = (id: string) => {
    const lamp = options.find((i) => i.kind === 'lamp' && switchId(i) === id);
    if (!lamp || !objects) return;
    // A second tap releases the override so the lamp follows dusk again.
    const automatic = power ?? !!sky?.lights;
    const current = objects.lamps.get(id) ?? (objects.closed.has(id) ? !automatic : automatic);
    objects.setLamp(lamp, current === automatic ? !current : undefined);
  };
  const active = places.findIndex((s) => s.floors.some((f) => f.id === current));
  const walkers = trips.flatMap<Outside & { activity?: string }>((trip) => {
    if (trip.outsideSince === undefined) return [];
    const leg = (trip.phase === 'leaving' ? trip.route.outward : trip.route.inward)[trip.leg ?? 0];
    if (!leg?.depart.outdoor) return [];
    const from = places.findIndex((s) => s.floors.some((f) => f.id === leg.map.id));
    const lot = grounds.lots[from],
      to = grounds.lots[from + leg.depart.step];
    const { id, garden } = trip.route,
      ms = elapsed - trip.outsideSince;
    const identity = {
      id,
      name: name?.(id) ?? id,
      asset: assets?.get(trip.route.guest.assetId),
    };
    if (garden) {
      const frame = visitFrame(garden, ms);
      return [
        {
          ...identity,
          object: switchId(garden.item),
          face: heading(garden.path.at(-1)!, garden.item),
          ...frame,
          walking: frame.atStop
            ? undefined
            : heading(visitFrame(garden, ms - 200).point, frame.point),
        },
      ];
    }
    if (!lot || !to) return [];
    const point = cross(lot.id, to.id, ms);
    if (!point) return [];
    const previous = cross(lot.id, to.id, ms - 200) ?? point;
    return [{ ...identity, point, walking: heading(previous, point), atStop: false }];
  });
  const follow = (i: number) => onEnter?.(places[i].floors[0].id);
  return (
    <section
      className={styles.panel}
      aria-label={full ? 'Outdoor view' : onEnter ? 'Campus grounds' : 'Campus preview'}
    >
      <GroundView
        full={full}
        power={power}
        onReturn={full ? onExplore : undefined}
        action={
          full &&
          objects &&
          chosen &&
          chosen.kind !== 'lamp' && (
            <>
              <span role="status">
                {chosen.kind}
                {booked.has(selection) ? ' · Reserved' : ''}
              </span>
              {!booked.has(selection) && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => objects.change(chosen)}
                >
                  {closed ? 'Reopen' : 'Close facility'}
                </Button>
              )}
            </>
          )
        }
        header={
          <>
            <strong>{onEnter ? 'Campus' : 'Campus preview'}</strong>
            <span>
              {places.length} {places.length === 1 ? 'building' : 'buildings'} · {maps.length}{' '}
              levels
              {onEnter ? ' · ' + walkers.length + ' outside' : ''}
            </span>
            {onExplore && (
              <Button type="button" size="sm" variant="outline" onClick={onExplore}>
                Explore grounds
              </Button>
            )}
          </>
        }
        grounds={grounds}
        buildings={places}
        target={chosen}
        snow={sky?.weather === 'snow'}
        disabled={objects?.closed}
        lamps={objects?.lamps}
        onLamp={full && objects ? toggleLamp : undefined}
        onItem={full ? select : undefined}
        walkers={walkers}
        night={!!sky?.lights}
        interactive={!!(full || onTile)}
        selected={selected}
        onTile={onTile}
        onEnter={onEnter ? follow : undefined}
        onFollow={onFollow}
      >
        {sky && <Weather sky={sky} />}
      </GroundView>
      {full && weather && <WeatherCredit weather={weather} />}
      {full && (
        <div className={styles.visits}>
          <span className="sr-only">{walkers.length} outside</span>
          {walkers
            .filter((w) => w.atStop)
            .map((w) => (
              <span key={w.id} className={styles.activity}>
                {w.name} · {w.activity}
              </span>
            ))}
        </div>
      )}
      {!full && (
        <div className={styles.list}>
          {places.map(({ name, floors }, i) => {
            const label = (
              <>
                {buildingLabel(i)} · {name}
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
      )}
    </section>
  );
}
