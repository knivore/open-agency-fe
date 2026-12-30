import type { AgentRun, ScheduleDefinition } from '@/types/runtime';

export const monitorPath = '/operations/main-agent-monitor';
export const runPath = (id: string) => '/runs/' + encodeURIComponent(id);

// Deep links only select a review. The monitor and run workspaces retain all
// authorization, evidence and explicit decision steps.
export function reviewPath(requestId?: string, runId?: string) {
  if (requestId)
    return monitorPath + '?approval=' + encodeURIComponent(requestId) + '#approval-inbox';
  if (runId) return runPath(runId) + '?evidence=approvals#run-evidence';
  return monitorPath;
}
export const ranges = [6, 24, 168, 720];
export const hour = 3_600_000;

export function runStart(run: AgentRun) {
  return Date.parse(run.startedAt || run.createdAt || '');
}

export function runEnd(run: AgentRun, now: number) {
  // Only extend a bar to the present when the server still reports an active run.
  if (run.status === 'running' && !run.completedAt) return now;
  const end = Date.parse(run.completedAt || run.updatedAt || '');
  return Number.isFinite(end) ? Math.max(runStart(run), end) : runStart(run);
}

export function latestRuns(runs: AgentRun[], now: number) {
  return runs
    .filter((run) => run.workflowId && runStart(run) <= now)
    .sort((a, b) => runStart(b) - runStart(a));
}

export function timeline(runs: AgentRun[], now: number, hours: number) {
  const span = hours * hour;
  const from = now - span;
  const rows = new Map<string, { run: AgentRun; left: number; width: number }[]>();
  for (const run of runs) {
    const start = Math.max(from, runStart(run));
    const end = Math.min(now, runEnd(run, now));
    if (!run.workflowId || end < start || !Number.isFinite(start)) continue;
    const row = rows.get(run.workflowId) ?? [];
    row.push({ run, left: (100 * (start - from)) / span, width: (100 * (end - start)) / span });
    rows.set(run.workflowId, row);
  }
  return [...rows.entries()]
    .sort(
      ([, a], [, b]) =>
        Number(b.some((x) => x.run.status === 'running')) -
        Number(a.some((x) => x.run.status === 'running'))
    )
    .slice(0, 4);
}

// Prefer a useful comparison across workflows when the last few hours are sparse.
// A manually selected window always wins, even when it contains no runs.
export function initialRange(runs: AgentRun[], now: number) {
  let best = 6;
  let count = 0;
  for (const h of ranges) {
    const ids = new Set(
      runs.filter((run) => runEnd(run, now) >= now - h * hour).map((run) => run.workflowId)
    );
    if (ids.size > count) {
      best = h;
      count = ids.size;
    }
    if (count >= 3 || (h === 168 && count > 0)) break;
  }
  return best;
}

export function nextSchedules(schedules: ScheduleDefinition[], now: number) {
  return schedules
    .filter((s) => s.enabled !== false && Date.parse(s.next_fire_at || '') >= now)
    .sort((a, b) => Date.parse(a.next_fire_at!) - Date.parse(b.next_fire_at!))
    .slice(0, 3);
}

export const labels = {
  overview: 'Overview',
  observatory: 'Observatory',
  activity: 'Workflow activity',
  attention: 'Needs attention',
  next: 'Up next',
};
export type Widget = keyof typeof labels;
export const columns: Widget[][] = [
  ['overview', 'observatory', 'activity'],
  ['attention', 'next'],
];
export type Layout = { order: Widget[]; hidden: Widget[] };
export const defaultLayout: Layout = { order: columns.flat(), hidden: [] };

export function readLayout(raw: string | null): Layout {
  try {
    const stored = JSON.parse(raw || '{}');
    const widgets = defaultLayout.order;
    const order = Array.isArray(stored.order)
      ? stored.order.filter((key: Widget) => widgets.includes(key))
      : [];
    // Insert the new widget next to activity without resetting a saved column order.
    if (!order.includes('observatory') && order.includes('activity')) {
      order.splice(order.indexOf('activity'), 0, 'observatory');
    }
    const hidden = widgets.filter(
      (key) => Array.isArray(stored.hidden) && stored.hidden.includes(key)
    );
    return {
      order: [...new Set<Widget>([...order, ...widgets])],
      hidden: hidden.length === widgets.length ? [] : hidden,
    };
  } catch {
    return defaultLayout;
  }
}

export function swapWidgets(layout: Layout, a: Widget, b: Widget) {
  return { ...layout, order: layout.order.map((key) => (key === a ? b : key === b ? a : key)) };
}
