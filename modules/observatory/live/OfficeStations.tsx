import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useId,
  useSyncExternalStore,
  type ReactNode,
  type CSSProperties,
} from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Phone,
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
import {
  latestRuns,
  nextSchedules,
  reviewPath,
  runStart,
  hour,
} from '@/components/workspace/dashboard';
import type { useDashboard } from '@/components/workspace/useDashboard';
import { requestAssistantOpen } from '@/lib/assistant/events';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { Work } from './activity';
import { workPath } from './workPath';
import {
  displayAnchors,
  onScreen,
  titles,
  type Display,
} from './officeDisplays';
import styles from './OfficeDisplays.module.css';
import frames from './InspectorFrames.module.css';

export type Dashboard = ReturnType<typeof useDashboard>;
type Props = {
  dashboard: Dashboard;
  floor: ObservatoryMap;
  camera: LiveCamera;
  now: number;
  loading: boolean;
  work: Work[];
  recent: Work[];
  breaks: string[];
  name: (id: string) => string;
  inspect: (key: string, id?: string) => void;
  panel?: Display;
  inspector?: string;
  select: (display?: Display) => void;
  garden: () => void;
  tools: ReactNode;
  children: ReactNode;
};
const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const dayFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});
const runPath = (id: string) => '/runs/' + encodeURIComponent(id);

export function OfficeDisplays({
  dashboard,
  floor,
  camera,
  now,
  loading,
  work,
  recent,
  breaks,
  name,
  inspect,
  panel,
  inspector,
  select,
  garden,
  tools,
  children,
}: Props) {
  const { workflows, runs, active, executions, schedules, reviews } = dashboard;
  const displayId = useId();
  const phone = useContext(OfficePhoneSlot);
  const openMenu = useContext(OpenWorkspaceMenu);
  const view = useSyncExternalStore(camera.subscribe, camera.overview);
  const anchors = useMemo(() => displayAnchors(floor), [floor]);
  const current = work.filter((w) => w.status === 'running' && w.runId);
  const approvals = work.filter((w) => w.approval);
  const next = nextSchedules(schedules.data ?? [], now);
  const issues = [workflows, runs, active, reviews, schedules].filter(
    (q) => q.isError || q.isPaused
  );
  const minute = Math.floor(now / 60000);
  const history = useMemo(() => {
    // Preserve completions from the newer poll when active and history disagree.
    const merged =
      active.dataUpdatedAt > runs.dataUpdatedAt
        ? [...(runs.data ?? []), ...(executions ?? [])]
        : [...(executions ?? []), ...(runs.data ?? [])];
    return latestRuns(
      [...new Map(merged.map((r) => [r.id, r])).values()],
      (minute + 1) * 60000
    );
  }, [runs.data, runs.dataUpdatedAt, active.dataUpdatedAt, executions, minute]);
  const failure = useMemo(() => {
    const seen = new Set<string>();
    return history.find((run) => {
      if (!run.workflowId || seen.has(run.workflowId)) return false;
      seen.add(run.workflowId);
      return run.status === 'failed';
    });
  }, [history]);
  const volumes = useMemo(() => {
    const bins = Array<number>(12).fill(0);
    for (const run of history) {
      const i =
        11 - Math.floor((minute * 60000 + 59999 - runStart(run)) / (hour / 2));
      if (i >= 0 && i < 12) bins[i]++;
    }
    return bins;
  }, [history, minute]);
  const names = new Map(workflows.data?.items.map((w) => [w.id, w.name]));
  const workflowName = (id: string) => names.get(id) || id;
  const when = (iso: string) => {
    const date = new Date(iso);
    return (
      (new Date(now).toDateString() === date.toDateString()
        ? ''
        : dayFormat.format(date) + ' · ') + timeFormat.format(date)
    );
  };
  const note = loading
    ? 'Updating'
    : approvals.length
      ? approvals.length + ' approval' + (approvals.length === 1 ? '' : 's')
      : failure
        ? 'Run failed'
        : '0 approvals';
  const labels: Partial<Record<Display, ReactNode>> = {
    directory: 'Directory',
    phone: <Phone aria-hidden />,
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
    activity: (
      <>
        {volumes.some(Boolean) && (
          <span aria-hidden className={styles.bars}>
            {volumes.map((v, i) => (
              <i
                key={i}
                style={{ height: (100 * v) / Math.max(...volumes) + '%' }}
              />
            ))}
          </span>
        )}
        Last 6h
      </>
    ),
    breaks: breaks.length ? breaks.length + ' on break' : 'Breaks',
    handoffs: 'Handoffs',
  };
  const close = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLElement>(null);
  const detail = panel === 'agent' ? inspector : undefined;
  const origin = useRef<HTMLElement | null>(null);
  const closePanel = () => {
    select(undefined);
    if (origin.current?.isConnected)
      origin.current.focus({ preventScroll: true });
  };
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
        select(undefined);
        origin.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [panel, select, detail]);
  const focusWork = (w: Work) => {
    select('agent');
    inspect(w.key, w.agentId);
  };
  const available =
    view && anchors.map((a) => ({ ...a, ...onScreen(a, view) }));
  const reception = available?.find(
    (a) =>
      a.display === 'phone' &&
      a.left > 0 &&
      a.left < 100 &&
      a.top > 0 &&
      a.top < 100
  );
  const anchor = available?.find((a) => a.display === panel);
  const large = panel === 'browse' || panel === 'agent' || panel === 'activity';
  const position =
    anchor && !large
      ? ({
          '--anchor-x': anchor.left + '%',
          '--anchor-y': anchor.top + '%',
        } as CSSProperties)
      : undefined;
  const stale = loading || !!issues.length;
  const tasks =
    panel === 'reviews'
      ? approvals
      : panel === 'handoffs'
        ? work.filter((w) => w.handoff)
        : current;
  return (
    <>
      <div
        className={`${styles.layer} ${frames.layer}`}
        aria-label="Office stations"
        role="group"
      >
        {reception && (
          <div
            ref={phone}
            className={styles.mic}
            style={{ left: reception.left + '%', top: reception.top + '%' }}
          />
        )}
        {available?.map(({ display, left, top }) => {
          if (left < 0 || left > 100 || top < 0 || top > 100) {
            // Keep the same keyed button while the camera moves off the sign.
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
          const style = { left: left + '%', top: top + '%' };
          if (display === 'runs')
            return (
              <Link
                key={display}
                className={styles.station}
                style={style}
                href="/runs"
                aria-label="Runs"
              >
                <span>
                  Runs <ArrowUpRight aria-hidden />
                </span>
              </Link>
            );
          const tone =
            display === 'reviews' && (approvals.length || failure)
              ? 'amber'
              : display === 'running' || display === 'activity'
                ? 'screen'
                : display === 'next'
                  ? 'paper'
                  : undefined;
          return (
            <button
              type="button"
              key={display}
              className={styles.station}
              style={style}
              data-display={display}
              data-tone={tone}
              aria-describedby={displayId + display}
              aria-label={titles[display]}
              aria-expanded={panel === display}
              title={titles[display]}
              onClick={(e) => {
                if (display === panel) {
                  closePanel();
                  return;
                }
                origin.current = e.currentTarget;
                select(display);
              }}
            >
              <span id={displayId + display}>
                {labels[display]}
                {stale &&
                  ['reviews', 'activity', 'running'].includes(display) && (
                    <b aria-label="Updates delayed">!</b>
                  )}
              </span>
            </button>
          );
        })}
      </div>
      {!available?.some((a) => a.display === 'directory') && (
        <Button className={styles.recover} onClick={() => select('directory')}>
          Office directory
        </Button>
      )}
      {panel && (
        <section
          key={panel}
          ref={surface}
          role="region"
          aria-label={detail ?? titles[panel]}
          className={`${styles.pop} ${frames.frame}`}
          data-inspector={detail ? true : undefined}
          style={position}
          data-station={panel}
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
                  <Button variant="outline" asChild>
                    <Link href="/observatory/builder">
                      <PanelsTopLeft />
                      Edit layout
                    </Link>
                  </Button>
                  {tools}
                </div>
                <nav className={styles.rows} aria-label="Office directory">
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
                            ? work.filter((w) => w.handoff).length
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
                        <Link href={href}>
                          {w.approval ? 'Review' : 'Record'} <ArrowUpRight />
                        </Link>
                      )}
                    </div>
                  );
                })}
                {panel === 'reviews' && (
                  <>
                    {failure && (
                      <Link href={runPath(failure.id)}>
                        Failed · {workflowName(failure.workflowId!)}
                        <ArrowUpRight />
                      </Link>
                    )}
                    <Link href={reviewPath()}>
                      Open monitor <ArrowUpRight />
                    </Link>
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
                        <Link href={runPath(w.runId)} key={w.key}>
                          {w.title}
                          <small>{w.status}</small>
                        </Link>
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
                    {s.name ||
                      workflowName(s.workflow_id || 'Scheduled workflow')}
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
                <p>
                  {loading
                    ? 'Checking activity…'
                    : breaks.length
                      ? breaks.join(', ') + ' · on a simulated break'
                      : 'No shared breaks right now'}
                </p>
                <Button variant="ghost" onClick={() => select('browse')}>
                  Browse agents
                </Button>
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
