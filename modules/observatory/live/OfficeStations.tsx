import {
  useContext,
  useCallback,
  useState,
  useEffect,
  useLayoutEffect,
  type MutableRefObject,
  useRef,
  useId,
  useSyncExternalStore,
  type ReactNode,
  type CSSProperties,
} from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  X,
  Menu,
  Scan,
  Users,
  Map as MapIcon,
  Building,
  PanelsTopLeft,
} from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { Activity } from '@/components/workspace/Activity';
import {
  OpenWorkspaceMenu,
  OfficePhoneSlot,
} from '@/components/workspace/WorkspaceChrome';
import { reviewPath, runPath } from '@/components/workspace/dashboard';
import type { Dashboard } from '@/components/workspace/useDashboard';
import type { Board, OfficeBoards } from './useOfficeBoards';
import { requestAssistantOpen } from '@/lib/assistant/events';
import { cameraGeometry } from '../engine/rendering/liveCameraGeometry';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { Work } from './activity';
import { WorkLink } from './WorkLink';
import { workPath } from './workPath';
import {
  type displayAnchors,
  onScreen,
  readBoard,
  type BoardSide,
  titles as defaultTitles,
  type Display,
} from './officeDisplays';
import { mainAgentNeedsHelp, type OfficeSignals } from './officeSignals';
import { Portrait } from './SelectionDetails';
import styles from './OfficeDisplays.module.css';
import frames from './InspectorFrames.module.css';

type Props = {
  dashboard: Dashboard;
  data: OfficeBoards;
  summaryOriginRef: MutableRefObject<HTMLButtonElement | null>;
  floor: ObservatoryMap;
  signals?: OfficeSignals;
  anchors: ReturnType<typeof displayAnchors>;
  camera: LiveCamera;
  now: number;
  loading: boolean;
  work: Work[];
  recent: Work[];
  breaks: string[];
  name: (id: string) => string;
  mainId?: string;
  openAgent: (id: string, trigger?: HTMLElement) => void;
  inspect: (key: string, id?: string) => void;
  panel?: Display;
  inspector?: string;
  select: (display?: Display) => void;
  garden?: () => void;
  lamps?: ReactNode;
  tools: ReactNode;
  children: ReactNode;
};

function Readout({ board, display }: { board: Board; display: Display }) {
  return (
    <span className={styles.face}>
      <span className={styles.compact}>
        {board.delayed ? '!' : board.compact}
      </span>
      <span className={styles.legend}>
        <span>{board.heading}</span>
        {board.delayed && <b>!</b>}
      </span>
      {board.rows.length ? (
        board.rows.map(({ key, label, detail }) => {
          // Keep times intact. On small boards reserve space for the task by
          // showing the first part of the name. The accessible summary is full.
          const split = display === 'next' ? -1 : label.indexOf(' ');
          return (
            <span className={styles.entry} key={key}>
              {label && (
                <strong>
                  {split < 1 ? (
                    label
                  ) : (
                    <>
                      {label.slice(0, split)}
                      <span>{label.slice(split)}</span>
                    </>
                  )}
                </strong>
              )}
              <span>{detail}</span>
            </span>
          );
        })
      ) : (
        <span className={styles.entry}>{board.empty}</span>
      )}
    </span>
  );
}

// A single glint marks the same corner of each interactive sprite. Its outline
// stays visible against both the bright kitchenette and the night lighting.
export function Glint({ className = styles.glint }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      data-glint=""
      className={className}
      viewBox="0 0 11 11"
      shapeRendering="crispEdges"
    >
      <path
        fill="#523744"
        d="M4 0h3v2h1v1h1v1h2v3H9v1H8v1H7v2H4V9H3V8H2V7H0V4h2V3h1V2h1z"
      />
      <path
        fill="#ffc453"
        d="M5 1h1v2h1v1h1v1h2v1H8v1H7v1H6v2H5V8H4V7H3V6H1V5h2V4h1V3h1z"
      />
      <path fill="#fffce3" d="M5 3h1v1h1v1h1v1H6v2H5V7H4V6H3V5h2z" />
    </svg>
  );
}

export function OfficeDisplays({
  data,
  summaryOriginRef,
  dashboard,
  anchors,
  signals,
  floor,
  camera,
  now,
  loading,
  work,
  recent,
  breaks,
  name,
  inspect,
  mainId,
  openAgent,
  panel,
  inspector,
  select,
  garden,
  lamps,
  tools,
  children,
}: Props) {
  const { workflows, runs, active, schedules, reviews } = dashboard;
  // Keep the same name when the camera pans away and only the keyboard shortcut remains.
  const titles = anchors.some((a) => a.receptionist)
    ? { ...defaultTitles, directory: 'Receptionist' }
    : defaultTitles;
  const displayId = useId();
  const phone = useContext(OfficePhoneSlot);
  const openMenu = useContext(OpenWorkspaceMenu);
  const view = useSyncExternalStore(camera.subscribe, camera.overview);
  const {
    boards,
    current,
    approvals,
    next,
    issues,
    history,
    failure,
    volumes,
    volume,
    workflowName,
    when,
    scheduleName,
  } = data;
  const note = loading
    ? 'Updating'
    : approvals.length
      ? approvals.length + ' approval' + (approvals.length === 1 ? '' : 's')
      : failure
        ? 'Run failed'
        : '0 approvals';
  const labels: Partial<Record<Display, ReactNode>> = {
    reviews: note,
    running: active.data ? current.length + ' running' : 'Runs · –',
    next:
      schedules.isPaused || schedules.isError
        ? 'Schedule offline'
        : next.length
          ? 'Next · ' + when(next[0].next_fire_at!)
          : schedules.isPending
            ? 'Checking…'
            : 'No schedules',
  };
  const peakVolume = Math.max(...volumes);
  const activity = runs.data
    ? volume + (volume === 1 ? ' run · 6h' : ' runs · 6h')
    : 'Last 6h';
  const handoffCount = work.filter((w) => w.handoff).length;
  const [reader, setReader] = useState<{ display: Display; side: BoardSide }>();
  const close = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLElement>(null);
  const detail = panel === 'agent' ? inspector : undefined;
  const origin = useRef<HTMLElement | null>(null);
  const touchRead = useRef(false);
  const fromSummary = useRef(false);
  // Measure after returning indoors or switching floors. A phone grows the
  // scene for an open panel, so the previous camera can have the wrong aspect.
  useLayoutEffect(() => {
    const trigger = summaryOriginRef.current;
    const frame = surface.current?.closest('[data-office-frame]');
    if (!panel || !frame || (!trigger && !touchRead.current)) return;
    summaryOriginRef.current = null;
    touchRead.current = false;
    fromSummary.current = !!trigger;
    if (trigger) {
      origin.current = trigger;
      frame.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    const anchor = anchors.find((a) => a.display === panel);
    if (!anchor) {
      // A custom layout can omit the furniture. The queue remains usable.
      camera.go({ kind: 'floor' }, true, true);
      return;
    }
    const geometry = cameraGeometry(floor.size, frame.getBoundingClientRect());
    const { pose, side } = readBoard(
      anchor,
      floor.size,
      geometry.view(geometry.floor)
    );
    camera.go({ kind: 'free', pose }, true, true);
    setReader({ display: panel, side });
  }, [panel, camera, anchors, floor.size, summaryOriginRef]);

  const closePanel = useCallback(() => {
    if (fromSummary.current) camera.go({ kind: 'floor' }, true, true);
    fromSummary.current = false;
    select(undefined);
    if (origin.current?.isConnected)
      origin.current.focus({
        preventScroll: !origin.current.hasAttribute('data-summary'),
      });
  }, [camera, select]);
  useEffect(() => {
    if (!panel) return;
    const dismissButton = () =>
      close.current ??
      surface.current?.querySelector<HTMLButtonElement>(
        '[data-close-selection]'
      );
    if (detail) surface.current?.scrollTo({ top: 0 });
    dismissButton()?.focus({ preventScroll: true });
    const dismiss = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault();
        if (detail) {
          // Match the pass's close action even when focus is on the replay controls.
          dismissButton()?.click();
          return;
        }
        closePanel();
      }
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [panel, closePanel, detail]);
  const focusWork = (w: Work) => {
    select('agent');
    inspect(w.key, w.agentId);
  };
  const available =
    view && anchors.map((a) => ({ ...a, ...onScreen(a, view) }));
  const anchor = available?.find((a) => a.display === panel);
  const welcome = anchor?.receptionist;
  const large = panel === 'browse' || panel === 'agent' || panel === 'activity';
  const position =
    anchor && !large
      ? ({
          '--anchor-x': anchor.left + '%',
          '--anchor-y': anchor.top + '%',
        } as CSSProperties)
      : undefined;
  const stale = loading || !!issues.length;
  const ringing =
    !loading &&
    panel !== 'phone' &&
    mainAgentNeedsHelp(work, reviews.data?.active_profile?.agent_id);
  const tasks =
    panel === 'reviews'
      ? approvals
      : panel === 'handoffs'
        ? work.filter((w) => w.handoff)
        : current;
  const layerProps = {
    className: `${styles.layer} ${frames.layer}`,
    style: view ? ({ '--tile-width': 100 / view.width + 'cqw' } as CSSProperties) : undefined,
  };
  return (
    <>
      <div
        {...layerProps}
        aria-label="Office stations"
        data-floor={floor.id}
        role="group"
      >
        {available?.map(({ display, left, top, fixture, objectId, occupant, receptionist }, index) => {
          if (left < 0 || left > 100 || top < 0 || top > 100) {
            // Keep the same keyed button while the directory moves off screen.
            // Replacing it between focus and Enter drops keyboard activation.
            if (display !== 'directory') return null;
            return (
              <button
                key={display}
                className={styles.recover}
                type="button"
                aria-expanded={panel === display}
                onClick={(event) => {
                  origin.current = event.currentTarget;
                  select(display);
                }}
              >
                {titles[display]}
              </button>
            );
          }
          const style = {
            '--x': left + '%',
            '--y': top + '%',
            '--spark-delay': -index * 0.53 + 's',
            '--object-width': fixture.width,
            '--object-height': fixture.height,
            '--nameplate-offset': fixture.nameplateOffset,
          } as CSSProperties;
          if (display === 'runs')
            return (
              <Link
                key={objectId}
                className={styles.station}
                style={style}
                href="/runs"
                data-display={display}
                data-object={objectId}
                data-hint="Runs"
                aria-label={
                  objectId === 'object:level-1-common-printer'
                    ? 'Runs from work area printer'
                    : 'Runs'
                }
              >
                <span
                  data-surface=""
                  className={styles.surface}
                  aria-hidden="true"
                />
                {signals?.printed !== undefined && (
                  <span
                    className={styles.sheet}
                    key={signals.printed}
                    data-reaction="print"
                    aria-hidden="true"
                  />
                )}
                <Glint />
              </Link>
            );
          const label = occupant && occupant !== mainId
            ? 'Work and chat with ' + name(occupant)
            : titles[display];
          const hint =
            display === 'breaks' && breaks.length
              ? 'Breaks · ' + breaks.length
              : label;
          const board =
            display === 'running' || display === 'reviews' || display === 'next'
              ? boards[display]
              : undefined;
          const description =
            board &&
            [
              board.heading,
              board.delayed && 'Updates delayed',
              ...(board.rows.length
                ? board.rows.map((row) =>
                    [row.label, row.detail].filter(Boolean).join(' · ')
                  )
                : [board.empty]),
            ]
              .filter(Boolean)
              .join(', ');
          const summary =
            display === 'activity'
              ? activity + (stale ? ' · Updates delayed' : '')
              : display === 'handoffs'
                ? handoffCount + ' handoffs'
                : display === 'phone' && ringing
                  ? 'Attention requested'
                  : description;
          return (
            <button
              type="button"
              key={occupant ? objectId : display}
              className={styles.station}
              data-object={objectId}
              data-hint={hint}
              data-receptionist={receptionist ? true : undefined}
              style={style}
              data-display={display}
              data-lamp-left={fixture.lampLeft || undefined}
              data-board={!!board || undefined}
              aria-describedby={summary ? displayId + display : undefined}
              data-alert={
                display === 'reviews' && (approvals.length > 0 || failure)
                  ? true
                  : undefined
              }
              aria-label={label}
              aria-haspopup={occupant && occupant !== mainId ? 'dialog' : undefined}
              aria-expanded={display === 'chat' ? undefined : panel === display}
              title={description}
              onClick={(e) => {
                if (occupant) {
                  openAgent(occupant, e.currentTarget);
                  return;
                }
                if (display === panel) {
                  closePanel();
                  return;
                }
                origin.current = e.currentTarget;
                const touch =
                  (e.nativeEvent as PointerEvent).pointerType === 'touch' ||
                  (e.detail > 0 &&
                    window.matchMedia('(pointer: coarse)').matches);
                fromSummary.current = false;
                touchRead.current = !!(
                  touch &&
                  (board || display === 'handoffs' || display === 'activity')
                );
                setReader(undefined);
                select(display);
              }}
            >
              <span
                data-surface=""
                className={styles.surface}
                aria-hidden="true"
              >
                {board && <Readout board={board} display={display} />}
                {display === 'activity' && (
                  <>
                    {peakVolume > 0 && (
                      <span className={styles.bars}>
                        {volumes.map((v, i) => (
                          <i
                            key={i}
                            style={{
                              height: (100 * v) / peakVolume + '%',
                            }}
                          />
                        ))}
                      </span>
                    )}
                    <span className={styles.volume}>
                      {stale ? '!' : activity}
                    </span>
                  </>
                )}
                {display === 'handoffs' && (
                  <span className={styles.handoffs}>
                    {handoffCount} <span>Handoffs</span>
                  </span>
                )}
              </span>
              {fixture.nameplateOffset !== undefined && (
                <span className={styles.nameplate} aria-hidden="true">
                  {label}
                </span>
              )}
              {summary && (
                <span hidden id={displayId + display}>
                  {summary}
                </span>
              )}
              {display === 'reviews' &&
                signals?.pinned !== undefined &&
                approvals.length > 0 && (
                  <span
                    className={styles.note}
                    key={signals.pinned}
                    data-reaction="pin"
                    aria-hidden="true"
                  />
                )}
              {display === 'phone' && ringing && (
                <span
                  className={styles.ring}
                  data-reaction="ring"
                  aria-hidden="true"
                />
              )}
              <Glint />
            </button>
          );
        })}
      </div>
      {/* Desk lamps share the camera bounds but need to receive clicks above the desk. */}
      {lamps && <div {...layerProps}>{lamps}</div>}
      {!available?.some((a) => a.display === 'directory') && (
        <Button className={styles.recover} onClick={() => select('directory')}>
          {titles.directory}
        </Button>
      )}
      {/* Keep the idle voice launcher docked when the handset is closed.
          Active calls retain the shell's independent stop control. */}
      {panel !== 'phone' && <div ref={phone} hidden />}
      {panel && (
        <section
          key={panel}
          ref={surface}
          role="region"
          aria-label={detail ?? titles[panel]}
          aria-describedby={welcome ? displayId + '-welcome' : undefined}
          data-receptionist={welcome ? true : undefined}
          className={`${styles.pop} ${frames.frame}`}
          data-inspector={detail ? true : undefined}
          style={position}
          data-station={panel}
          data-reader={reader?.display === panel ? reader.side : undefined}
          data-large={large || undefined}
          data-side={anchor && anchor.top > 53 ? 'above' : 'below'}
        >
          {!detail && (
            <div className={`${styles.cap} ${frames.cap}`}>
              <strong>{titles[panel]}</strong>
              <Button
                ref={close}
                variant="ghost"
                size="icon"
                aria-label="Close office panel"
                onClick={closePanel}
              >
                <X />
              </Button>
            </div>
          )}
          <div className={`${styles.scroll} ${frames.body}`}>
            {welcome && (
              <div className={styles.welcome} id={displayId + '-welcome'}>
                <Portrait asset={welcome} />
                <p>
                  <strong>Welcome to Open Agency!</strong>
                  Where would you like to go?
                </p>
              </div>
            )}
            {stale && (
              <div className={styles.warning} role="status">
                {issues.length
                  ? 'Some data is unavailable.'
                  : dashboard.delayed
                    ? 'Updates delayed. Showing last known activity.'
                    : 'Connecting to the office…'}
                {issues.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => issues.forEach((q) => void q.refetch())}
                  >
                    Retry
                  </Button>
                )}
              </div>
            )}
            {panel === 'directory' && (
              <>
                <div className={styles.shortcuts}>
                  <Button
                    variant="outline"
                    onClick={() => {
                      select();
                      openMenu();
                    }}
                  >
                    <Menu />
                    All pages
                  </Button>
                  <Button variant="outline" onClick={() => select('browse')}>
                    <Users />
                    Browse
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      camera.go({ kind: 'floor' });
                      select();
                    }}
                  >
                    <Scan />
                    Fit whole floor
                  </Button>
                  {garden && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        select();
                        garden();
                      }}
                    >
                      <MapIcon />
                      Campus
                    </Button>
                  )}
                  <Button variant="outline" asChild>
                    <Link href="/observatory/builder">
                      <PanelsTopLeft />
                      Edit layout
                    </Link>
                  </Button>
                  {tools}
                </div>
                <nav className={styles.rows} aria-label={titles.directory}>
                  <Button variant="ghost" onClick={() => select('phone')}>
                    Main Agent
                  </Button>
                  {(
                    [
                      'running',
                      'reviews',
                      'activity',
                      'next',
                      'breaks',
                      'handoffs',
                    ] as const
                  ).map((k) => (
                    <Button key={k} variant="ghost" onClick={() => select(k)}>
                      {titles[k]}
                      <small>
                        {k === 'activity'
                          ? 'Last 6h'
                          : k === 'handoffs'
                            ? handoffCount
                            : k === 'breaks'
                              ? breaks.length
                              : labels[k]}
                      </small>
                    </Button>
                  ))}
                  <Link href="/runs">
                    Runs <ArrowUpRight />
                  </Link>
                </nav>
              </>
            )}
            {panel === 'phone' && (
              <div className={styles.rows}>
                <div ref={phone} className={styles.mic} />
                <Button
                  variant="ghost"
                  onClick={() => {
                    select();
                    requestAssistantOpen();
                  }}
                >
                  Open voice and chat
                </Button>
                <Link href="/operations/main-agent-monitor">
                  Main Agent monitor <ArrowUpRight />
                </Link>
              </div>
            )}
            {(panel === 'running' ||
              panel === 'handoffs' ||
              panel === 'reviews') && (
              <div className={styles.rows}>
                {!tasks.length && !loading && (
                  <p>
                    {panel === 'reviews'
                      ? 'No pending approvals'
                      : panel === 'handoffs'
                        ? 'No recent handoffs'
                        : 'No running workflows'}
                  </p>
                )}
                {tasks.map((w) => {
                  const href = workPath(w);
                  return (
                    <div
                      key={w.key}
                      className={`${styles.task} ${frames.task}`}
                    >
                      <Button variant="ghost" onClick={() => focusWork(w)}>
                        {w.title}
                        <small>
                          {panel === 'running' && w.step && w.step + ' · '}
                          {panel === 'handoffs' && w.handoff
                            ? name(w.handoff.from) + ' → ' + name(w.handoff.to)
                            : w.agentId
                              ? name(w.agentId)
                              : 'Unassigned'}
                        </small>
                      </Button>
                      {href && (
                        <WorkLink href={href}>
                          {w.approval ? 'Review' : 'Record'} <ArrowUpRight />
                        </WorkLink>
                      )}
                    </div>
                  );
                })}
                {panel === 'reviews' && (
                  <>
                    {failure && (
                      <WorkLink href={runPath(failure.id)}>
                        Failed · {workflowName(failure.workflowId!)}
                        <ArrowUpRight />
                      </WorkLink>
                    )}
                    <WorkLink href={reviewPath()}>
                      Open monitor <ArrowUpRight />
                    </WorkLink>
                  </>
                )}
                {panel === 'running' && (
                  <Link href="/workflows">
                    Workflows{' '}
                    <small>{workflows.data?.items.length ?? '–'}</small>
                  </Link>
                )}
                <Link href="/runs">
                  All runs <ArrowUpRight />
                </Link>
              </div>
            )}
            {panel === 'activity' && (
              <>
                <Activity
                  name={workflowName}
                  now={now}
                  runs={history}
                  loaded={!!runs.data || runs.isError}
                  online={runs.isSuccess && !runs.isPaused}
                />
                <div className={styles.rows}>
                  {recent.slice(0, 5).map(
                    (w) =>
                      w.runId && (
                        <WorkLink href={runPath(w.runId)} key={w.key}>
                          {w.title}
                          <small>{w.status}</small>
                        </WorkLink>
                      )
                  )}
                  <Link href="/runs">
                    All runs <ArrowUpRight />
                  </Link>
                </div>
              </>
            )}
            {panel === 'next' && (
              <div className={styles.rows}>
                {!next.length && (
                  <p>
                    {schedules.isError || schedules.isPaused
                      ? 'Schedules unavailable'
                      : schedules.isPending
                        ? 'Checking schedules…'
                        : 'No upcoming runs'}
                  </p>
                )}
                {next.map((s) => (
                  <Link
                    key={s.id}
                    href={
                      s.workflow_id
                        ? '/workflows/' + encodeURIComponent(s.workflow_id)
                        : '/workflows'
                    }
                  >
                    {scheduleName(s)}
                    <time dateTime={s.next_fire_at!}>
                      {when(s.next_fire_at!)}
                    </time>
                  </Link>
                ))}
                <Link href="/workflows">
                  Browse workflows <ArrowUpRight />
                </Link>
              </div>
            )}
            {panel === 'breaks' && (
              <div className={styles.rows}>
                {loading ? (
                  <p>Checking activity…</p>
                ) : breaks.length ? (
                  <>
                    <p>Simulated breaks</p>
                    {breaks.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </>
                ) : (
                  <p>No breaks right now</p>
                )}
                <Button variant="ghost" onClick={() => select('browse')}>
                  Browse agents
                </Button>
                {garden && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      select();
                      garden();
                    }}
                  >
                    <Building />
                    Visit campus
                  </Button>
                )}
              </div>
            )}
            {(panel === 'browse' || panel === 'agent') && (
              <>
                {panel === 'browse' && tools}
                {children}
                {panel === 'agent' && (
                  <div className={frames.shortcuts}>
                    <Button variant="outline" onClick={() => select('browse')}>
                      Browse
                    </Button>
                    {tools}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
