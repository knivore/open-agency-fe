'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Layers, Users } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { LiveCamera, readPreference, remember } from '../engine/rendering/liveCamera';
import { FloorMap, RoomPicker } from './FloorMap';
import { AppInlineState } from '@/components/app-shell/AppState';
import { SavedViews, useViews } from './SavedViews';
import type { Bookmark } from './preferences';
import { WorkHistory } from './WorkHistory';
import { reviewPath } from '@/components/workspace/dashboard';
import ObservatoryGameCanvas from '../components/ObservatoryGameCanvas';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { activeHandoff, createFloorSimulation, directorTargets } from './simulation';
import { useOfficeClock } from './useOfficeClock';
import bundled from '../layouts/publishedLayout.json';
import type { OfficeActivity, Work } from './activity';
import { placeRoster } from './placement';
import {
  advanceTrips,
  away,
  buildingRoutes,
  busy,
  floorStates,
  hosting,
  travelFloor,
  type Pulse,
  type Trip,
} from './floorTravel';
import { createIdleVisits } from './idleVisits';
import styles from './live.module.css';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const fallback = validateObservatoryLayout(bundled).layout!;

async function publishedFloor({ signal }: { signal: AbortSignal }) {
  const response = await fetch('/api/observatory/published-layout', { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Layout unavailable');
  const { layout } = validateObservatoryLayout((await response.json()).layout);
  if (!layout?.world.maps.length) throw new Error('Invalid floor');
  return layout;
}

type Props = {
  recent: Work[];
  accountId?: string;
  office: OfficeActivity;
  expanded: boolean;
  loading: boolean;
};

export default function OfficeFloor(props: Props) {
  const { accountId, expanded } = props;
  const published = useQuery({
    queryKey: ['observatory', 'published-layout'],
    queryFn: publishedFloor,
    staleTime: 60000,
    retry: 1,
  });
  const layout = published.data ?? fallback;
  if (published.isPending) return <AppInlineState variant="loading" title="Opening floor" />;
  const preference = JSON.stringify([
    'open-agency',
    'camera',
    accountId,
    expanded ? 'full' : 'dashboard',
  ]);
  return (
    <LoadedOffice
      key={preference}
      {...props}
      layout={layout}
      preference={preference}
      offline={published.isError}
    />
  );
}

type Choice = {
  floor?: string;
  key?: string;
  bookmark?: Bookmark;
  landing?: { x: number; y: number; zoom: number };
};

// A deep link is only authoritative until the user takes over. Do not replay a stale
// run when a page is refreshed or the viewer is mounted for another layout.
function clearCameraLink() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('focus') && !url.searchParams.has('floor')) return;
  url.searchParams.delete('focus');
  url.searchParams.delete('floor');
  window.history.replaceState(null, '', url);
}

function LoadedOffice({
  accountId,
  recent,
  office,
  expanded,
  loading,
  layout,
  preference,
  offline,
}: Props & { layout: typeof fallback; preference: string; offline: boolean }) {
  const [choice, setChoice] = useState<Choice>(() => {
    const params = new URLSearchParams(expanded ? window.location.search : '');
    return {
      key: params.get('focus') ?? undefined,
      floor: params.get('floor') ?? readPreference(preference) ?? undefined,
    };
  });
  const clock = useOfficeClock(updateTravel);
  const views = useViews(accountId);
  const hour = new Date(clock.now).getHours();
  const night =
    views.settings.lighting === 'night' ||
    (views.settings.lighting === 'local' && (hour < 7 || hour >= 19));
  const [director, setDirector] = useState<{ since: number; lead?: string }>();
  const auto = !!director && !clock.reduced;
  if (director && clock.reduced) setDirector(undefined);
  const choose = useCallback(
    (next: Choice) => {
      if (expanded) clearCameraLink();
      setDirector(undefined);
      setChoice(next);
    },
    [expanded]
  );
  const stage = useRef<HTMLDivElement | null>(null);
  const keyboardCamera = useRef(false);
  // A followed workflow can change floors while the user has the camera focused.
  // Restore keyboard control only if the old canvas was removed during the switch.
  const restoreFocus = useCallback((node: HTMLDivElement | null) => {
    if (!node) keyboardCamera.current = !!stage.current?.contains(document.activeElement);
    stage.current = node;
    if (node && keyboardCamera.current && document.activeElement === document.body)
      node.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, []);
  // The seat plan must not change with each SSE update or React Query refresh.
  const roster = JSON.stringify(office.people.map(({ id, name }) => ({ id, name })));
  const plan = useMemo(() => placeRoster(layout, JSON.parse(roster), assets), [layout, roster]);
  const { maps, seats, ids } = plan;
  const routes = useMemo(
    () => buildingRoutes(plan, assets, layout.world.grid.tileSize),
    [plan, layout]
  );
  const idleVisit = useMemo(() => createIdleVisits(plan, routes), [plan, routes]);
  const [trips, setTrips] = useState<Trip[]>([]);
  // A new seating plan invalidates paths and reservations from the old one.
  if (trips.length && (clock.reduced || !maps.includes(trips[0].route.from))) setTrips([]);
  const { work, people } = office;
  const personKey = (id: string) => 'person:' + id;
  const byAgent = new Map(trips.map((trip) => [trip.route.id, trip]));
  const hosts = new Map(
    trips.flatMap((t) => {
      const host = hosting(t);
      return host ? [[host, t] as const] : [];
    })
  );
  const seatFor = (id?: string) => {
    if (!id) return;
    const trip = byAgent.get(id);
    return trip && away(trip)
      ? { ...trip.route.seat, floorId: trip.route.to.id, room: undefined }
      : seats.get(id);
  };
  const live = work.find((w) => w.key === choice.key);
  const current = live ?? recent.find((w) => w.key === choice.key);
  const targets = directorTargets(work, clock.now).filter((id) => seats.has(id));
  const candidates = targets.length
    ? targets
    : people.filter((p) => seats.has(p.id)).map((p) => p.id);
  // Start each tour at its highest priority subject. Give a new lead (such as
  // the next participant in a handoff) a full shot even late in the cycle.
  const lead = candidates[0];
  if (auto && director && director.lead !== lead) setDirector({ since: clock.elapsed, lead });
  const shot = director ? Math.floor((clock.elapsed - director.since) / 14000) : 0;
  const focusId = auto
    ? candidates[shot % candidates.length]
    : (people.find((p) => personKey(p.id) === choice.key)?.id ?? current?.agentId);
  const requestedSeat = seatFor(focusId);
  // A linked run can finish while its agent is being followed. Keep the last visited floor.
  if (!auto && requestedSeat && requestedSeat.floorId !== choice.floor) {
    setChoice({ ...choice, floor: requestedSeat.floorId });
  }
  const floor = maps.find((m) => m.id === (requestedSeat?.floorId ?? choice.floor)) ?? maps[0];
  const present = useMemo(() => travelFloor(floor, trips), [floor, trips]);
  const here = (id?: string) => seatFor(id)?.floorId === floor.id;
  // Roster refreshes can rebuild Phaser, but only a different layout should reset the camera.
  const roomIds = JSON.stringify(floor.rooms.map((room) => room.id));
  const defaultRoom = useMemo(() => {
    const occupied = new Set(floor.agents.map((agent) => agent.roomId));
    const rooms = occupied.size ? floor.rooms.filter((room) => occupied.has(room.id)) : floor.rooms;
    return (
      rooms.find((room) => room.id.endsWith('common-work')) ??
      rooms
        .filter((room) => room.kind === 'workspace')
        .sort((a, b) => b.bounds.width * b.bounds.height - a.bounds.width * a.bounds.height)[0] ??
      rooms[0] ??
      floor.rooms[0]
    );
  }, [floor]);
  const camera = useMemo(
    () =>
      new LiveCamera(preference + ':' + floor.id, !expanded, defaultRoom?.id, JSON.parse(roomIds)),
    [preference, expanded, floor.id, defaultRoom?.id, roomIds]
  );
  const focus = useSyncExternalStore(camera.subscribe, camera.current);
  // Route independent handoffs in the same pulse, including any reservations
  // just made by an earlier task. Only the selected agent moves the camera.
  function updateTravel(clock: Pulse) {
    const next = advanceTrips(trips, work, clock, floor, camera);
    for (const task of work) {
      const edge = activeHandoff(task, clock.now);
      if (!edge || edge.completed) continue;
      const destination = seats.get(edge.to)?.floorId;
      if (!destination || destination === seats.get(edge.from)?.floorId) continue;
      const route = routes(edge.from, destination, work, clock, next, task);
      if (route) next.push({ route, phase: 'leaving', since: clock.elapsed });
    }
    // Let real work claim people and seats before arranging a break.
    const idle = idleVisit(work, clock, next, !loading);
    if (idle) next.push(idle);
    if (next.length !== trips.length || next.some((t, i) => t !== trips[i])) setTrips(next);
  }
  useEffect(() => {
    if (choice.landing && choice.floor === floor.id)
      camera.go(
        choice.landing.zoom <= 1.001 ? { kind: 'floor' } : { kind: 'free', pose: choice.landing },
        true,
        true
      );
  }, [choice.landing, choice.floor, camera, floor.id]);
  // A bookmark may switch levels. Restore its tile coordinates only after
  // constructing the correct camera, without saving the previous level's pose.
  useEffect(() => {
    const saved = choice.bookmark;
    if (!saved || saved.kind === 'agent' || saved.floor !== floor.id) return;
    camera.go(
      saved.kind === 'room' ? { kind: 'room', id: saved.id } : { kind: 'free', pose: saved.pose },
      true
    );
  }, [camera, choice.bookmark, floor.id]);
  const following =
    focus.kind === 'agent' && present.agents.some((a) => a.id === focus.id)
      ? ids.get(focus.id)
      : undefined;
  const personId = current && !live ? undefined : (focusId ?? following);
  const person = people.find((p) => p.id === personId);
  const seat = seatFor(personId);
  const item = current ?? (personId ? work.find((w) => w.agentId === personId) : undefined);
  const selectedKey = current?.key ?? (personId ? personKey(personId) : '');
  const requestedAgent = requestedSeat?.agent.id;

  const toggleDirector = useCallback(() => {
    if (clock.reduced) return;
    if (expanded) clearCameraLink();
    if (auto) camera.go({ kind: 'floor' }, true, true);
    setChoice({ floor: floor.id });
    setDirector(auto ? undefined : { since: clock.elapsed });
  }, [auto, clock.reduced, expanded, camera, floor.id, clock.elapsed]);
  useEffect(() => {
    return camera.connect({
      toggleDirector,
      inspect: (agentId) => {
        const id = agentId && ids.get(agentId);
        remember(preference, floor.id);
        choose({ floor: floor.id, key: id ? personKey(id) : undefined });
      },
      takeStairs: (flight, zoom) => {
        const next = maps.find((m) => m.id === flight.destination);
        const back = next?.stairs?.find((f) => f.destination === floor.id);
        if (!next || !back) return;
        remember(preference, next.id);
        choose({ floor: next.id, landing: { x: back.x + back.width / 2, y: back.y + 0.5, zoom } });
      },
      changeFloor: (step) => {
        const next = maps[maps.indexOf(floor) + step];
        if (!next) return;
        remember(preference, next.id);
        choose({ floor: next.id });
        // A keyboard floor switch replaces the canvas. Keep the next shortcut in the office.
        requestAnimationFrame(() =>
          stage.current
            ?.querySelector<HTMLElement>('[tabindex="0"]')
            ?.focus({ preventScroll: true })
        );
      },
    });
  }, [camera, floor, ids, maps, preference, choose, toggleDirector]);
  useEffect(() => {
    if (requestedAgent) {
      if (!auto) remember(preference, floor.id);
      const active = camera.current();
      if (active.kind !== 'agent' || active.id !== requestedAgent)
        camera.go({ kind: 'agent', id: requestedAgent }, true, auto);
    }
  }, [camera, requestedAgent, preference, floor.id, auto]);
  useEffect(() => {
    if (focus.kind === 'agent' && !following && !loading && !requestedAgent)
      camera.go({ kind: 'floor' });
  }, [camera, focus, following, loading, requestedAgent]);

  // Narrow layouts place the roster below the game. After a deliberate choice,
  // bring the new floor into view once. Live events must never scroll the page.
  const revealCamera = () => {
    requestAnimationFrame(() => {
      const bounds = stage.current?.getBoundingClientRect();
      if (bounds && bounds.top < 0 && bounds.height < window.innerHeight) {
        stage.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }
    });
  };
  const inspect = (key: string, id?: string) => {
    const next = seatFor(id);
    if (!next) camera.go({ kind: 'floor' }, true);
    choose({ key, floor: next?.floorId ?? floor.id });
    if (next) revealCamera();
  };
  const favourite: Bookmark | undefined =
    focus.kind === 'agent' && following
      ? { kind: 'agent', id: following }
      : focus.kind === 'room'
        ? { kind: 'room', floor: floor.id, id: focus.id }
        : undefined;
  const openView = (saved: Bookmark) => {
    if (saved.kind === 'agent') inspect(personKey(saved.id), saved.id);
    else {
      remember(preference, saved.floor);
      choose({ floor: saved.floor, bookmark: { ...saved } });
      revealCamera();
    }
  };
  const viewLabel = (saved: Bookmark) => {
    if (saved.kind === 'agent')
      return people.find((p) => p.id === saved.id && seats.has(p.id))?.name;
    const map = maps.find((m) => m.id === saved.floor);
    if (!map) return;
    const title =
      saved.kind === 'room' ? map.rooms.find((r) => r.id === saved.id)?.name : saved.name;
    if (title) return title + ' · ' + map.name.split(' - ')[0];
  };
  const floorTitle = (id: string) => {
    if (hosts.get(id)?.phase === 'visiting') return 'On break';
    const trip = byAgent.get(id);
    if (trip) {
      const { from, to } = trip.route;
      switch (trip.phase) {
        case 'leaving':
          return 'To ' + to.name.split(' - ')[0];
        case 'visiting':
          if (trip.route.automatic) return 'Break · ' + to.name.split(' - ')[0];
          return 'Visiting ' + to.name.split(' - ')[0];
        case 'returning':
          return 'Back to ' + from.name.split(' - ')[0];
        case 'home':
          return 'To desk · ' + from.name.split(' - ')[0];
      }
    }
    return maps.find((m) => m.id === seats.get(id)?.floorId)?.name.split(' - ')[0];
  };
  const label = (w: Work) =>
    [people.find((p) => p.id === w.agentId)?.name || w.agentId, w.title, w.status]
      .filter(Boolean)
      .join(' · ');

  // Phaser owns the mutable position/status of the visible floor. Leave the query cache and
  // the stable home positions untouched when it walks a sprite back to a chair.
  const scene = useMemo(
    () =>
      structuredClone({
        ...layout,
        world: { ...layout.world, grid: { ...layout.world.grid, size: floor.size }, maps: [floor] },
      }),
    [layout, floor]
  );

  const simulate = useMemo(
    () => createFloorSimulation(floor, ids, assets, layout.world.grid.tileSize),
    [floor, ids, layout]
  );
  const states = useMemo(
    () => floorStates(floor, simulate, work, clock, trips),
    [floor, work, simulate, clock, trips]
  );
  const transfer = work.find(
    (w) => activeHandoff(w, clock.now) && (here(w.handoff?.from) || here(w.handoff?.to))
  )?.handoff;
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const taskState = states.find((s) => s.agentId === seat?.agent.id);
  const destination = floor.objects.find((o) => o.id === taskState?.targetObjectId)?.roomId;
  const visiting = floor.rooms.find((room) => room.id === destination)?.name;
  const travelling = personId ? byAgent.get(personId) : undefined;
  const host = personId ? hosts.get(personId) : undefined;
  const partner =
    host?.phase === 'visiting'
      ? host.route.id
      : travelling?.phase === 'visiting'
        ? travelling.route.companion
        : undefined;
  const travelLabel =
    travelling &&
    {
      leaving: 'Taking the stairs to ' + travelling.route.to.name.split(' - ')[0],
      visiting:
        (travelling.route.automatic ? 'Break · ' : 'Visiting ') +
        (visiting ?? floor.name.split(' - ')[0]),
      returning: 'Returning to ' + travelling.route.from.name.split(' - ')[0],
      home: 'Returning to desk',
    }[travelling.phase];
  const [visitError, setVisitError] = useState<string>();
  return (
    <>
      {expanded && (
        <>
          <div className={styles.toolbar}>
            <div className={styles.levels} role="group" aria-label="Floor">
              {maps.map((m) => (
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  key={m.id}
                  aria-pressed={floor.id === m.id}
                  title={m.name}
                  onClick={() => {
                    remember(preference, m.id);
                    if (m.id === floor.id) camera.go({ kind: 'floor' });
                    else choose({ floor: m.id });
                  }}
                >
                  <Layers size={15} />
                  {m.name.split(' - ')[0]}
                </Button>
              ))}
            </div>
            <RoomPicker
              camera={camera}
              floor={present}
              auto={auto}
              reduced={clock.reduced}
              onAuto={toggleDirector}
            />
            <span className={styles.population}>
              <Users size={15} />
              {present.agents.length} on floor
            </span>
          </div>

          {offline && <p role="status">Published floor unavailable. Showing the bundled office.</p>}
        </>
      )}
      <div className={styles.body}>
        <div
          key={floor.id}
          ref={restoreFocus}
          className={styles.stage}
          data-night={night || undefined}
          data-ambient={views.settings.ambient || undefined}
        >
          <ObservatoryGameCanvas
            key={JSON.stringify([floor.id, defaultRoom?.id, roomIds, roster])}
            liveCamera={camera}
            layout={scene}
            initialZoom="fit"
            viewportHeight={expanded ? 'clamp(280px, 82cqw, 76vh)' : 'clamp(240px, 67cqw, 550px)'}
            allowPan={false}
            allowZoom={false}
            showDebugCoordinates={false}
            presentation="viewerCompact"
            liveStates={states}
          />
          {expanded && (
            <div className={styles.caption}>
              <span>{floor.name.split(' - ').at(-1)}</span>
              <span>
                {work.filter((w) => here(w.agentId) && w.status === 'running').length} running ·{' '}
                {work.filter((w) => here(w.agentId) && w.approval).length} awaiting approval
              </span>
            </div>
          )}
        </div>
        {expanded && (
          <div className={styles.details}>
            <FloorMap floor={present} camera={camera} states={states} />
            {accountId && (
              <SavedViews
                views={views}
                camera={camera}
                floor={floor.id}
                favourite={favourite}
                label={viewLabel}
                open={openView}
              />
            )}
            {transfer && (
              <p className={styles.transfer} role="status">
                {transfer.completed ? 'Handoff complete' : 'Handoff'} · {name(transfer.from)} →{' '}
                {name(transfer.to)}
              </p>
            )}
            {(item || person) && (
              <div className={styles.focus} aria-live="polite">
                <strong>{item?.title ?? person?.name}</strong>
                <p>
                  {[
                    item && !item.endedAt && (!current || live)
                      ? person?.name || personId || 'No agent assigned'
                      : undefined,
                    item?.endedAt && Number.isFinite(Date.parse(item.endedAt))
                      ? new Date(item.endedAt).toLocaleString()
                      : undefined,
                    (partner && !item
                      ? 'Break with ' + name(partner) + (visiting ? ' · ' + visiting : '')
                      : travelLabel) ??
                      (visiting && visiting !== seat?.room
                        ? 'Destination · ' + visiting
                        : seat?.room),
                    item?.status ?? (travelling ? undefined : 'Idle'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {personId &&
                  !item &&
                  !travelling &&
                  !host &&
                  !clock.reduced &&
                  !busy(personId, work, clock.now) && (
                    <>
                      {floor.stairs?.map((flight) => (
                        <Button
                          key={flight.destination}
                          type="button"
                          size="sm"
                          variant="ghost"
                          className={styles.open}
                          onClick={() => {
                            const route = routes(personId, flight.destination, work, clock, trips);
                            setVisitError(route ? undefined : personId);
                            if (!route) return;
                            inspect(personKey(personId), personId);
                            setTrips([...trips, { route, phase: 'leaving', since: clock.elapsed }]);
                          }}
                        >
                          Visit Level {flight.level}
                        </Button>
                      ))}
                      {visitError === personId && (
                        <p role="status">No shared space is reachable right now.</p>
                      )}
                    </>
                  )}
                {item && (
                  <Link
                    href={
                      item.approval || item.reviewId
                        ? reviewPath(item.reviewId, item.runId)
                        : '/runs/' + encodeURIComponent(item.runId!)
                    }
                    className={styles.open}
                  >
                    {item.approval || item.reviewId ? 'Review request' : 'View run'}{' '}
                    <ArrowUpRight size={16} />
                  </Link>
                )}
              </div>
            )}
            {item?.runId && (
              <WorkHistory key={item.runId} item={item} accountId={accountId} name={name} />
            )}
            <div className={styles.roster}>
              <h3>Active work ({work.length})</h3>
              {work.map((w) => (
                <Button
                  key={w.key}
                  variant="ghost"
                  aria-pressed={w.key === selectedKey}
                  title={
                    w.runId && !w.key.startsWith('approval:')
                      ? 'Follow this run across agents'
                      : undefined
                  }
                  onClick={() => inspect(w.key, w.agentId)}
                >
                  {label(w)}
                </Button>
              ))}
              {recent.length > 0 && (
                <details className={styles.recent}>
                  <summary>Recent runs ({recent.length})</summary>
                  {recent.map((r) => (
                    <Button
                      key={r.key}
                      variant="ghost"
                      aria-pressed={r.key === selectedKey}
                      onClick={() => inspect(r.key)}
                    >
                      {r.title}
                      <span>{r.status}</span>
                    </Button>
                  ))}
                </details>
              )}
              <h3>Agents ({people.length})</h3>
              {people.map((p) => (
                <Button
                  key={p.id}
                  variant="ghost"
                  aria-pressed={personId === p.id}
                  onClick={() => inspect(personKey(p.id), p.id)}
                >
                  {p.name}
                  <span>{floorTitle(p.id) ?? 'Off floor'}</span>
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
