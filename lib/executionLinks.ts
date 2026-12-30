import type { ExecutionEventRecord, ExecutionRecord } from '@/types/runtime';
import type { WorkflowDefinition, WorkflowVersionRecord } from '@/types/workflows';

export function safeRecordId(id: unknown): id is string {
  return typeof id === 'string' && !!id.trim() && !/^[.]{1,2}$|[\\/\u0000-\u001f]/.test(id);
}

export function timelineHref(run: string, event?: string | null) {
  const params = new URLSearchParams({ evidence: 'timeline' });
  if (event) params.set('event', event);
  return '/runs/' + encodeURIComponent(run) + '?' + params;
}

export function eventTask(event?: ExecutionEventRecord) {
  const task =
    event?.task_id ?? event?.payload?.task_id ?? event?.payload?.taskId ?? event?.metadata?.task_id;
  return typeof task === 'string' ? task : undefined;
}

export function workflowTraceHref(
  run: ExecutionRecord,
  event: ExecutionEventRecord | undefined,
  definition?: WorkflowDefinition
) {
  const task = eventTask(event);
  if (
    !safeRecordId(run.workflow_id) ||
    !event ||
    event.execution_id !== run.id ||
    (event.workflow_id && event.workflow_id !== run.workflow_id) ||
    definition?.id !== run.workflow_id ||
    !task ||
    !definition.task_definitions?.some((t) => t.id === task)
  )
    return;
  return (
    '/workflows/' +
    encodeURIComponent(run.workflow_id) +
    '?' +
    new URLSearchParams({ run: run.id, task, event: event.id })
  );
}

// The same local event ID can occur in several executions. A summary or a
// projected agent/edge is never a second tick on a recorded timeline.
export function orderedEvents(runId: string, events: ExecutionEventRecord[]) {
  const unique = new Map<string, ExecutionEventRecord>();
  for (const event of events)
    if (event.execution_id === runId && event.id && !unique.has(event.id))
      unique.set(event.id, event);
  return [...unique.values()].sort(
    (a, b) =>
      (a.sequence ?? Infinity) - (b.sequence ?? Infinity) ||
      (a.timestamp ?? '').localeCompare(b.timestamp ?? '') ||
      a.id.localeCompare(b.id)
  );
}

export function revisionFor(run?: ExecutionRecord) {
  if (!run?.workflow_id || !run.workflow_version_id || run.metadata?.workflow_snapshot != null)
    return;
  const revision = Number(run.workflow_version_id.split(':v').at(-1));
  if (
    Number.isSafeInteger(revision) &&
    revision >= 0 &&
    run.workflow_version_id === run.workflow_id + ':v' + revision
  )
    return revision;
}

// Match the execution resolver on the backend. A malformed snapshot cannot
// fall through to an unrelated catalog entry, even if the task names match.
export function recordedDefinition(
  run: ExecutionRecord,
  version?: WorkflowVersionRecord
): WorkflowDefinition | undefined {
  const snapshot = run.metadata?.workflow_snapshot;
  const revision = revisionFor(run);
  if (
    snapshot == null &&
    (revision === undefined ||
      !version ||
      version.workflow_id !== run.workflow_id ||
      version.revision !== revision ||
      (version.id && version.id !== run.workflow_version_id))
  )
    return;
  const definition = (snapshot ?? version?.definition) as WorkflowDefinition | undefined;
  if (!definition?.id || typeof definition.name !== 'string') return;
  for (const key of [
    'agent_definitions',
    'task_definitions',
    'nodes',
    'edges',
    'tool_definitions',
    'memory_definitions',
  ] as const) {
    const rows = definition[key];
    if (
      rows != null &&
      (!Array.isArray(rows) || rows.some((row) => !row || typeof row.id !== 'string'))
    )
      return;
  }
  if (!run.workflow_id)
    return run.trigger_type === 'desk_task' &&
      !run.workflow_version_id &&
      definition.id === 'desk-' + run.id
      ? definition
      : undefined;
  if (definition.id !== run.workflow_id) return;
  if (
    run.workflow_version_id &&
    run.workflow_version_id !== definition.id + ':v' + definition.versioning?.revision
  )
    return;
  return definition;
}
