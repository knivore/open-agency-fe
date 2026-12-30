import type { RuntimeLogLine, RunLogEntry } from '@/types/runtime';
import { Badge } from '@/components/library/shadcn/badge';
import { formatDate } from './runValues';

function logLevelClass(level?: string | null) {
  if (level === 'error') {
    return 'border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/12 dark:text-red-100';
  }
  if (level === 'warn') {
    return 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-100';
  }
  return 'border-neutral-200 bg-white text-neutral-800 dark:border-white/10 dark:bg-white/5 dark:text-neutral-100';
}

function RuntimeLogLines({ lines }: { lines?: RuntimeLogLine[] }) {
  if (!lines || lines.length === 0) {
    return (
      <p className="text-sm text-neutral-500 dark:text-neutral-400">No structured logs reported.</p>
    );
  }

  return (
    <div className="space-y-2">
      {lines.map((line, index) => (
        <div
          key={`${line.sequence ?? index}-${line.event_type ?? 'event'}`}
          className={`rounded-md border px-3 py-2 text-sm ${logLevelClass(line.level)}`}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <span>{line.sequence != null ? `#${line.sequence}` : `#${index + 1}`}</span>
            {line.event_type ? <span>{line.event_type}</span> : null}
            {line.timestamp ? <span>{formatDate(line.timestamp)}</span> : null}
            {line.task_id ? <span>Task: {line.task_id}</span> : null}
          </div>
          <p className="mt-1 whitespace-pre-wrap wrap-break-word">{line.message || line.text}</p>
        </div>
      ))}
    </div>
  );
}

export function StructuredRuntimeLogs({ logs }: { logs?: RunLogEntry }) {
  const workflowLogs = logs?.workflow_logs ?? [];
  const agentLogs = logs?.agent_logs ?? [];
  const rawContainerLogs = logs?.raw_container_logs?.trim();

  if (workflowLogs.length === 0 && agentLogs.length === 0 && !rawContainerLogs) {
    return (
      <pre className="max-h-120 overflow-auto rounded-lg border border-neutral-200 bg-neutral-950 p-4 text-xs text-neutral-100 dark:border-white/10">
        {logs?.logs?.trim() || 'No runtime logs reported.'}
      </pre>
    );
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Workflow Logs
          </h3>
          <Badge variant="outline">{workflowLogs.length}</Badge>
        </div>
        <RuntimeLogLines lines={workflowLogs} />
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Agent Logs
          </h3>
          <Badge variant="outline">{agentLogs.length} agents</Badge>
        </div>
        {agentLogs.length === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            No agent-specific logs reported.
          </p>
        ) : (
          <div className="space-y-4">
            {agentLogs.map((group, index) => (
              <div key={group.agent_id || group.agent_name || index} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    {group.agent_name || group.agent_id || `Agent ${index + 1}`}
                  </h4>
                  {group.agent_id ? <Badge variant="secondary">{group.agent_id}</Badge> : null}
                  <Badge variant="outline">{group.logs.length}</Badge>
                </div>
                <RuntimeLogLines lines={group.logs} />
              </div>
            ))}
          </div>
        )}
      </section>

      {rawContainerLogs ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Container stdout/stderr
            </h3>
            <Badge variant="outline">
              {logs?.container_id || logs?.containerId || 'container'}
            </Badge>
          </div>
          <pre className="max-h-90 overflow-auto rounded-lg border border-neutral-200 bg-neutral-950 p-4 text-xs text-neutral-100 dark:border-white/10">
            {rawContainerLogs}
          </pre>
        </section>
      ) : null}
    </div>
  );
}

export function runLogEvidenceCount(logs?: RunLogEntry) {
  const workflowLogCount = logs?.workflow_logs?.length ?? 0;
  const agentLogCount =
    logs?.agent_logs?.reduce((total, group) => total + group.logs.length, 0) ?? 0;
  const rawLogCount = logs?.raw_container_logs?.trim() || logs?.logs?.trim() ? 1 : 0;
  return workflowLogCount + agentLogCount + rawLogCount;
}
