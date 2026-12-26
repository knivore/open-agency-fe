import { useEffect, useMemo, useRef, useState } from 'react';
import { NativeSelect } from '@/components/library/shadcn/select';
import { traceWalk, type BuildingProposal } from '../generation/redesignBuilding';
import { changedRooms, FloorComparison, type RedesignProps } from './FloorRedesign';
import styles from './SetupLibrary.module.css';

export function BuildingReview({
  layout,
  assets,
  plan,
  generate = false,
  level,
  setLevel,
}: Pick<RedesignProps, 'layout' | 'assets'> & {
  plan: BuildingProposal;
  generate?: boolean;
  level: number;
  setLevel: (level: number) => void;
}) {
  const { grid } = layout.world;
  const maps = plan.layout.world.maps;
  const floor = plan.levels[level];
  const [journey, setJourney] = useState<[number, number]>();
  const tabs = useRef<HTMLElement>(null);
  // On narrow screens the first changed floor may start outside the strip.
  useEffect(() => {
    const nav = tabs.current;
    const target = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (nav && target) {
      const rect = target.getBoundingClientRect();
      const box = nav.getBoundingClientRect();
      if (rect.left < box.left || rect.right > box.right)
        nav.scrollLeft += rect.left - box.left - 2;
    }
  }, [level, plan]);

  const stops = useMemo(
    () =>
      plan.levels.flatMap((l, i) =>
        l.changes.map((c) => ({
          level: i,
          room: c.id,
          // An inserted floor can leave an old level number in an authored room name.
          label: 'L' + (i + 1) + ' · ' + c.name.replace(/^Level \d+\s+(.+)/i, '$1'),
        }))
      ),
    [plan]
  );
  const route = useMemo(
    () =>
      plan && journey
        ? traceWalk(plan.levels, assets, grid.tileSize, stops[journey[0]], stops[journey[1]])
        : undefined,
    [plan, journey, assets, grid.tileSize, stops]
  );

  return (
    <>
      <nav ref={tabs} aria-label="Building levels" className={styles.levels}>
        {plan.levels.map((l, i) => (
          <button
            key={l.after.id}
            type="button"
            aria-pressed={i === level}
            onClick={() => setLevel(i)}
          >
            <span>L{i + 1}</span>
            <span>
              <strong>{l.after.name.replace(/^Level \d+\s*[-–]\s*/i, '')}</strong>
              <small>
                {i >= layout.world.maps.length && !generate
                  ? (layout.world.reserveFloors?.some((m) => m.id === l.after.id)
                      ? 'Restored · '
                      : 'New floor · ') +
                    l.changes.length +
                    ' rooms'
                  : generate
                    ? l.changes.length +
                      ' rooms · ' +
                      l.after.size.width +
                      ' × ' +
                      l.after.size.height +
                      ' tiles'
                    : changedRooms(l).length +
                      ' of ' +
                      l.changes.length +
                      (l.changes.length === 1 ? ' room' : ' rooms') +
                      ' changed'}
              </small>
            </span>
          </button>
        ))}
      </nav>
      {stops.length > 1 && (
        <details
          className={styles.walk}
          open={!!journey}
          onToggle={(event) => {
            if (event.currentTarget.open && !journey) {
              setJourney([0, stops.length - 1]);
              setLevel(stops[0].level);
            } else if (!event.currentTarget.open) setJourney(undefined);
          }}
        >
          <summary>Trace a room-to-room walk</summary>
          {journey && (
            <div>
              {(['From', 'To'] as const).map((label, i) => (
                <label key={label}>
                  {label}
                  <NativeSelect
                    aria-label={label + ' room'}
                    value={journey[i]}
                    onChange={(e) => {
                      const index = Number(e.target.value);
                      setJourney(i === 0 ? [index, journey[1]] : [journey[0], index]);
                      setLevel(stops[index].level);
                    }}
                  >
                    {stops.map((s, j) => (
                      <option key={j} disabled={journey[1 - i] === j} value={j}>
                        {s.label}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              ))}
              <p role="status">
                {route ? (
                  <>
                    <b>
                      {route.steps} walking tiles · {route.flights}{' '}
                      {route.flights === 1 ? 'flight' : 'flights'}
                      {route.outdoors > 0 &&
                        ' · ' +
                          route.outdoors +
                          ' outdoor ' +
                          (route.outdoors === 1 ? 'crossing' : 'crossings')}
                    </b>
                    <br />
                    {route.sections.has(floor.after.id)
                      ? 'Level ' +
                        (level + 1) +
                        ' · ' +
                        (route.sections.get(floor.after.id)!.length - 1) +
                        ' tiles'
                      : 'This level is outside the route.'}
                  </>
                ) : (
                  'No connected walk found.'
                )}
              </p>
            </div>
          )}
        </details>
      )}
      <FloorComparison
        key={floor.after.id}
        generated={generate || level >= layout.world.maps.length}
        plan={floor}
        assets={assets}
        tile={grid.tileSize}
        levels={maps.length}
        walk={journey ? (route?.sections.get(floor.after.id) ?? []) : undefined}
      />
    </>
  );
}
