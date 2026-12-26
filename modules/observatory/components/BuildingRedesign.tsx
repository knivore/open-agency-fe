import { useEffect, useMemo, useRef, useState } from 'react';
import { NativeSelect } from '@/components/library/shadcn/select';
import { buildingSize, maxDesks, type Brief } from '../generation/buildingPlan';
import { generateBuilding, residentsOf } from '../generation/generateBuilding';
import { useBuildingTeams } from './useBuildingTeams';
import { DepartmentSummary } from './DepartmentSummary';
import { expandBuilding, expansionNeeds } from '../generation/expandBuilding';

import { BuildingBrief, TeamSpares } from './BuildingBrief';
import { passage } from '../engine/world/stairs';
import { redesignBuilding, traceWalk, type BuildingProposal } from '../generation/redesignBuilding';
import type { FurnishingDensity } from '../generation/furnishRoom';
import { changedRooms, FloorComparison, type RedesignProps } from './FloorRedesign';
import styles from './SetupLibrary.module.css';

function paint() {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
}

type Props = RedesignProps & { generate?: boolean; expand?: boolean };
export function BuildingRedesign(props: Props) {
  const [live, setLive] = useState(false);
  const roster = useBuildingTeams(
    props.layout.world.id,
    !!props.expand || (live && !!props.generate),
    props.expand
  );
  const [settings, setBrief] = useState<Brief>(() => ({
    desks: Math.min(maxDesks, Math.max(residentsOf(props.layout).length, 6)),
    levels: 0,
    arrangement: 'auto',
  }));
  const [density, setDensity] = useState<FurnishingDensity>('balanced');
  const brief = useMemo(
    () => ({ ...settings, teams: live ? (roster.teams ?? []) : undefined }),
    [settings, live, roster.teams]
  );
  // Generation depends on team counts. Expansion also depends on identities
  // and the saved seating revision, even between two equal-sized rosters.
  return (
    <BuildingPlanner
      key={
        props.expand
          ? JSON.stringify([roster.roster?.residents, roster.roster?.revision])
          : live
            ? JSON.stringify(roster.teams ?? [])
            : 'manual'
      }
      {...props}
      live={live || !!props.expand}
      onLive={setLive}
      roster={roster}
      brief={brief}
      setBrief={setBrief}
      density={density}
      setDensity={setDensity}
    />
  );
}

function BuildingPlanner({
  live,
  onLive,
  roster,
  brief,
  setBrief,
  density,
  setDensity,
  layout,
  map,
  assets,
  setups,
  disabled,
  onEdit,
  close,
  generate = false,
  expand = false,
}: Props & {
  live: boolean;
  onLive: (live: boolean) => void;
  roster: ReturnType<typeof useBuildingTeams>;
  brief: Brief;
  setBrief: (brief: Brief) => void;
  density: FurnishingDensity;
  setDensity: (density: FurnishingDensity) => void;
}) {
  const { grid } = layout.world;
  const residents = residentsOf(layout).length;
  const data = roster.roster;
  const needs = useMemo(
    () =>
      expand && data
        ? expansionNeeds(layout, assets, data.residents, data.saved, brief.spare)
        : undefined,
    [expand, data, layout, assets, brief.spare]
  );
  const shortage = needs?.teams.reduce((sum, t) => sum + t.needed, 0) ?? 0;
  const [preview, setPreview] = useState<BuildingProposal>();
  const [level, setLevel] = useState(() =>
    generate ? 0 : layout.world.maps.findIndex((m) => m.id === map.id)
  );
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [variant, setVariant] = useState(0);
  const [journey, setJourney] = useState<[number, number]>();
  const active = useRef(false);
  const tabs = useRef<HTMLElement>(null);
  // On narrow screens the first changed floor may start outside the strip.
  useEffect(() => {
    if (!expand || !preview) return;
    const nav = tabs.current;
    const target = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (nav && target) {
      const rect = target.getBoundingClientRect();
      const box = nav.getBoundingClientRect();
      if (rect.left < box.left || rect.right > box.right)
        nav.scrollLeft += rect.left - box.left - 2;
    }
  }, [expand, level, preview]);
  useEffect(
    () => () => {
      active.current = false;
    },
    [layout]
  );
  const plan = preview?.source === layout ? preview : undefined;
  const maps = plan?.layout.world.maps ?? layout.world.maps;
  const floor = plan?.levels[level];
  const rooms = maps.flatMap((m) => m.rooms).filter((r) => !passage(r));
  const changed = plan?.levels.flatMap(changedRooms) ?? [];
  const stops = useMemo(
    () =>
      plan?.levels.flatMap((l, i) =>
        l.changes.map((c) => ({
          level: i,
          room: c.id,
          // An inserted floor can leave an old level number in an authored room name.
          label: 'L' + (i + 1) + ' · ' + c.name.replace(/^Level \d+\s+(.+)/i, '$1'),
        }))
      ) ?? [],
    [plan]
  );
  const route = useMemo(
    () =>
      plan && journey
        ? traceWalk(plan.levels, assets, grid.tileSize, stops[journey[0]], stops[journey[1]])
        : undefined,
    [plan, journey, assets, grid.tileSize, stops]
  );
  function reset() {
    setPreview(undefined);
    setJourney(undefined);
    setVariant(0);
    setError('');
    if (generate) setLevel(0);
  }
  async function prepare() {
    if (active.current || (expand && !data)) return;
    active.current = true;
    setStatus('Checking all levels…');
    setPreview(undefined);
    setJourney(undefined);
    setError('');
    try {
      await paint();
      if (!active.current) return;
      const count = generate ? buildingSize(brief, residents).levels : maps.length;
      const progress = async (name: string, i: number) => {
        setStatus('Planning level ' + (i + 1) + ' of ' + count + ' · ' + name);
        await paint();
        if (!active.current) throw Error('Preview closed');
      };
      const result =
        expand && data
          ? await expandBuilding(
              layout,
              setups,
              assets,
              data.residents,
              data.saved,
              brief.spare,
              variant,
              async (message) => {
                setStatus(message);
                await paint();
                if (!active.current) throw Error('Preview closed');
              }
            )
          : generate
            ? await generateBuilding(layout, setups, assets, brief, density, variant, progress)
            : await redesignBuilding(layout, setups, assets, density, variant, progress);
      if (generate) setLevel(0);
      if (expand)
        setLevel(
          Math.max(
            0,
            result.levels.findIndex((l) => changedRooms(l).length > 0)
          )
        );
      setPreview(result);
      setVariant((v) => v + 1);
    } catch (e) {
      if (active.current)
        setError(e instanceof Error ? e.message : 'Could not preview the building.');
    } finally {
      active.current = false;
      setStatus('');
    }
  }
  function apply() {
    if (!plan || plan.layout === layout || disabled || status) return;
    onEdit({
      changed: true,
      issues: [],
      layout: plan.layout,
      message: expand
        ? 'Added ' +
          shortage +
          (shortage === 1 ? ' workstation.' : ' workstations.') +
          ' Undo restores the previous building.'
        : generate
          ? 'Generated ' +
            maps.length +
            (maps.length === 1 ? ' level.' : ' levels.') +
            ' Undo restores the previous building.'
          : 'Redesigned ' +
            changed.length +
            (changed.length === 1 ? ' room' : ' rooms') +
            ' in the building.',
    });
    close();
  }
  const busy = !!status;
  const missingRoster = live && !roster.teams?.length;
  const size = useMemo(
    () => (generate && plan ? buildingSize(brief, residents) : undefined),
    [generate, plan, brief, residents]
  );
  const updateBrief = (b: Brief) => {
    setBrief({ ...b, teams: undefined });
    reset();
  };
  const densityPicker = (
    <label>
      Density
      <NativeSelect
        aria-label="Density"
        disabled={busy}
        value={density}
        onChange={(e) => {
          setDensity(e.target.value as FurnishingDensity);
          reset();
        }}
      >
        <option value="open">Open</option>
        <option value="balanced">Balanced</option>
        <option value="detailed">Detailed</option>
      </NativeSelect>
    </label>
  );
  return (
    <section
      aria-busy={busy}
      className={styles.form + ' ' + styles.redesign + ' ' + styles.building}
    >
      {expand && (
        <div className={styles.planningMode}>
          <TeamSpares brief={brief} disabled={busy} onChange={updateBrief} />

          <p>
            {brief.spare
              ? 'Saved desks stay in place. Each team gets dedicated desks for unassigned agents plus its spares.'
              : 'Keep furniture and assigned desks in place. Use available space before adding floors.'}
          </p>
          <button
            type="button"
            onClick={() => void roster.refresh()}
            disabled={busy || roster.refreshing}
          >
            Refresh roster
          </button>
        </div>
      )}
      {generate && (
        <div className={styles.planningMode}>
          <label>
            Plan for
            <NativeSelect
              aria-label="Plan for"
              disabled={busy}
              value={live ? 'live' : 'manual'}
              onChange={(e) => onLive(e.target.value === 'live')}
            >
              <option value="manual">Manual headcount</option>
              <option value="live">Live departments</option>
            </NativeSelect>
          </label>
          {live ? (
            <p>
              Uses current roles and your saved department choices. Live agent identities stay out
              of the draft.
            </p>
          ) : (
            <p>Choose your own capacity or use live departments to give each team its own space.</p>
          )}
          {live && (
            <button
              type="button"
              disabled={busy || roster.refreshing}
              onClick={() => void roster.refresh()}
            >
              Refresh roster
            </button>
          )}
        </div>
      )}
      {generate && (
        <BuildingBrief brief={brief} residents={residents} disabled={busy} onChange={updateBrief}>
          {densityPicker}
        </BuildingBrief>
      )}
      {live &&
        (missingRoster ? (
          <p role="status" className={styles.feedback}>
            {roster.unavailable
              ? 'Could not load the complete roster. Refresh to try again.'
              : roster.teams
                ? expand
                  ? 'No active agents to plan for.'
                  : 'No active agents. Choose manual headcount to plan an empty office.'
                : 'Reading live departments…'}
          </p>
        ) : expand && needs ? (
          <section className={styles.departments} aria-label="Department capacity">
            <div>
              <b>
                {data?.residents.length} {data?.residents.length === 1 ? 'agent' : 'agents'} ·{' '}
                {shortage
                  ? shortage + (shortage === 1 ? ' new desk planned' : ' new desks planned')
                  : 'Enough desks for every team'}
              </b>
              <span>
                {needs.stations.length} reachable desks · {needs.free} free after seating
              </span>
            </div>
            <ul>
              {needs.teams.map((t) => (
                <li key={t.department}>
                  <span>{t.department}</span>
                  {t.count} {t.count === 1 ? 'agent' : 'agents'} ·{' '}
                  {t.needed ? 'Add ' + t.needed : 'Covered'}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <DepartmentSummary
            teams={brief.teams!}
            spare={brief.spare ?? 0}
            residents={residents}
            programs={size?.programs}
          />
        ))}
      {((!generate && !expand) || floor) && (
        <div className={generate || expand ? styles.briefStats : styles.floorControls}>
          <div>
            <b>
              {maps.length} {maps.length === 1 ? 'level' : 'levels'} · {rooms.length}{' '}
              {rooms.length === 1 ? 'room' : 'rooms'}
              {generate
                ? ' · ' +
                  (size?.desks ?? brief.desks) +
                  (live
                    ? size?.desks === 1
                      ? ' planned desk'
                      : ' planned desks'
                    : brief.desks === 1
                      ? ' team workstation'
                      : ' team workstations')
                : floor
                  ? ' · ' + changed.length + ' changed'
                  : ''}
            </b>
            {floor ? (
              <p>
                {maps.length === 1
                  ? 'Single floor'
                  : maps.length -
                    1 +
                    ' stair ' +
                    (maps.length === 2 ? 'connection' : 'connections') +
                    ' checked both ways'}{' '}
                · One draft edit
              </p>
            ) : (
              <p>Plan every floor together. Keep existing walls, named rooms and assigned desks.</p>
            )}
          </div>
          {!generate && !expand && densityPicker}
        </div>
      )}
      {floor && plan ? (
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
                    {expand && i >= layout.world.maps.length
                      ? 'New floor · ' + l.changes.length + ' rooms'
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
      ) : (
        !busy &&
        (expand ? (
          shortage > 0 && (
            <p className={styles.feedback}>
              The preview checks walking paths and stairs. Applying it makes one undoable draft
              edit. Publishing is separate.
            </p>
          )
        ) : live ? (
          !missingRoster && (
            <p className={styles.feedback}>
              Large teams get multiple rooms. Each room fits up to six desks, with up to four team
              rooms and twelve desks per level.
            </p>
          )
        ) : generate ? (
          <p className={styles.feedback}>
            {residents
              ? 'The ' +
                residents +
                ' draft ' +
                (residents === 1
                  ? 'agent keeps their identity and gets a new desk. '
                  : 'agents keep their identities and get new desks. ')
              : ''}
            Automatic sizing plans up to six team desks per level. A selected level count can fit up
            to twelve per floor. Room sizes, shapes and shared facilities follow the seating plan.
          </p>
        ) : (
          <p className={styles.feedback}>
            Empty rooms with generic names can become workspaces, meeting rooms or shared
            facilities. Review each floor and its walking paths before applying the whole building.
          </p>
        ))
      )}
      {(status || error || plan?.message) && (
        <p role="status" className={styles.feedback}>
          {status || error || plan?.message}
        </p>
      )}
      {generate && floor && (
        <p className={styles.replaceNote}>
          Replaces all draft floors in one undoable edit. Publishing is separate.
        </p>
      )}
      <div className={styles.row}>
        <button
          type="button"
          onClick={prepare}
          disabled={
            busy ||
            missingRoster ||
            (expand ? !shortage || roster.refreshing : !generate && !rooms.length)
          }
        >
          {busy
            ? 'Planning…'
            : expand
              ? floor
                ? 'Try another'
                : 'Preview expansion'
              : generate && floor
                ? 'Generate another'
                : 'Preview building'}
        </button>
        {floor && plan && plan.layout !== layout && (
          <button
            type="button"
            className={styles.primary}
            disabled={disabled || busy || (expand && roster.refreshing)}
            onClick={apply}
          >
            {expand
              ? 'Apply expansion to draft'
              : generate
                ? 'Replace draft building'
                : 'Apply building to draft'}
          </button>
        )}
      </div>
    </section>
  );
}
