import { useState, useMemo } from 'react';
import { SetupPreview } from './SetupPreview';
import { BuildingReview } from './BuildingReview';
import { TeamSpares } from './BuildingBrief';
import { useBuildingTeams } from './useBuildingTeams';
import type { RedesignProps } from './FloorRedesign';
import { optimizeBuilding, utilization, type Optimization } from '../generation/optimizeBuilding';
import styles from './SetupLibrary.module.css';

export function BuildingOptimization(props: RedesignProps) {
  const roster = useBuildingTeams(props.layout.world.id, true, true);
  const data = roster.roster;
  const [spare, setSpare] = useState(0);
  const [locks, setLocks] = useState(new Set<string>());
  return (
    <section className={styles.form + ' ' + styles.redesign + ' ' + styles.building}>
      <div className={styles.planningMode}>
        <TeamSpares
          brief={{ spare }}
          disabled={false}
          onChange={({ spare }) => setSpare(spare ?? 0)}
        />
        <p>
          Keep furniture and assigned desks in place. Entire unused upper floors can be set aside
          and restored later.
        </p>
        <button type="button" disabled={roster.refreshing} onClick={() => void roster.refresh()}>
          Refresh roster
        </button>
      </div>
      {data ? (
        <Planner
          key={JSON.stringify([data.residents, data.revision])}
          {...props}
          {...{ data, spare, locks, busy: roster.refreshing }}
          toggle={(key) =>
            setLocks((old) => {
              const next = new Set(old);
              if (next.has(key)) next.delete(key);
              else next.add(key);
              return next;
            })
          }
        />
      ) : (
        <p role="status" className={styles.feedback}>
          {roster.unavailable
            ? 'Could not load seating. Refresh the roster to try again.'
            : 'Reading live departments and assigned desks…'}
        </p>
      )}
    </section>
  );
}

type Props = RedesignProps & {
  data: NonNullable<ReturnType<typeof useBuildingTeams>['roster']>;
  busy: boolean;
  spare: number;
  locks: Set<string>;
  toggle: (key: string) => void;
};
function Planner({
  layout,
  assets,
  setups,
  data,
  busy,
  spare,
  locks,
  toggle,
  onEdit,
  close,
  disabled,
}: Props) {
  const [preview, setPreview] = useState<{
    plan: Optimization;
    spare: number;
    locks: Set<string>;
  }>();
  const [level, setLevel] = useState(0);
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState('');
  const usage = useMemo(
    () => utilization(layout, assets, data.residents, data.saved),
    [layout, assets, data]
  );
  const plan =
    preview?.plan.source === layout && preview.locks === locks && preview.spare === spare
      ? preview.plan
      : undefined;
  const reserve = layout.world.reserveFloors ?? [];
  const ready = plan && plan.layout !== layout && plan.levels.length > 0;
  const count = data.residents.length;
  const waiting = busy || planning;
  async function prepare(restore = false) {
    setPlanning(true);
    setError('');
    setPreview(undefined);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      const result = await optimizeBuilding(layout, setups, assets, data.residents, data.saved, {
        restore,
        spare,
        locks,
      });
      setPreview({ plan: result, spare, locks });
      setLevel(
        restore
          ? result.levels.length - 1
          : Math.max(
              0,
              result.levels.findIndex((l) => l.changes.some((c) => c.previousName))
            )
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to check this building.');
    } finally {
      setPlanning(false);
    }
  }
  function apply() {
    if (!ready || disabled || waiting) return;
    onEdit({
      changed: true,
      layout: plan.layout,
      issues: [],
      message: 'Updated the draft. Undo restores the previous building.',
    });
    close();
  }
  return (
    <>
      <section className={styles.departments} aria-label="Building utilization">
        <div>
          <b>
            {count} {count === 1 ? 'agent' : 'agents'} · {count - usage.unseated} seated ·{' '}
            {usage.free} free desks
          </b>
          <span>
            {reserve.length} {reserve.length === 1 ? 'level' : 'levels'} in reserve ·{' '}
            {usage.floors.length} active
          </span>
        </div>
        <ul>
          {usage.floors.map((f, i) => (
            <li key={f.id}>
              <span>
                L{i + 1} · {f.name.replace(/^Level \d+\s*-\s*/i, '')}
              </span>
              {f.occupied} of {f.capacity} desks in use
              <meter
                min={0}
                max={Math.max(1, f.capacity)}
                value={f.occupied}
                aria-label={'Desk usage on ' + f.name}
              />
            </li>
          ))}
        </ul>
        <details className={styles.protection}>
          <summary>Department capacity</summary>
          <ul>
            {usage.teams.map((t) => (
              <li key={t.department}>
                <span>
                  {t.department}
                  <small>
                    {t.count} on team · {t.vacant} dedicated desks free
                  </small>
                </span>
                <b>{Math.max(0, t.count + spare - t.seated - t.vacant)} needed</b>
              </li>
            ))}
          </ul>
        </details>
        {usage.unseated > 0 && (
          <p role="status">
            {usage.unseated} without desks. Use Expand building if no vacant team rooms fit.
          </p>
        )}
      </section>
      <details className={styles.protection}>
        <summary>Room protection</summary>
        <p>
          Occupied rooms, workflow rooms and their contents stay protected. Lock additional rooms
          for this review.
        </p>
        <ul>
          {usage.floors.flatMap((f, i) =>
            f.rooms.map((r) => {
              const label = 'L' + (i + 1) + ' · ' + r.name;
              const action = locks.has(r.key) ? 'Release' : 'Protect';
              return (
                <li key={r.key}>
                  <span>
                    {label}
                    <small>
                      {r.occupied} / {r.capacity} desks
                    </small>
                  </span>
                  {r.protected ? (
                    <small>Protected</small>
                  ) : (
                    <button
                      type="button"
                      aria-label={action + ' ' + label}
                      aria-pressed={locks.has(r.key)}
                      onClick={() => toggle(r.key)}
                    >
                      {action}
                    </button>
                  )}
                </li>
              );
            })
          )}
        </ul>
      </details>
      {ready && (
        <>
          <Impact plan={plan} />
          {layout.world.maps.slice(plan.levels.length).map((floor) => (
            <details className={styles.protection} key={floor.id}>
              <summary>Inspect stored floor</summary>
              <p>
                {floor.name} · {floor.objects.length} items kept in place
              </p>
              <SetupPreview
                assets={assets}
                tile={layout.world.grid.tileSize}
                large
                floor={floor}
                room={{ x: 0, y: 0, ...floor.size }}
                parts={floor.objects}
              />
            </details>
          ))}
          <BuildingReview {...{ layout, assets, plan, level, setLevel }} />
        </>
      )}
      {(planning || error || plan?.message) && (
        <p role="status" className={styles.feedback}>
          {planning ? 'Checking all routes and assigned desks…' : error || plan?.message}
        </p>
      )}
      <div className={styles.row}>
        <button type="button" disabled={waiting || !count} onClick={() => void prepare()}>
          Preview optimization
        </button>
        {reserve.length > 0 && (
          <button type="button" disabled={waiting} onClick={() => void prepare(true)}>
            Preview restoration
          </button>
        )}
        {ready && (
          <button
            type="button"
            className={styles.primary}
            disabled={waiting || disabled}
            onClick={apply}
          >
            Apply optimization to draft
          </button>
        )}
      </div>
    </>
  );
}

function Impact({ plan }: { plan: Optimization }) {
  const { before, after } = plan;
  return (
    <section aria-label="Optimization impact" className={styles.impact}>
      {before.floors.slice(after.floors.length).map((f) => (
        <b key={f.id}>Reserve {f.name}</b>
      ))}
      {after.floors.slice(before.floors.length).map((f) => (
        <b key={f.id}>Restore {f.name}</b>
      ))}
      <span>
        Desks {before.stations.length} → {after.stations.length} · Unseated {before.unseated} →{' '}
        {after.unseated} · Assigned desks preserved
      </span>
      <small>Estimated trips to the nearest pantry, meeting room and lounge</small>
      <span>
        Routes {before.access.covered} → {after.access.covered} · Walking tiles{' '}
        {before.access.steps} → {after.access.steps} · Flights {before.access.flights} →{' '}
        {after.access.flights}
        {(before.access.outdoors > 0 || after.access.outdoors > 0) &&
          ' · Outdoor crossings ' + before.access.outdoors + ' → ' + after.access.outdoors}
      </span>
    </section>
  );
}
