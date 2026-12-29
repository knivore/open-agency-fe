'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useAgentContext } from './useAgentContext';
import { NativeSelect } from '@/components/library/shadcn/select';
import { SelectionDetails } from './SelectionDetails';
import { FloorDirectory } from './FloorDirectory';
import { useQuery } from '@tanstack/react-query';
import { Layers, Users, Plus, Minus, Scan, ListFilter } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { LiveCamera, readPreference, remember } from '../engine/rendering/liveCamera';
import { useGroundObjects } from './useGroundObjects';
import { FacilityVisit } from './FacilityVisit';
import { groupTrip, gardenScheduler } from './gardenTrip';
import { resolveGrounds } from '../world-sim/grounds';
import { visitFrame } from '../world-sim/journey';
import { Campus } from './Campus';
import { sites } from '../generation/campus';
import { skyAt } from './environment';
import { Weather, Lamps } from './Atmosphere';
import atmosphere from './Atmosphere.module.css';
import { ProjectRooms } from './ProjectRooms';
import { projectRooms } from './projects';
import { useFloorActivity } from './FloorActivity';
import { FloorMap, RoomPicker } from './FloorMap';
import { AppInlineState } from '@/components/app-shell/AppState';
import { SavedViews, useViews } from './SavedViews';
import type { Bookmark } from './preferences';
import { WorkHistory } from './WorkHistory';

import ObservatoryGameCanvas from '../components/ObservatoryGameCanvas';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { activeHandoff, createFloorSimulation, directorTargets } from './simulation';
import { useOfficeClock } from './useOfficeClock';
import bundled from '../layouts/publishedLayout.json';
import type { OfficeActivity, Work } from './activity';
import { placeRoster } from './placement';
import { HomeStation } from './HomeStation';
import { useSeating } from './useSeating';
import {
  advanceTrips,
  away,
  buildingRoutes,
  busy,
  floorStates,
  hosting,
  travelFloor,
  tripFloor,
  type Pulse,
  type Trip,
} from './floorTravel';
import { crossings } from '../engine/world/stairJourney';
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
  rosterReady: boolean;
  rosterPending: boolean;
  expanded: boolean;
  fullscreen: boolean;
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
  const offline = published.isError;
  const opening = published.isPending;
  const seating = useSeating(
    layout,
    assets,
    props.office.residents,
    props.rosterReady && !offline && !opening,
    accountId
  );
  if (opening || seating.opening || (props.rosterPending && !offline))
    return <AppInlineState variant="loading" title="Opening floor" />;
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
      offline={offline}
      seating={seating}
    />
  );
}

type Choice = {
  paused?: boolean;
  room?: string;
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
  seating,
  office,
  expanded,
  fullscreen,
  loading,
  layout,
  preference,
  offline,
}: Props & {
  layout: typeof fallback;
  preference: string;
  offline: boolean;
  seating: ReturnType<typeof useSeating>;
}) {
  const [choice, setChoice] = useState<Choice>(() => {
    const params = new URLSearchParams(expanded ? window.location.search : '');
    return {
      key: params.get('focus') ?? undefined,
      floor: params.get('floor') ?? readPreference(preference) ?? undefined,
    };
  });
  const clock = useOfficeClock(updateTravel);
  const views = useViews(accountId);
  const sky = skyAt(views.settings, clock.now);
  const [director, setDirector] = useState<{ since: number; lead?: string }>();
  const details = useRef<HTMLDivElement>(null);
  const revealSelection = useCallback(() => {
    // The dashboard and narrow layouts place the inspector below the canvas.
    // Only a deliberate selection should scroll, never a live update or tour.
    requestAnimationFrame(() => {
      const panel = details.current?.querySelector('section');
      panel?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
  }, []);
  const auto = !!director && !clock.reduced;
  if (director && clock.reduced) setDirector(undefined);
  const [explore, showGrounds] = useState(false);
  const choose = useCallback(
    (next: Choice) => {
      showGrounds(false);
      if (expanded) clearCameraLink();
      setDirector(undefined);
      setChoice(next);
      if (next.key || next.room) revealSelection();
    },
    [expanded, revealSelection]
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
  const organization = seating.data;
  const plan = useMemo(
    () => placeRoster(layout, JSON.parse(roster), assets, organization),
    [layout, roster, organization]
  );
  const assignments = useMemo(
    () => new Map(organization.assignments.map((a) => [a.id, a])),
    [organization]
  );
  const { maps, seats, ids } = plan;
  const grounds = useMemo(
    () =>
      resolveGrounds(
        sites(maps).map((s) => s.floors[0].id),
        layout.world.grounds
      ),
    [maps, layout]
  );
  const groundObjects = useGroundObjects(
    JSON.stringify(['open-agency', 'ground-objects', accountId, layout.world.id]),
    grounds
  );
  const [dismissed, dismiss] = useState<number>();
  const routes = useMemo(
    () => buildingRoutes(plan, assets, layout.world.grid.tileSize),
    [plan, layout]
  );
  const routine = useMemo(
    () => gardenScheduler([plan, assets, layout.world.grid.tileSize, grounds]),
    [plan, grounds, layout]
  );
  const idleVisit = useMemo(() => createIdleVisits(plan, routes), [plan, routes]);
  const [trips, setTrips] = useState<Trip[]>([]);
  // A new seating plan invalidates paths and reservations from the old one.
  if (trips.length && (clock.reduced || !maps.includes(trips[0].route.from))) setTrips([]);
  const { people } = office;
  const { rooms: projects, work } = useMemo(
    () => projectRooms(maps, seats, office.work),
    [maps, seats, office.work]
  );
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
      ? { ...trip.route.seat, floorId: tripFloor(trip).id, room: undefined }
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
  const requestedSeat = choice.paused ? undefined : seatFor(focusId);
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
  const activityControls = useFloorActivity(layout, !offline ? accountId : undefined);
  const focus = useSyncExternalStore(camera.subscribe, camera.current);
  const objectId = useSyncExternalStore(camera.subscribe, camera.currentObject);
  const selectedObject = floor.objects.find((o) => o.id === objectId);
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
    const outings = routine(
      views.settings.routine ?? 'off',
      sky.weather,
      work,
      clock,
      next,
      !offline && !loading,
      undefined,
      groundObjects.available
    );
    next.push(...outings);
    const idle = idleVisit(work, clock, next, !loading && !offline);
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
  const assignment = personId && assignments.get(personId);
  const item = current ?? (personId ? work.find((w) => w.agentId === personId) : undefined);
  const selectedKey = current?.key ?? (personId ? personKey(personId) : '');
  const outside = focusId && byAgent.get(focusId)?.outsideSince !== undefined;
  const outsideSince = focusId ? byAgent.get(focusId)?.outsideSince : undefined;
  const inGarden =
    expanded &&
    (explore || (outsideSince !== undefined && outsideSince !== dismissed && !choice.paused));
  const requestedAgent = outside ? undefined : requestedSeat?.agent.id;

  const toggleDirector = useCallback(() => {
    if (clock.reduced) return;
    if (expanded) clearCameraLink();
    if (auto || camera.currentObject()) camera.go({ kind: 'floor' }, true, true);
    setChoice({ floor: floor.id });
    setDirector(auto ? undefined : { since: clock.elapsed });
  }, [auto, clock.reduced, expanded, camera, floor.id, clock.elapsed]);
  useEffect(() => {
    return camera.connect({
      toggleDirector,
      inspectObject: () => {
        remember(preference, floor.id);
        choose({ floor: floor.id });
        revealSelection();
      },
      inspect: (agentId) => {
        const target = camera.current();
        const id = agentId && ids.get(agentId);
        remember(preference, floor.id);
        choose({
          floor: floor.id,
          room: target.kind === 'room' ? target.id : undefined,
          key: id ? personKey(id) : undefined,
        });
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
  }, [camera, floor, ids, maps, preference, choose, toggleDirector, revealSelection]);
  useEffect(() => {
    if (requestedAgent) {
      if (!auto) remember(preference, floor.id);
      const active = camera.current();
      if (active.kind !== 'agent' || active.id !== requestedAgent)
        camera.go({ kind: 'agent', id: requestedAgent }, true, auto);
    }
  }, [camera, requestedAgent, preference, floor.id, auto]);
  useEffect(() => {
    if (focus.kind === 'agent' && !following && !loading && !requestedAgent) {
      // An outdoor traveller is briefly absent from both indoor scenes.
      // Reframe without dismissing their selection or saving a new camera pose.
      camera.go({ kind: 'floor' }, !!outside, !!outside);
    }
  }, [camera, focus, following, loading, requestedAgent, outside]);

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
  };
  const agentContext = useAgentContext({
    camera,
    floor: present,
    ids,
    work,
    personId,
    selectedKey,
    now: clock.now,
    following: !auto && !!personId && following === personId,
    onInspect: inspect,
    onPause: () => {
      if (!personId) return;
      // Pin the visible coordinates while keeping the inspector and run context open.
      const pose = camera.viewport();
      camera.go(
        pose
          ? { kind: 'free', pose: { x: pose.x, y: pose.y, zoom: pose.zoom } }
          : { kind: 'floor' },
        true
      );
      choose({ key: selectedKey, floor: floor.id, paused: true });
    },
  });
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
      choose({
        floor: saved.floor,
        room: saved.kind === 'room' ? saved.id : undefined,
        bookmark: { ...saved },
      });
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
  const homeLabel = (id: string) => {
    const assignment = assignments.get(id);
    if (!assignment) return;
    if (!assignment.home) return 'No desk';
    // A travel label may refer to a different level from the permanent room.
    const seat = seats.get(id);
    return seat?.room ? 'Home in ' + seat.room : undefined;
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
  // Use the same arrival and departure times as the outdoor camera and activity list.
  const gardenActivity =
    travelling?.route.garden && travelling.outsideSince !== undefined
      ? visitFrame(travelling.route.garden, clock.elapsed - travelling.outsideSince).activity
      : undefined;
  const travelLabel = travelling?.route.garden
    ? travelling.phase === 'home'
      ? 'Returning to desk'
      : travelling.outsideSince === undefined
        ? 'Walking to garden'
        : 'Garden · ' + travelling.route.garden.item.kind
    : travelling &&
      {
        leaving:
          (travelling.outsideSince !== undefined
            ? 'Crossing campus to '
            : travelling.route.outward[travelling.leg ?? 0]?.depart.outdoor
              ? 'Walking to the gate for '
              : 'Taking the stairs to ') + travelling.route.to.name.split(' - ')[0],
        visiting:
          (travelling.route.automatic ? 'Break · ' : 'Visiting ') +
          (visiting ?? floor.name.split(' - ')[0]),
        returning: 'Returning to ' + travelling.route.from.name.split(' - ')[0],
        home: 'Returning to desk',
      }[travelling.phase];
  const [visitError, setVisitError] = useState<string>();
  const closeSelection = () => {
    stage.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    if (selectedObject) camera.selectObject(null);
    else camera.go({ kind: 'floor' });
  };
  const [browse, setBrowse] = useState(false);
  const [compact, setCompact] = useState(
    () => readPreference(preference + ':height') === 'compact'
  );
  const [mapVisible, setMapVisible] = useState(
    () => readPreference(preference + ':map') === 'show'
  );
  const wide = expanded || fullscreen;
  const switchFloor = (id: string) => {
    showGrounds(false);
    dismiss(outsideSince);
    remember(preference, id);
    if (id === floor.id) camera.go({ kind: 'floor' });
    else choose({ floor: id });
  };
  const selectFromList = (action: () => void) => {
    action();
    if (!wide) {
      setBrowse(false);
      requestAnimationFrame(() =>
        stage.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true })
      );
    }
  };
  return (
    <>
      <div className={styles.toolbar}>
        {!wide ? (
          <NativeSelect
            aria-label="Floor"
            className={styles.levelPicker}
            value={floor.id}
            onChange={(e) => switchFloor(e.target.value)}
          >
            {maps.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name.split(' - ')[0]}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <div className={styles.levels} role="group" aria-label="Floor">
            {maps.map((m) => (
              <Button
                variant="ghost"
                size="sm"
                type="button"
                key={m.id}
                aria-pressed={floor.id === m.id}
                title={m.name}
                onClick={() => switchFloor(m.id)}
              >
                <Layers size={15} />
                {m.name.split(' - ')[0]}
              </Button>
            ))}
          </div>
        )}
        <RoomPicker
          camera={camera}
          floor={present}
          auto={auto}
          reduced={clock.reduced}
          onAuto={toggleDirector}
        />
        {!wide && (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={browse}
            onClick={() => setBrowse(!browse)}
          >
            <ListFilter size={16} /> Browse
          </Button>
        )}
        {wide && (
          <span className={styles.population}>
            <Users size={15} />
            {present.agents.length} on floor
          </span>
        )}
      </div>

      {offline && <p role="status">Published floor unavailable. Showing the bundled office.</p>}
      {seating.failed && (
        <AppInlineState
          variant="error"
          title="Saved seating unavailable"
          actionLabel="Retry"
          onAction={seating.retry}
        />
      )}
      {wide && organization.assignments.some((a) => !a.home) && (
        <p role="status" className={styles.hint}>
          {organization.assignments.filter((a) => !a.home).length} without a permanent workstation.
          Add desks in the layout builder.
        </p>
      )}
      <div className={styles.body}>
        <div
          key={floor.id}
          ref={restoreFocus}
          className={styles.stage}
          data-night={sky.period === 'night' || undefined}
          data-ambient={views.settings.ambient || undefined}
        >
          {inGarden && (
            <Campus
              assets={assets}
              objects={groundObjects}
              full
              maps={maps}
              grounds={grounds}
              trips={trips}
              name={name}
              elapsed={clock.elapsed}
              selected={focusId}
              current={floor.id}
              sky={sky}
              onEnter={switchFloor}
              onExplore={() => {
                showGrounds(false);
                dismiss(outsideSince);
              }}
              onFollow={(id) => {
                inspect(personKey(id), id);
                dismiss(undefined);
                showGrounds(false);
              }}
            />
          )}
          <div
            style={
              inGarden
                ? { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', inset: 0 }
                : undefined
            }
            aria-hidden={inGarden}
            className={atmosphere.frame}
          >
            <ObservatoryGameCanvas
              key={JSON.stringify([
                floor.id,
                defaultRoom?.id,
                roomIds,
                roster,
                organization.revision,
              ])}
              liveCamera={camera}
              layout={scene}
              initialZoom="fit"
              viewportHeight={
                fullscreen
                  ? 'clamp(220px, 92cqw, calc(100dvh - 208px))'
                  : expanded
                    ? 'clamp(280px, 82cqw, 76vh)'
                    : compact
                      ? 'clamp(180px, 43cqw, 320px)'
                      : 'clamp(240px, 67cqw, 550px)'
              }
              allowPan={false}
              allowZoom={false}
              showDebugCoordinates={false}
              presentation="viewerCompact"
              liveStates={states}
            />
            <Weather sky={sky} />
            {sky.darkness > 0 && <Lamps camera={camera} floor={floor} darkness={sky.darkness} />}
          </div>
          <div className={styles.caption} style={inGarden ? { display: 'none' } : undefined}>
            <div role="group" aria-label="Zoom controls" className={styles.zoom}>
              <Button
                size="icon"
                variant="ghost"
                title="Zoom out"
                aria-label="Zoom out"
                onClick={() => camera.zoomBy(0.8)}
              >
                <Minus />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                title="Fit whole floor"
                aria-label="Fit whole floor"
                onClick={() => camera.go({ kind: 'floor' })}
              >
                <Scan />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                title="Zoom in"
                aria-label="Zoom in"
                onClick={() => camera.zoomBy(1.25)}
              >
                <Plus />
              </Button>
            </div>
            {wide && <span>{floor.name.split(' - ').at(-1)}</span>}
            <span>
              {work.filter((w) => here(w.agentId) && w.status === 'running').length} running ·{' '}
              {work.filter((w) => here(w.agentId) && w.approval).length} awaiting approval
            </span>
          </div>
          {wide && !inGarden && (
            <p className={styles.hint}>Select an agent, item or room to inspect it.</p>
          )}
        </div>
        <div ref={details} className={styles.details}>
          {expanded && (
            <Campus
              assets={assets}
              objects={groundObjects}
              maps={maps}
              current={floor.id}
              sky={sky}
              trips={trips}
              elapsed={clock.elapsed}
              grounds={grounds}
              name={name}
              onExplore={
                inGarden
                  ? undefined
                  : () => {
                      showGrounds(true);
                      stage.current?.scrollIntoView({ block: 'nearest' });
                    }
              }
              onEnter={switchFloor}
            />
          )}
          <SelectionDetails
            agentContext={agentContext}
            states={states}
            settledTile={camera.settledTile}
            tileSize={layout.world.grid.tileSize}
            floor={floor}
            assets={assets}
            object={selectedObject}
            room={
              focus.kind === 'room' && choice.room === focus.id
                ? floor.rooms.find((r) => r.id === focus.id)
                : undefined
            }
            item={item}
            person={person}
            agent={seat?.agent}
            location={
              (partner && !item
                ? 'Break with ' + name(partner) + (visiting ? ' · ' + visiting : '')
                : travelLabel) ??
              (visiting && visiting !== seat?.room ? 'Destination · ' + visiting : seat?.room)
            }
            breakStatus={gardenActivity}
            travelling={!!travelling}
            onClose={closeSelection}
            onRoom={(id) => camera.go({ kind: 'room', id })}
            onObject={(id) => camera.selectObject(id)}
            onAgent={(id) => {
              const personId = ids.get(id);
              if (personId) inspect(personKey(personId), personId);
            }}
          >
            {assignment && !auto && (
              <HomeStation
                key={JSON.stringify([assignment.id, organization.revision])}
                assignment={assignment}
                suggested={
                  office.residents.find((r) => r.id === assignment.id)?.department ??
                  assignment.department
                }
                data={organization}
                edit={expanded && seating.editable}
                pending={seating.saving}
                save={seating.save}
              />
            )}
            {wide &&
              personId &&
              !item &&
              !travelling &&
              !host &&
              !clock.reduced &&
              !busy(personId, work, clock.now) && (
                <>
                  {expanded && !loading && !offline && (
                    <FacilityVisit
                      available={groundObjects.available}
                      key={personId}
                      grounds={grounds}
                      peers={people.filter(
                        (p) =>
                          p.id !== personId &&
                          seats.has(p.id) &&
                          !byAgent.has(p.id) &&
                          !hosts.has(p.id) &&
                          !busy(p.id, work, clock.now)
                      )}
                      start={(stop, partner) => {
                        const group = groupTrip(
                          [plan, assets, layout.world.grid.tileSize, grounds],
                          partner ? [personId, partner] : [personId],
                          stop,
                          work,
                          clock,
                          trips
                        );
                        setVisitError(group.length ? undefined : personId);
                        if (!group.length) return;
                        dismiss(undefined);
                        inspect(personKey(personId), personId);
                        setTrips([...trips, ...group]);
                      }}
                    />
                  )}
                  {maps.map(
                    (target, index) =>
                      crossings(maps, floor, target).length > 0 && (
                        <Button
                          key={target.id}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const route = routes(personId, target.id, work, clock, trips);
                            setVisitError(route ? undefined : personId);
                            if (!route) return;
                            inspect(personKey(personId), personId);
                            setTrips([...trips, { route, phase: 'leaving', since: clock.elapsed }]);
                          }}
                        >
                          Visit Level {index + 1}
                        </Button>
                      )
                  )}
                  {visitError === personId && (
                    <p role="status">No shared space is reachable right now.</p>
                  )}
                </>
              )}
          </SelectionDetails>
          {expanded && (
            <ProjectRooms rooms={projects} maps={maps} open={openView} inspect={inspect} />
          )}
          {wide && item?.runId && (
            <WorkHistory key={item.runId} item={item} accountId={accountId} name={name} />
          )}
          {(wide || mapVisible) && (
            <FloorMap
              key={floor.id}
              controls={expanded && !inGarden ? activityControls : undefined}
              floor={present}
              camera={camera}
              states={states}
            />
          )}
          {accountId && (
            <SavedViews
              views={views}
              camera={camera}
              floor={floor.id}
              favourite={favourite}
              label={viewLabel}
              open={openView}
            >
              {!wide && (
                <div className={styles.widgetOptions}>
                  <div role="group" aria-label="Dashboard height" className={styles.sections}>
                    {['Standard', 'Compact'].map((label) => (
                      <Button
                        key={label}
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-pressed={compact === (label === 'Compact')}
                        onClick={() => {
                          setCompact(label === 'Compact');
                          remember(preference + ':height', label.toLowerCase());
                        }}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-pressed={mapVisible}
                    onClick={() => {
                      remember(preference + ':map', mapVisible ? 'hide' : 'show');
                      setMapVisible(!mapVisible);
                    }}
                  >
                    Mini-map · {mapVisible ? 'On' : 'Off'}
                  </Button>
                </div>
              )}
            </SavedViews>
          )}
          {wide && transfer && (
            <p className={styles.transfer} role="status">
              {transfer.completed ? 'Handoff complete' : 'Handoff'} · {name(transfer.from)} →{' '}
              {name(transfer.to)}
            </p>
          )}
          {(wide || browse) && (
            <FloorDirectory
              groups={{
                Agents: () =>
                  people.map((p) => ({
                    id: p.id,
                    title: p.name,
                    group: assignments.get(p.id)?.department ?? 'Visiting agents',
                    detail: [floorTitle(p.id) ?? 'Off floor', homeLabel(p.id), p.role]
                      .filter(Boolean)
                      .join(' · '),
                    selected: personId === p.id,
                    select: () => selectFromList(() => inspect(personKey(p.id), p.id)),
                  })),
                Work: () =>
                  work.map((w) => ({
                    id: w.key,
                    title: w.title,
                    detail: [w.agentId && name(w.agentId), w.status].filter(Boolean).join(' · '),
                    selected: w.key === selectedKey,
                    select: () => selectFromList(() => inspect(w.key, w.agentId)),
                  })),
                Items: () =>
                  floor.objects.map((o) => ({
                    id: o.id,
                    title:
                      assets.get(o.assetId)?.label.replace(/^Modern Office /i, '') ?? o.assetId,
                    detail: [
                      floor.rooms.find((r) => r.id === o.roomId)?.name,
                      o.position.x + ', ' + o.position.y,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                    selected: o.id === objectId,
                    select: () => selectFromList(() => camera.selectObject(o.id)),
                  })),
              }}
            />
          )}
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
        </div>
      </div>
    </>
  );
}
