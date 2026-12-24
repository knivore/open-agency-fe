'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  Activity as PulseIcon,
  Workflow,
  ClipboardCheck,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  CircleCheck,
  GripVertical,
  Mail,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react';
import PageHeader from '@/components/app-shell/PageHeader';
import { AppInlineState } from '@/components/app-shell/AppState';
import { Button } from '@/components/library/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/library/shadcn/dialog';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import { useAgencyUserPreferences } from '@/lib/userPreferences';
import { executionReviews } from '@/modules/observatory/live/activity';
import { LiveObservatory } from '@/modules/observatory/live/LiveObservatory';
import { Activity } from './Activity';
import {
  columns,
  defaultLayout,
  labels,
  latestRuns,
  reviewPath,
  nextSchedules,
  readLayout,
  runStart,
  swapWidgets,
  type Layout,
  type Widget,
} from './dashboard';
import { useDashboard } from './useDashboard';
import styles from './workspace.module.css';

function Customize({ layout, save }: { layout: Layout; save: (layout: Layout) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className={styles.custom}>
          <SlidersHorizontal />
          <span>Customize</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Customize workspace</DialogTitle>
        <DialogDescription>
          Choose what appears on this device and reorder each column.
        </DialogDescription>
        {columns.map((column, i) => {
          const group = layout.order.filter((k) => column.includes(k));
          return (
            <fieldset key={i} className="space-y-2 border-t pt-2">
              <legend className="pr-3 text-sm text-muted-foreground">
                {i ? 'Side column' : 'Main column'}
              </legend>
              {group.map((key, index) => {
                const visible = !layout.hidden.includes(key);
                return (
                  <div className="flex items-center gap-2" key={key}>
                    <Checkbox
                      aria-label={labels[key]}
                      checked={visible}
                      disabled={visible && layout.hidden.length === layout.order.length - 1}
                      onCheckedChange={(checked) =>
                        save({
                          ...layout,
                          hidden: checked
                            ? layout.hidden.filter((k) => k !== key)
                            : [...layout.hidden, key],
                        })
                      }
                    />
                    <span className="flex-1">{labels[key]}</span>
                    {[-1, 1].map((step) => (
                      <Button
                        variant="ghost"
                        size="icon"
                        key={step}
                        aria-label={'Move ' + labels[key] + (step < 0 ? ' up' : ' down')}
                        disabled={!group[index + step]}
                        onClick={() => save(swapWidgets(layout, key, group[index + step]))}
                      >
                        {step < 0 ? <ArrowUp /> : <ArrowDown />}
                      </Button>
                    ))}
                  </div>
                );
              })}
            </fieldset>
          );
        })}
        <div className="flex justify-between">
          <Button variant="outline" onClick={() => save(defaultLayout)}>
            Reset layout
          </Button>
          <Button onClick={() => setOpen(false)}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Dashboard({ storageKey }: { storageKey: string }) {
  const {
    preferences: { interfaceMode },
  } = useAgencyUserPreferences();
  const [layout, setLayout] = useState(() => {
    try {
      return readLayout(localStorage.getItem(storageKey));
    } catch {
      return defaultLayout;
    }
  });
  const activity = useDashboard(!layout.hidden.includes('observatory'));
  const { workflows, runs, active, reviews, schedules, executions } = activity;
  const [drag, setDrag] = useState<Widget>();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, []);
  function save(next: Layout) {
    setLayout(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Keep changes in memory if storage is disabled. */
    }
  }
  const definitions = workflows.data?.items;
  const names = new Map(definitions?.map((w) => [w.id, w.name]));
  const name = (id: string) => names.get(id) || id;
  const date = new Date(now);
  const part = date.getHours() < 12 ? 'Morning' : date.getHours() < 18 ? 'Afternoon' : 'Evening';
  const pending = reviews.data?.pending_approvals.filter((request) => request.status === 'pending');
  const approval = pending?.[0];
  const waiting = executionReviews(executions ?? [], pending ?? []);
  const approvalCount =
    pending || waiting.length ? (pending?.length ?? 0) + waiting.length : undefined;
  const reviewLink = reviewPath(approval?.id, waiting[0]?.id);
  const upcoming = nextSchedules(schedules.data ?? [], now);
  const current = executions?.filter((r) => r.status === 'running');
  // Active executions can predate the history page. Keep terminal results from the newer poll.
  const merged =
    active.dataUpdatedAt > runs.dataUpdatedAt
      ? [...(runs.data ?? []), ...(executions ?? [])]
      : [...(executions ?? []), ...(runs.data ?? [])];
  const history = latestRuns([...new Map(merged.map((run) => [run.id, run])).values()], now);
  // A successful retry supersedes a failure for the same workflow.
  const latestByWorkflow = new Map(
    history
      .slice()
      .reverse()
      .map((run) => [run.workflowId, run])
  );
  const failed = history.find(
    (run) => run.status === 'failed' && latestByWorkflow.get(run.workflowId) === run
  );
  const problems = [workflows, runs, active, reviews, schedules].filter((q) => q.isError);
  const visibleColumns = columns
    .map((column) => layout.order.filter((k) => column.includes(k) && !layout.hidden.includes(k)))
    .filter((col) => col.length);
  const widgets: Record<Widget, ReactNode> = {
    overview: (
      <>
        <div aria-hidden className={styles.landscape}>
          <svg viewBox="0 0 660 166" preserveAspectRatio="none" stroke="currentColor" fill="none">
            {Array.from({ length: 28 }, (_, i) => (
              <path
                key={i}
                opacity={0.25 + i * 0.009}
                d={`M240 180 Q325 ${172 - i} 403 ${121 + i * 2} T550 ${110 + i * 2.6} T710 ${60 + i * 3}`}
              />
            ))}
            {Array.from({ length: 22 }, (_, i) => (
              <path
                key={i}
                opacity=".42"
                d={`M330 190 Q420 ${100 + i * 5} 490 ${110 + i * 3} T670 ${62 + i * 5}`}
              />
            ))}
          </svg>
        </div>
        <h2>{part} overview</h2>
        <p>
          {date.toLocaleDateString('en-GB', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
        <div className={styles.counts}>
          <Link href="/runs">
            <PulseIcon aria-hidden />
            <b>{current?.length ?? '–'}</b> running
          </Link>
          <Link href="/workflows">
            <Workflow aria-hidden />
            <b>{definitions?.length ?? '–'}</b> workflow{definitions?.length === 1 ? '' : 's'}
          </Link>
          <Link href={reviewLink}>
            <ClipboardCheck aria-hidden />
            <b>{approvalCount ?? '–'}</b> approval{approvalCount === 1 ? '' : 's'}
          </Link>
        </div>
      </>
    ),
    observatory: <LiveObservatory activity={activity} />,
    activity: (
      <Activity
        name={name}
        now={now}
        runs={history}
        online={runs.isSuccess && !runs.isPaused}
        loaded={!!runs.data || runs.isError}
      />
    ),
    attention: (
      <>
        <h2>Needs attention</h2>
        <div className={styles.item}>
          <span>{approval || waiting.length ? <Mail /> : <CircleCheck />}</span>
          <div>
            <h3>
              {approval
                ? approval.approval_type.replaceAll('_', ' ')
                : waiting.length
                  ? name(waiting[0].workflowId ?? waiting[0].id)
                  : reviews.isError
                    ? 'Approvals unavailable'
                    : pending
                      ? 'No pending approvals'
                      : 'Checking approvals…'}
            </h3>
            {approval && (
              <>
                <p>Awaiting approval</p>
                <p>{approval.summary}</p>
              </>
            )}
            {!approval && waiting.length > 0 && <p>Awaiting approval</p>}
            <Link className={styles.primary} href={reviewLink}>
              {approval || waiting.length ? 'Review' : 'Open monitor'}
            </Link>
          </div>
        </div>
        {failed ? (
          <div className={styles.item}>
            <span>
              <TriangleAlert />
            </span>
            <div>
              <h3>{name(failed.workflowId!)}</h3>
              <p>
                Run failed ·{' '}
                {new Date(runStart(failed)).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                })}
              </p>
              <Link href={'/runs/' + encodeURIComponent(failed.id)}>
                Inspect <ArrowUpRight size={19} />
              </Link>
            </div>
          </div>
        ) : !current?.length || layout.hidden.includes('observatory') ? (
          <div className={styles.item}>
            <span>
              <CircleCheck />
            </span>
            <div>
              <h3>{runs.isError ? 'Run history unavailable' : 'Latest activity'}</h3>
              <p>{history.length ? name(history[0].workflowId!) : 'Workflow run history'}</p>
              <Link href="/runs">
                View runs <ArrowUpRight size={18} />
              </Link>
            </div>
          </div>
        ) : null}
        {!!current?.length && !layout.hidden.includes('observatory') && (
          <div className={styles.liveList}>
            <h3>Running now</h3>
            {current.slice(0, 4).map((run) => (
              <Link key={run.id} href={'/observatory?focus=' + encodeURIComponent('run:' + run.id)}>
                <span>{name(run.workflowId ?? run.id)}</span>
                <ArrowUpRight size={16} aria-hidden />
              </Link>
            ))}
            {current.length > 4 && <Link href="/observatory">View all {current.length} runs</Link>}
          </div>
        )}
      </>
    ),
    next: (
      <>
        <h2>Up next</h2>
        {upcoming.length ? (
          <ol className={styles.schedule}>
            {upcoming.map((s) => {
              const t = new Date(s.next_fire_at!);
              return (
                <li key={s.id}>
                  <time dateTime={s.next_fire_at!}>
                    {t.toDateString() !== date.toDateString() &&
                      t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · '}
                    {t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                  </time>
                  <Link
                    href={
                      s.workflow_id
                        ? '/workflows/' + encodeURIComponent(s.workflow_id)
                        : '/workflows'
                    }
                  >
                    {s.name || name(s.workflow_id || 'Scheduled workflow')}
                  </Link>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className={styles.item}>
            <span>
              <CalendarDays />
            </span>
            <div>
              <h3>
                {schedules.isError
                  ? 'Schedules unavailable'
                  : schedules.data
                    ? 'No upcoming runs'
                    : 'Checking schedules…'}
              </h3>
              <p>Choose a workflow to manage its schedule.</p>
              <Link href="/workflows">
                Browse workflows <ArrowUpRight size={18} />
              </Link>
            </div>
          </div>
        )}
      </>
    ),
  };
  return (
    <div className={styles.home}>
      <PageHeader
        title="My workspace"
        className={styles.title}
        actions={
          <div className={styles.dashboardActions}>
            <Link href="/observatory">
              <ArrowUpRight aria-hidden size={17} />
              Observatory
            </Link>
            <Customize layout={layout} save={save} />
          </div>
        }
      />
      {!!problems.length && (
        <AppInlineState
          variant="error"
          title="Some workspace data could not refresh"
          actionLabel="Retry"
          onAction={() => problems.forEach((p) => void p.refetch())}
          className="mb-4"
        />
      )}
      <div className={styles.grid} data-single={visibleColumns.length === 1 || undefined}>
        {visibleColumns.map((group) => (
          <div key={columns.findIndex((col) => col.includes(group[0]))} className={styles.column}>
            {group.map((key) => (
              <section
                key={key}
                aria-label={labels[key]}
                className={styles[key]}
                data-drop={(drag && drag !== key && group.includes(drag)) || undefined}
                onDragOver={(e) => {
                  if (drag && group.includes(drag)) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (drag && group.includes(drag)) {
                    e.preventDefault();
                    save(swapWidgets(layout, key, drag));
                    setDrag(undefined);
                  }
                }}
              >
                {group.length > 1 && (
                  <span
                    aria-hidden
                    className={styles.grip}
                    title="Drag to reorder this column"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', key);
                      setDrag(key);
                    }}
                    onDragEnd={() => setDrag(undefined)}
                  >
                    <GripVertical />
                  </span>
                )}
                {widgets[key]}
              </section>
            ))}
          </div>
        ))}
      </div>
      {interfaceMode === 'advanced' && (
        <nav className={styles.operations} aria-label="Operations">
          <Link href="/runtime">Runtime</Link>
          <Link href="/operations/memory">Memory operations</Link>
          <Link href="/operators">Operators</Link>
        </nav>
      )}
    </div>
  );
}

export default function WorkspaceHome() {
  const { data, status } = useSession();
  const { isLoaded } = useAgencyUserPreferences();
  // Hydrate the correct account and its local widget order before displaying the dashboard.
  if (!isLoaded || status === 'loading')
    return <AppInlineState variant="loading" title="Loading workspace" className="mt-6" />;
  const key = 'agency.workspace.layout.' + (data?.user?.id ?? 'local');
  return <Dashboard key={key} storageKey={key} />;
}
