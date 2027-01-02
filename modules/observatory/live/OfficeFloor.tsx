'use client';

import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { requestAssistantOpen } from '@/lib/assistant/events';
import { useRegisterAssistantPageContext } from '@/components/assistant/AssistantPageContext';
import { officeContext } from './officeContext';
import { useAgentContext } from './useAgentContext';
import { OfficeDisplays } from './OfficeStations';
import type { Dashboard } from '@/components/workspace/useDashboard';
import { useOfficeBoards, type SummaryBoard } from './useOfficeBoards';
import { AgentWindow } from './AgentWindow';
import { OfficeWorkspace, type OfficeFeed } from './OfficeWorkspace';
import { indexAgents } from './agentIndex';
import { displayAnchors, type Display } from './officeDisplays';
import { executiveDeskId } from './stations';
import { SelectionDetails } from './SelectionDetails';
import { FloorDirectory } from './FloorDirectory';
import { useQuery } from '@tanstack/react-query';
import { Layers, Users } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { LiveCamera, readPreference, remember } from '../engine/rendering/liveCamera';
import { useOfficeChoice, type Choice } from './useOfficeChoice';
import { useRunFocus } from './useRunFocus';
import { useGroundObjects } from './useGroundObjects';
import { FacilityVisit } from './FacilityVisit';
import { groupTrip, gardenScheduler } from './gardenTrip';
import { visitFrame } from '../world-sim/journey';
import { Campus } from './Campus';
import { useGardenWeather } from './GardenWeather';
import { GardenExit, lampFixtures, Lamps } from './Atmosphere';
import { OfficeGrounds } from './GardenBanks';
import { useCampusPreferences } from './useCampusPreferences';
import atmosphere from './Atmosphere.module.css';
import { ProjectRooms } from './ProjectRooms';
import { projectRooms } from './projects';
import { useFloorActivity } from './FloorActivity';
import { FloorMap, RoomPicker } from './FloorMap';
import { AppInlineState } from '@/components/app-shell/AppState';
import { SavedViews, useViews } from './SavedViews';
import type { Bookmark } from './preferences';
import { Attention } from './Attention';
import { WorkFlow } from './WorkFlow';
import { WorkHistory } from './WorkHistory';

import ObservatoryGameCanvas from '../components/ObservatoryGameCanvas';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import {
  activeHandoff,
  breakSchedule,
  createFloorSimulation,
  directorTargets,
} from './simulation';
import { createOfficeSignals, showWork, type OfficeSignals } from './officeSignals';
import { createOfficeHabits, type Habits } from './officeHabits';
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
  campusGrounds,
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
import frames from './InspectorFrames.module.css';

const assets = new Map(
  getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a])
);
const fallback = validateObservatoryLayout(bundled).layout!;

async function publishedFloor({ signal }: { signal: AbortSignal }) {
  const response = await fetch('/api/observatory/published-layout', {
    cache: 'no-store',
    signal,
  });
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
  dashboard: Dashboard;
  tools: ReactNode;
  feed: OfficeFeed;
};

export default function OfficeFloor(props: Props) {
  const { accountId } = props;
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
    'full',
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

// A deep link is only authoritative until the user takes over. Do not replay a stale
// run when a page is refreshed or the viewer is mounted for another layout.
function clearCameraLink() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('focus') && !url.searchParams.has('floor')) return;
  url.searchParams.delete('focus');
  url.searchParams.delete('floor');
  window.history.replaceState(null, '', url);
}

// Share a stable set of reservations between the renderer and the clock.
function useFloorStates(...args: Parameters<typeof floorStates>) {
  const [floor, simulate, work, clock, trips, habits] = args;
  return useMemo(
    () => floorStates(floor, simulate, work, clock, trips, habits),
    [floor, simulate, work, clock, trips, habits]
  );
}

function useWorkStates(...args: Parameters<typeof showWork>) {
  const [visits, ids, work, signals] = args;
  return useMemo(
    () => showWork(visits, ids, work, signals),
    [visits, ids, work, signals]
  );
}

function LoadedOffice({
  accountId,
  recent,
  seating,
  office,
  dashboard,
  tools,
  feed,
  layout,
  preference,
  offline,
}: Props & {
  layout: typeof fallback;
  preference: string;
  offline: boolean;
  seating: ReturnType<typeof useSeating>;
}) {
  const loading = feed !== 'live';
  const [choice, setChoice] = useOfficeChoice(preference);
  const rosterKey = preference + ':roster:v1';
  const [rosterCollapsed, setRosterCollapsed] = useState(
    () => readPreference(rosterKey) === 'collapsed'
  );
  const [observeOffice] = useState(createOfficeSignals);
  const [signals, setSignals] = useState<OfficeSignals>();
  const clock = useOfficeClock(updateTravel);
  const views = useViews(accountId);
  const [lampOverrides, setLampOverrides] = useState(() => new Map<string, boolean>());
  const [director, setDirector] = useState<{ since: number; lead?: string }>();
  const [panel, select] = useState<Display | undefined>(() =>
    choice.key ? 'agent' : undefined
  );
  const browse = panel === 'browse';
  const details = useRef<HTMLDivElement>(null);
  const revealSelection = useCallback(() => {
    if (!browse) return;
    // Only a deliberate selection should scroll, never a live update or tour.
    requestAnimationFrame(() => {
      const panel = details.current?.querySelector('section');
      panel?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
  }, [browse]);
  const auto = !!director && !clock.reduced;
  if (director && clock.reduced) setDirector(undefined);
  const [explore, showGrounds] = useState(false);
  const choose = useCallback(
    (next: Choice) => {
      showGrounds(false);
      clearCameraLink();
      setDirector(undefined);
      setChoice(next);
      if (next.key || next.room) revealSelection();
    },
    [revealSelection, setChoice]
  );
  const stage = useRef<HTMLDivElement | null>(null);
  const keyboardCamera = useRef(false);
  // A followed workflow can change floors while the user has the camera focused.
  // Restore keyboard control only if the old canvas was removed during the switch.
  const restoreFocus = useCallback((node: HTMLDivElement | null) => {
    if (!node)
      keyboardCamera.current = !!stage.current?.contains(
        document.activeElement
      );
    stage.current = node;
    if (
      node &&
      keyboardCamera.current &&
      document.activeElement === document.body
    )
      node
        .querySelector<HTMLElement>('[tabindex="0"]')
        ?.focus({ preventScroll: true });
  }, []);
  // The seat plan must not change with each SSE update or React Query refresh.
  const roster = JSON.stringify(
    office.people.map(({ id, name }) => ({ id, name }))
  );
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
  const [observeVisits] = useState(createOfficeHabits);
  const [round, setRound] = useState<{ floor: string; habits: Habits }>();
  const grounds = useMemo(() => campusGrounds(plan), [plan]);
  const groundObjects = useGroundObjects(
    JSON.stringify([
      'open-agency',
      'ground-objects',
      accountId,
      layout.world.id,
    ]),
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
  const idleVisit = useMemo(
    () => createIdleVisits(plan, routes),
    [plan, routes]
  );
  const [trips, setTrips] = useState<Trip[]>([]);
  // A new seating plan invalidates paths and reservations from the old one.
  if (trips.length && (clock.reduced || !maps.includes(trips[0].route.from)))
    setTrips([]);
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
  const selection = useRunFocus(choice.key, accountId, {
    work,
    recent,
    runs: dashboard.runs.data,
    workflows: dashboard.workflows.data?.items,
    events: dashboard.events,
  });
  const current = auto ? undefined : selection.item;
  const ranked = auto ? directorTargets(work, clock.now) : undefined;
  const targets = ranked
    ? [...ranked.keys()].filter((id) => seats.has(id))
    : [];
  const candidates =
    auto && !targets.length
      ? people.filter((p) => seats.has(p.id)).map((p) => p.id)
      : targets;
  // Start each tour at its highest priority subject. Give a new lead (such as
  // the next participant in a handoff) a full shot even late in the cycle.
  const leadWork = ranked?.get(candidates[0]);
  const lead = leadWork
    ? JSON.stringify([
        leadWork.key,
        leadWork.agentId,
        leadWork.status,
        leadWork.handoff?.sequence,
      ])
    : candidates[0];
  if (auto && director && director.lead !== lead)
    setDirector({ since: clock.elapsed, lead });
  const shot =
    director && director.lead === lead
      ? Math.floor((clock.elapsed - director.since) / 14000)
      : 0;
  const focusId = auto
    ? candidates[shot % candidates.length]
    : (people.find((p) => personKey(p.id) === choice.key)?.id ??
      current?.agentId);
  const requestedSeat = choice.paused ? undefined : seatFor(focusId);
  // A linked run can finish while its agent is being followed. Keep the last visited floor.
  if (!auto && requestedSeat && requestedSeat.floorId !== choice.floor) {
    setChoice({ ...choice, floor: requestedSeat.floorId });
  }
  const floor =
    maps.find((m) => m.id === (requestedSeat?.floorId ?? choice.floor)) ??
    maps[0];
  const canExit = floor.id === maps[0].id;
  const mainId = office.residents.find((resident) => resident.main)?.id;
  const [chat, setChat] = useState<{ id: string; trigger?: HTMLElement }>();
  const chatPerson = chat ? people.find((p) => p.id === chat.id) : undefined;
  // Use permanent assignments even while an agent visits another room.
  const deskOwners = useMemo(() => {
    const owners = new Map<string, string>();
    for (const { id, home } of assignments.values()) {
      if (home?.floor === floor.id && seats.has(id)) owners.set(home.desk, id);
    }
    return owners;
  }, [assignments, floor.id, seats]);
  const openAgent = useCallback((id: string, trigger?: HTMLElement) => {
    select(undefined);
    if (id === mainId) requestAssistantOpen();
    else setChat({ id, trigger });
  }, [mainId, select, setChat]);
  const present = useMemo(() => travelFloor(floor, trips), [floor, trips]);
  const here = (id?: string) => seatFor(id)?.floorId === floor.id;
  // Roster refreshes can rebuild Phaser, but only a different layout should reset the camera.
  const roomIds = JSON.stringify(floor.rooms.map((room) => room.id));
  const defaultRoom = useMemo(() => {
    const occupied = new Set(floor.agents.map((agent) => agent.roomId));
    const rooms = occupied.size
      ? floor.rooms.filter((room) => occupied.has(room.id))
      : floor.rooms;
    return (
      rooms.find((room) => room.id.endsWith('common-work')) ??
      rooms
        .filter((room) => room.kind === 'workspace')
        .sort(
          (a, b) =>
            b.bounds.width * b.bounds.height - a.bounds.width * a.bounds.height
        )[0] ??
      rooms[0] ??
      floor.rooms[0]
    );
  }, [floor]);
  // Fit the published floor inside the page until a manual camera or link takes over.
  const camera = useMemo(
    () =>
      new LiveCamera(
        preference + ':' + floor.id,
        false,
        defaultRoom?.id,
        JSON.parse(roomIds),
        { rosterTracking: true }
      ),
    [preference, floor.id, defaultRoom?.id, roomIds]
  );
  const activityControls = useFloorActivity(
    layout,
    !offline ? accountId : undefined
  );
  const focus = useSyncExternalStore(camera.subscribe, camera.current);
  // A paused follow has a saved pose on its own floor. Preserve it across
  // navigation, but still refit for normal entries and explicit roster toggles.
  const pausedHere = choice.paused && choice.floor === floor.id;
  const lastFrame = useRef<{ camera: LiveCamera; collapsed: boolean } | null>(null);
  useLayoutEffect(() => {
    const previous = lastFrame.current;
    const entering = previous?.camera !== camera;
    if (!entering && previous?.collapsed === rosterCollapsed) return;
    lastFrame.current = { camera, collapsed: rosterCollapsed };
    if (entering && pausedHere && camera.current().kind === 'free') return;
    camera.go({ kind: 'floor' }, true, true);
  }, [camera, rosterCollapsed, pausedHere]);
  const objectId = useSyncExternalStore(camera.subscribe, camera.currentObject);
  const selectedObject = floor.objects.find((o) => o.id === objectId);
  // Route independent handoffs in the same pulse, including any reservations
  // just made by an earlier task. Only the selected agent moves the camera.
  function updateTravel(clock: Pulse) {
    const active = !clock.reduced && !offline && !loading && !inGarden;
    setSignals(
      observeOffice(
        work, recent, clock.now,
        active && !dashboard.runs.isPending && !dashboard.runs.isError
      )
    );
    if (active) {
      const { turn } = breakSchedule(floor.agents.length, clock.elapsed);
      const nextHabits = observeVisits(
        floor.id, turn, people, ids, visits, camera.settledTile, clock.now
      );
      if (nextHabits !== habits) setRound({ floor: floor.id, habits: nextHabits });
    }
    const next = advanceTrips(trips, work, clock, floor, camera);
    for (const task of work) {
      const edge = activeHandoff(task, clock.now);
      if (!edge || edge.completed) continue;
      const destination = seats.get(edge.to)?.floorId;
      if (!destination || destination === seats.get(edge.from)?.floorId)
        continue;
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
    if (next.length !== trips.length || next.some((t, i) => t !== trips[i]))
      setTrips(next);
  }
  useEffect(() => {
    if (choice.landing && choice.floor === floor.id)
      camera.go(
        choice.landing.zoom <= 1.001
          ? { kind: 'floor' }
          : { kind: 'free', pose: choice.landing },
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
      saved.kind === 'room'
        ? { kind: 'room', id: saved.id }
        : { kind: 'free', pose: saved.pose },
      true
    );
  }, [camera, choice.bookmark, floor.id]);
  const following =
    focus.kind === 'agent' && present.agents.some((a) => a.id === focus.id)
      ? ids.get(focus.id)
      : undefined;
  // During a handoff or replay, never substitute the previously framed sprite.
  const personId = choice.key ? focusId : (focusId ?? following);
  const person = people.find((p) => p.id === personId);
  const seat = seatFor(personId);
  const assignment = personId && assignments.get(personId);
  const item =
    current ??
    (personId
      ? (ranked?.get(personId) ?? work.find((w) => w.agentId === personId))
      : undefined);
  const selectedKey = current?.key ?? (personId ? personKey(personId) : '');
  const outside = focusId && byAgent.get(focusId)?.outsideSince !== undefined;
  const outsideSince = focusId ? byAgent.get(focusId)?.outsideSince : undefined;
  const inGarden =
    explore ||
    (outsideSince !== undefined &&
      outsideSince !== dismissed &&
      !choice.paused);
  const preferences = useCampusPreferences(accountId);
  const weather = useGardenWeather(inGarden, clock.now, preferences.weather);
  const { sky } = weather;
  const wasOutside = useRef(false);
  useEffect(() => {
    if (!inGarden && wasOutside.current && document.activeElement === document.body) {
      stage.current?.querySelector<HTMLElement>('[aria-label="Office camera"]')
        ?.focus({ preventScroll: true });
    }
    wasOutside.current = inGarden;
  }, [inGarden]);
  const requestedAgent = outside ? undefined : requestedSeat?.agent.id;
  const directedEdge =
    auto && item && !item.approval ? activeHandoff(item, clock.now) : undefined;
  const peer =
    directedEdge && here(directedEdge.from)
      ? seatFor(directedEdge.from)?.agent.id
      : undefined;
  const framing = !auto
    ? undefined
    : item?.approval
      ? 'review'
      : directedEdge
        ? 'handoff'
        : item
          ? 'work'
          : 'overview';

  const toggleDirector = useCallback(() => {
    if (clock.reduced) return;
    clearCameraLink();
    if (auto || camera.currentObject())
      camera.go({ kind: 'floor' }, true, true);
    setChoice({ floor: floor.id });
    setDirector(auto ? undefined : { since: clock.elapsed });
  }, [auto, clock.reduced, camera, floor.id, clock.elapsed, setChoice]);
  useEffect(() => {
    return camera.connect({
      onCanvasTap: () => select(undefined),
      activate: (hit) => {
        const object = hit.kind === 'object' && floor.objects.find((o) => o.id === hit.id);
        // The monitor can extend above the button's bounds. Treat its exposed
        // pixels like the desk, leaving the chair and seated agent for chat.
        if (
          object &&
          (object.id === executiveDeskId ||
            (object.runtime?.targetObjectId === executiveDeskId &&
              object.runtime.role !== 'workstation-seat'))
        ) {
          select('phone');
          return true;
        }
        const id = hit.kind === 'agent'
          ? ids.get(hit.id)
          : deskOwners.get(hit.id) ?? (object && deskOwners.get(object.runtime?.targetObjectId ?? ''));
        if (!id) return false;
        openAgent(id);
        return true;
      },
      toggleDirector,
      inspectObject: () => {
        // A tap outside a board dismisses it. A tap on the clear floor opens inventory.
        if (!panel || panel === 'agent') select('agent');
        remember(preference, floor.id);
        choose({ floor: floor.id });
        revealSelection();
      },
      inspect: (agentId) => {
        const target = camera.current();
        const id = agentId && ids.get(agentId);
        if (id) select((current) => (current === 'browse' ? current : 'agent'));
        else if (panel === 'agent')
          select(target.kind === 'room' ? 'agent' : undefined);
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
        choose({
          floor: next.id,
          landing: { x: back.x + back.width / 2, y: back.y + 0.5, zoom },
        });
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
  }, [
    camera,
    floor,
    ids,
    deskOwners,
    openAgent,
    maps,
    preference,
    choose,
    toggleDirector,
    revealSelection,
    panel,
  ]);
  useEffect(() => {
    if (requestedAgent) {
      if (!auto) remember(preference, floor.id);
      const active = camera.current();
      if (
        active.kind !== 'agent' ||
        active.id !== requestedAgent ||
        active.shot !== framing ||
        active.peer !== peer
      )
        camera.go(
          { kind: 'agent', id: requestedAgent, shot: framing, peer },
          true,
          auto
        );
    }
  }, [camera, requestedAgent, preference, floor.id, auto, framing, peer]);
  useEffect(() => {
    if (
      focus.kind === 'agent' &&
      !loading &&
      !requestedAgent &&
      (!following || choice.key)
    ) {
      // An outdoor traveller is briefly absent from both indoor scenes.
      // Reframe without dismissing their selection or saving a new camera pose.
      const keep = !!outside || !!choice.key;
      camera.go({ kind: 'floor' }, keep, keep);
    }
  }, [camera, focus, following, loading, requestedAgent, outside, choice.key]);

  // Narrow layouts place the roster below the game. After a deliberate choice,
  // bring the new floor into view once. Live events must never scroll the page.
  const revealCamera = () => {
    requestAnimationFrame(() => {
      const bounds = stage.current?.getBoundingClientRect();
      if (bounds && bounds.top < 0 && bounds.height < window.innerHeight) {
        stage.current?.scrollIntoView({
          block: 'nearest',
          behavior: 'instant',
        });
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
      saved.kind === 'room'
        ? map.rooms.find((r) => r.id === saved.id)?.name
        : saved.name;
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
    return maps
      .find((m) => m.id === seats.get(id)?.floorId)
      ?.name.split(' - ')[0];
  };
  // Phaser owns the mutable position/status of the visible floor. Leave the query cache and
  // the stable home positions untouched when it walks a sprite back to a chair.
  const scene = useMemo(
    () =>
      structuredClone({
        ...layout,
        world: {
          ...layout.world,
          grid: { ...layout.world.grid, size: floor.size },
          maps: [floor],
        },
      }),
    [layout, floor]
  );

  const lamps = useMemo(
    () => lampFixtures(floor, assets, layout.world.grid.tileSize),
    [floor, layout.world.grid.tileSize]
  );
  const anchors = useMemo(
    () => displayAnchors(floor, assets, layout.world.grid.tileSize, deskOwners, lamps, mainId),
    [floor, layout.world.grid.tileSize, deskOwners, lamps, mainId]
  );
  const habits = round?.floor === floor.id ? round.habits : undefined;
  const simulate = useMemo(
    () => createFloorSimulation(floor, ids, assets, layout.world.grid.tileSize),
    [floor, ids, layout]
  );
  const visits = useFloorStates(floor, simulate, work, clock, trips, habits);
  const states = useWorkStates(visits, ids, work, signals);
  const transfer = work.find(
    (w) =>
      activeHandoff(w, clock.now) &&
      (here(w.handoff?.from) || here(w.handoff?.to))
  )?.handoff;
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const data = useOfficeBoards(dashboard, work, clock.now, name);
  const summaryOriginRef = useRef<HTMLButtonElement | null>(null);
  const openBoard = (board: SummaryBoard, trigger: HTMLButtonElement) => {
    if (panel === board && !inGarden) {
      select(undefined);
      camera.go({ kind: 'floor' }, true, true);
      return;
    }
    // Stay on the current floor when possible. Custom layouts may have
    // moved a board upstairs or removed the physical fixture entirely.
    const target = anchors.some((a) => a.display === board)
      ? floor
      : maps.find((m) =>
          displayAnchors(m, assets, layout.world.grid.tileSize).some((a) => a.display === board)
        ) ?? floor;
    summaryOriginRef.current = trigger;
    dismiss(outsideSince);
    remember(preference, target.id);
    choose({ floor: target.id });
    select(board);
  };
  const taskState = states.find((s) => s.agentId === seat?.agent.id);
  const destination = floor.objects.find(
    (o) => o.id === taskState?.targetObjectId
  )?.roomId;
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
      ? visitFrame(
          travelling.route.garden,
          clock.elapsed - travelling.outsideSince
        ).activity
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
              : 'Taking the stairs to ') +
          travelling.route.to.name.split(' - ')[0],
        visiting:
          (travelling.route.automatic ? 'Break · ' : 'Visiting ') +
          (visiting ?? floor.name.split(' - ')[0]),
        returning: 'Returning to ' + travelling.route.from.name.split(' - ')[0],
        home: 'Returning to desk',
      }[travelling.phase];
  const [visitError, setVisitError] = useState<string>();
  const closeSelection = () => {
    if (!browse) select(undefined);
    stage.current
      ?.querySelector<HTMLElement>('[tabindex="0"]')
      ?.focus({ preventScroll: true });
    if (selectedObject) camera.selectObject(null);
    else camera.go({ kind: 'floor' });
  };
  const switchFloor = (id: string) => {
    // Browse owns the floor picker and activity report. Preserve both while
    // comparing levels, but dismiss a station tied to the previous floor.
    if (!browse) select(undefined);
    showGrounds(false);
    dismiss(outsideSince);
    remember(preference, id);
    if (id === floor.id) camera.go({ kind: 'floor' });
    else choose({ floor: id });
  };

  const selectedRoom =
    focus.kind === 'room' && choice.room === focus.id
      ? floor.rooms.find((r) => r.id === focus.id)
      : undefined;
  const inspector = selectedObject
    ? 'Furniture details'
    : person
      ? 'Agent details'
      : item
        ? 'Work details'
        : selectedRoom
          ? 'Room details'
          : undefined;
  const onBreak = new Set(
    trips.flatMap((t) =>
      t.phase === 'visiting' && t.route.automatic
        ? [t.route.id, ...(t.route.companion ? [t.route.companion] : [])]
        : []
    )
  );
  const breaks = [...onBreak].map(name);
  for (const state of states) {
    const id = ids.get(state.agentId);
    if (!id || state.visit?.purpose !== 'break') continue;
    onBreak.add(id);
    const slot = state.visit.interaction;
    const label = slot?.furniture?.label ?? (slot?.seatId ? 'Take a seat' : 'Short walk');
    const favorite = slot?.seatId && habits?.get(id)?.seat === slot.seatId;
    breaks.push(name(id) + ' · ' + label + (favorite ? ' · usual spot' : ''));
  }
  // The camera and roster should agree while agents travel between floors.
  const tasks = indexAgents(work);
  const floorAgents = present.agents.flatMap((agent) => {
    const id = ids.get(agent.id);
    return id ? [{ id, name: agent.name, task: tasks.get(id), onBreak: onBreak.has(id) }] : [];
  });
  useRegisterAssistantPageContext(
    officeContext({
      office,
      feed,
      floor: floor.name,
      outdoors: inGarden,
      roster: floorAgents,
      boards: data.boards,
      chatPerson,
      person: panel === 'agent' ? person : undefined,
      item,
      room: selectedRoom?.name,
      object: selectedObject?.assetId,
    })
  );
  const sceneContent = (
    <div
      className={styles.body}
      data-inspecting={(!inGarden && panel === 'agent' && !!inspector) || undefined}
    >
      <div
        key={floor.id}
        ref={restoreFocus}
        className={`${styles.stage} ${frames.stage}`}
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
            weather={weather}
            power={preferences.power}
            onEnter={(id) => {
              select(undefined);
              switchFloor(id);
            }}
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
              ? {
                  position: 'absolute',
                  visibility: 'hidden',
                  pointerEvents: 'none',
                  inset: 0,
                }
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
            viewportHeight="var(--office-height, 100cqh)"
            allowPan={false}
            allowZoom={false}
            showDebugCoordinates={false}
            presentation="viewerCompact"
            liveStates={states}
          />
          {!inGarden && (
            <OfficeGrounds camera={camera} columns={floor.size.width} snow={sky.weather === 'snow'} />
          )}
          {!inGarden && canExit && (
            <GardenExit
              camera={camera}
              floor={floor}
              assets={assets}
              tile={layout.world.grid.tileSize}
              onExit={() => {
                select(undefined);
                showGrounds(true);
              }}
            />
          )}
        </div>
      </div>
      {!inGarden && (
        <OfficeDisplays
          data={data}
          summaryOriginRef={summaryOriginRef}
          anchors={anchors}
          openAgent={openAgent}
          mainId={mainId}
          signals={signals}
          dashboard={dashboard}
          camera={camera}
          floor={floor}
          now={clock.now}
          work={work}
          recent={recent}
          breaks={breaks}
          inspect={inspect}
          name={name}
          loading={loading}
          panel={panel}
          inspector={inspector}
          select={select}
          tools={tools}
          lamps={
            <Lamps
              power={preferences.power}
              camera={camera}
              floorId={floor.id}
              lamps={lamps}
              working={new Set(states.filter((s) => s.deskMode).map((s) => s.targetObjectId))}
              overrides={lampOverrides}
              toggle={(id, on) => {
                select(undefined);
                setLampOverrides((prev) => new Map(prev).set(id, on));
              }}
            />
          }
          garden={canExit ? () => showGrounds(true) : undefined}
        >
          {browse && (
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
                      onClick={() => switchFloor(m.id)}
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

              {offline && (
                <p role="status">
                  Published floor unavailable. Showing the bundled office.
                </p>
              )}
              {seating.failed && (
                <AppInlineState
                  variant="error"
                  title="Saved seating unavailable"
                  actionLabel="Retry"
                  onAction={seating.retry}
                />
              )}
              {organization.assignments.some((a) => !a.home) && (
                <p role="status" className={styles.hint}>
                  {organization.assignments.filter((a) => !a.home).length}{' '}
                  without a permanent workstation. Add desks in the layout
                  builder.
                </p>
              )}
              <div
                className={styles.caption}
                style={inGarden ? { display: 'none' } : undefined}
              >
                <span>{floor.name.split(' - ').at(-1)}</span>
                <span>
                  {
                    work.filter(
                      (w) => here(w.agentId) && w.status === 'running'
                    ).length
                  }{' '}
                  running ·{' '}
                  {work.filter((w) => here(w.agentId) && w.approval).length}{' '}
                  awaiting approval
                </span>
              </div>
            </>
          )}
          <div ref={details} className={`${styles.details} ${frames.stack}`}>
            {selection.pending && <p role="status">Loading run…</p>}
            {selection.unavailable && <p role="status">Run unavailable</p>}
            {browse && (
              <Campus
                assets={assets}
                objects={groundObjects}
                maps={maps}
                current={floor.id}
                power={preferences.power}
                sky={sky}
                trips={trips}
                elapsed={clock.elapsed}
                grounds={grounds}
                name={name}
                onExplore={
                  inGarden || !canExit
                    ? undefined
                    : () => {
                        // The indoor panel unmounts outside. Remember Browse so
                        // Escape restores the same directory and camera.
                        showGrounds(true);
                        stage.current?.scrollIntoView({ block: 'nearest' });
                      }
                }
                onEnter={switchFloor}
              />
            )}
            <SelectionDetails
              browse={browse}
              agentContext={agentContext}
              stale={loading}
              marker={taskState && camera.markers().get(taskState.agentId)}
              states={states}
              settledTile={camera.settledTile}
              tileSize={layout.world.grid.tileSize}
              floor={floor}
              assets={assets}
              object={selectedObject}
              room={selectedRoom}
              item={item}
              person={person}
              agent={seat?.agent}
              location={
                partner && !item
                  ? 'Break with ' +
                    name(partner) +
                    (visiting ? ' · ' + visiting : '')
                  : travelLabel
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
                    office.residents.find((r) => r.id === assignment.id)
                      ?.department ?? assignment.department
                  }
                  data={organization}
                  edit={seating.editable}
                  pending={seating.saving}
                  save={seating.save}
                />
              )}
              {personId &&
                !item &&
                !travelling &&
                !host &&
                !clock.reduced &&
                !busy(personId, work, clock.now) && (
                  <>
                    {!loading && !offline && (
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
                              const route = routes(
                                personId,
                                target.id,
                                work,
                                clock,
                                trips
                              );
                              setVisitError(route ? undefined : personId);
                              if (!route) return;
                              inspect(personKey(personId), personId);
                              setTrips([
                                ...trips,
                                {
                                  route,
                                  phase: 'leaving',
                                  since: clock.elapsed,
                                },
                              ]);
                            }}
                          >
                            Visit Level {index + 1}
                          </Button>
                        )
                    )}
                    {visitError === personId && (
                      <p role="status">
                        No shared space is reachable right now.
                      </p>
                    )}
                  </>
                )}
            </SelectionDetails>
            {browse && (
              <Attention
                work={work}
                recent={recent}
                delayed={loading}
                inspect={inspect}
                name={name}
              />
            )}
            {item && !selectedObject && (
              <WorkFlow
                item={item}
                find={(id) => people.find((p) => p.id === id)?.name}
                location={floorTitle}
                onFollow={(id) => inspect(personKey(id), id)}
              />
            )}
            {browse && (
              <ProjectRooms
                rooms={projects}
                maps={maps}
                open={openView}
                inspect={inspect}
              />
            )}
            {item?.runId && (
              <WorkHistory
                item={item}
                accountId={accountId}
                reduced={clock.reduced}
                name={(id) =>
                  people.find((person) => person.id === id)?.name ??
                  'Workflow agent'
                }
              />
            )}
            {browse && (
              <FloorMap
                key={floor.id}
                controls={activityControls}
                floor={present}
                camera={camera}
                states={states}
              />
            )}
            {browse && lampOverrides.size > 0 && (
              <Button variant="outline" onClick={() => setLampOverrides(new Map())}>
                Reset indoor lamps to automatic
              </Button>
            )}
            {browse && accountId && (
              <SavedViews
                views={views}
                camera={camera}
                floor={floor.id}
                favourite={favourite}
                label={viewLabel}
                open={openView}
              />
            )}
            {browse && transfer && (
              <p className={styles.transfer} role="status">
                {transfer.completed ? 'Handoff complete' : 'Handoff'} ·{' '}
                {name(transfer.from)} → {name(transfer.to)}
              </p>
            )}
            {browse && (
              <FloorDirectory
                groups={{
                  Agents: () =>
                    people.map((p) => ({
                      id: p.id,
                      title: p.name,
                      group:
                        assignments.get(p.id)?.department ?? 'Visiting agents',
                      detail: [
                        floorTitle(p.id) ?? 'Off floor',
                        homeLabel(p.id),
                        p.role,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                      selected: personId === p.id,
                      select: () => inspect(personKey(p.id), p.id),
                    })),
                  Work: () =>
                    work.map((w) => ({
                      id: w.key,
                      title: w.title,
                      detail: [w.agentId && name(w.agentId), w.status]
                        .filter(Boolean)
                        .join(' · '),
                      selected: w.key === selectedKey,
                      select: () => inspect(w.key, w.agentId),
                    })),
                  Items: () =>
                    floor.objects.map((o) => ({
                      id: o.id,
                      title:
                        assets
                          .get(o.assetId)
                          ?.label.replace(/^Modern Office /i, '') ?? o.assetId,
                      detail: [
                        floor.rooms.find((r) => r.id === o.roomId)?.name,
                        o.position.x + ', ' + o.position.y,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                      selected: o.id === objectId,
                      select: () => camera.selectObject(o.id),
                    })),
                }}
              />
            )}
            {browse && recent.length > 0 && (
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

        </OfficeDisplays>
      )}
    </div>
  );
  return (
    <OfficeWorkspace
      data={data}
      feed={feed}
      agents={floorAgents}
      openAgent={openAgent}
      collapsed={rosterCollapsed}
      onRosterChange={(collapsed) => {
        setRosterCollapsed(collapsed);
        remember(rosterKey, collapsed ? 'collapsed' : 'expanded');
      }}
      name={name}
      size={floor.size}
      panel={inGarden ? undefined : panel}
      outdoors={inGarden}
      openBoard={openBoard}
    >
      {sceneContent}
      <AgentWindow
        accountId={accountId}
        person={chatPerson}
        asset={chatPerson ? assets.get(seats.get(chatPerson.id)?.agent.assetId ?? '') : undefined}
        resident={office.residents.some((r) => r.id === chat?.id)}
        work={work}
        dashboard={dashboard}
        loading={loading}
        onClose={() => setChat(undefined)}
        restoreFocus={() => {
          const target = chat?.trigger?.isConnected
            ? chat.trigger
            : stage.current?.querySelector<HTMLElement>('[aria-label="Office camera"]');
          target?.focus({ preventScroll: true });
        }}
      />
    </OfficeWorkspace>
  );
}
