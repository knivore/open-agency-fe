import { useMemo } from 'react';
import {
  latestRuns,
  nextSchedules,
  runStart,
  hour,
} from '@/components/workspace/dashboard';
import type { Dashboard } from '@/components/workspace/useDashboard';
import { workDetail, type Work } from './activity';

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const dayFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

// Render only the same display names and summaries used by the inspector.
// Workflow descriptions, tool inputs and event payloads stay off the floor.
export type Board = {
  heading: string;
  compact: string;
  rows: { key: string; label: string; detail: string }[];
  empty: string;
  delayed?: boolean;
};

export type SummaryBoard = 'running' | 'reviews' | 'next';

// Derive the briefing, wall readouts and expanded queues from the same snapshot.
// Outdoor visits keep the briefing even while the indoor displays are unmounted.
export function useOfficeBoards(
  dashboard: Dashboard,
  work: Work[],
  now: number,
  name: (id: string) => string
) {
  const { workflows, runs, active, snapshots, schedules, reviews } = dashboard;
  const current = work.filter((w) => w.status === 'running' && w.runId);
  const approvals = work.filter((w) => w.approval);
  const next = nextSchedules(schedules.data ?? [], now);
  const issues = [workflows, runs, active, reviews, schedules].filter(
    (q) => q.isError || q.isPaused
  );
  const minute = Math.floor(now / 60000);
  const history = useMemo(
    () => latestRuns([...snapshots.values()], (minute + 1) * 60000),
    [snapshots, minute]
  );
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

  const scheduleName = (schedule: (typeof next)[number]) =>
    schedule.name?.trim() ||
    workflowName(schedule.workflow_id || 'Scheduled workflow');
  const agentName = (w: Work) => (w.agentId ? name(w.agentId) : '');
  const volume = volumes.reduce((sum, count) => sum + count, 0);
  const activeOffline = active.isPaused || active.isError;
  const reviewOffline = reviews.isPaused || reviews.isError;
  const scheduleOffline = schedules.isPaused || schedules.isError;
  // Limit the wall displays to two lines. Opening the sign still exposes the full queue.
  const boards: Record<SummaryBoard, Board> = {
    running: {
      compact: active.data ? current.length + ' live' : '–',
      heading: active.data ? current.length + ' running' : 'Running work',
      delayed: activeOffline || dashboard.delayed,
      empty: activeOffline
        ? 'Feed unavailable'
        : active.isPending
          ? 'Checking work…'
          : 'No active runs',
      rows: current.slice(0, 2).map((w) => ({
        key: w.key,
        label: agentName(w) || 'Unassigned',
        detail: workDetail(w, agentName(w)),
      })),
    },
    reviews: {
      compact: approvals.length
        ? approvals.length + ' req'
        : failure
          ? 'Fail'
          : reviews.data
            ? 'Clear'
            : '–',
      heading: approvals.length
        ? approvals.length +
          (approvals.length === 1 ? ' approval' : ' approvals')
        : failure
          ? 'Run failed'
          : 'Approvals',
      delayed: reviewOffline || activeOffline || dashboard.delayed,
      empty:
        reviewOffline || activeOffline
          ? 'Queue unavailable'
          : reviews.isPending || active.isPending
            ? 'Checking reviews…'
            : 'All clear',
      rows: approvals.length
        ? approvals.slice(0, 2).map((w) => ({
            key: w.key,
            label: agentName(w),
            detail: w.title,
          }))
        : failure
          ? [
              {
                key: failure.id,
                label: 'Failed',
                detail: workflowName(failure.workflowId!),
              },
            ]
          : [],
    },
    next: {
      heading: 'Up next',
      compact: next.length
        ? timeFormat.format(new Date(next[0].next_fire_at!))
        : schedules.data
          ? '–:–'
          : '–',
      delayed: scheduleOffline,
      empty: scheduleOffline
        ? 'Schedule unavailable'
        : schedules.isPending
          ? 'Checking times…'
          : 'No upcoming runs',
      rows: next.slice(0, 2).map((s) => ({
        key: s.id,
        label: when(s.next_fire_at!),
        detail: scheduleName(s),
      })),
    },
  };

  return {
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
  };
}

export type OfficeBoards = ReturnType<typeof useOfficeBoards>;
