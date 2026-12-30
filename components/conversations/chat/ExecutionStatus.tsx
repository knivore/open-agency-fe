import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTransition } from 'react';
import { toast } from 'sonner';
import Link from 'next/link';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { logsApi } from '@/lib/api/backend/logs';
import { Badge } from '@/components/library/shadcn/badge';
import { runsApi } from '@/lib/api/backend/runs';
import { Button } from '@/components/library/shadcn/button';
import type { ConversationMessage } from '@/types/conversations';
import WorkflowRunActionButton from '@/components/workflow/WorkflowRunActionButton';
import { TERMINAL_RUN_STATUSES } from './turns';
import { timelineEventSummary, timelineEventLabel, executionPayloadFromMessage } from './toolCalls';
import { formatTimestamp, messageTypeLabel } from './conversationLabels';
import { ApprovalInnerWorkings } from '../approvals/ApprovalDiff';
import { DataBlock } from './DataBlock';

function ExecutionTimelinePreview({
  executionId,
  status,
}: {
  executionId: string;
  status?: string | null;
}) {
  const isTerminal = status ? TERMINAL_RUN_STATUSES.has(status) : false;
  const timelineQuery = useQuery({
    queryKey: queryKeys.backendRunTimeline(executionId),
    queryFn: () => logsApi.getRunTimeline(executionId),
    enabled: Boolean(executionId),
    refetchInterval: isTerminal ? false : 3000,
  });

  if (timelineQuery.isLoading) {
    return (
      <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-500 dark:border-white/10 dark:bg-slate-950/70 dark:text-slate-300">
        Loading execution timeline...
      </div>
    );
  }

  if (timelineQuery.isError) {
    return (
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-200">
        Execution timeline could not be loaded right now.
      </div>
    );
  }

  const events = timelineQuery.data?.events ?? [];
  const visibleEvents = events.slice(-6);

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-950/70">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          Execution timeline
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">{events.length} events</Badge>
          {timelineQuery.data?.execution_duration_ms != null ? (
            <Badge variant="outline">{timelineQuery.data.execution_duration_ms} ms</Badge>
          ) : null}
        </div>
      </div>

      {visibleEvents.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          No execution events recorded yet.
        </p>
      ) : (
        <ol className="mt-3 space-y-3">
          {visibleEvents.map((event) => {
            const summary = timelineEventSummary(event);
            return (
              <li key={event.id} className="flex gap-3 text-xs">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {timelineEventLabel(event.event_type)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">#{event.sequence}</span>
                    {event.timestamp ? (
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatTimestamp(event.timestamp)}
                      </span>
                    ) : null}
                  </div>
                  {summary ? (
                    <p className="mt-1 wrap-break-word text-slate-600 dark:text-slate-300">
                      {summary}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {events.length > visibleEvents.length ? (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Showing latest {visibleEvents.length} events. Open the run for the full timeline.
        </p>
      ) : null}
    </div>
  );
}

export function RunLifecycleActions({
  runId,
  workflowId,
  status,
}: {
  runId: string;
  workflowId?: string | null;
  status?: string | null;
}) {
  const queryClient = useQueryClient();
  const [isPending, startTransition] = useTransition();

  const normalizedStatus = typeof status === 'string' ? status : 'unknown';
  const canPause = normalizedStatus === 'running';
  const canResume = normalizedStatus === 'paused';
  const canCancel = !TERMINAL_RUN_STATUSES.has(normalizedStatus);

  const refreshQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.backendRun(runId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.backendRunEvents(runId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.backendRunTimeline(runId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.backendAgentRuns() }),
      workflowId
        ? queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowRuns(workflowId) })
        : Promise.resolve(),
    ]);
  };

  const runAction = (action: 'pause' | 'resume' | 'cancel') => {
    startTransition(() => {
      void toast.promise(
        (async () => {
          if (action === 'pause') {
            await runsApi.pauseRun(runId);
          } else if (action === 'resume') {
            await runsApi.resumeRun(runId);
          } else {
            await runsApi.cancelRun(runId);
          }
          await refreshQueries();
        })(),
        {
          loading:
            action === 'pause'
              ? 'Pausing run...'
              : action === 'resume'
                ? 'Resuming run...'
                : 'Cancelling run...',
          success:
            action === 'pause'
              ? 'Run paused.'
              : action === 'resume'
                ? 'Run resumed.'
                : 'Run cancellation requested.',
          error: (error) =>
            error instanceof Error
              ? error.message
              : action === 'pause'
                ? 'Failed to pause run.'
                : action === 'resume'
                  ? 'Failed to resume run.'
                  : 'Failed to cancel run.',
          position: 'top-right',
        }
      );
    });
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!canPause || isPending}
        onClick={() => runAction('pause')}
      >
        {isPending && canPause ? 'Pausing...' : 'Pause'}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!canResume || isPending}
        onClick={() => runAction('resume')}
      >
        {isPending && canResume ? 'Resuming...' : 'Resume'}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!canCancel || isPending}
        onClick={() => runAction('cancel')}
      >
        {isPending && canCancel ? 'Cancelling...' : 'Cancel'}
      </Button>
    </>
  );
}

export function ExecutionStatusCard({
  message,
  onPlayOutcome,
}: {
  message: ConversationMessage;
  onPlayOutcome?: () => void;
}) {
  const execution = executionPayloadFromMessage(message);
  if (!execution?.executionId) {
    return null;
  }

  const isCompleted = message.message_type === 'execution_completed';

  return (
    <div className="mr-auto ml-0 max-w-3xl rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm shadow-sm dark:border-cyan-400/24 dark:bg-[linear-gradient(180deg,rgba(16,42,70,0.42)_0%,rgba(12,18,32,0.98)_100%)] dark:text-slate-100 dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">
            {messageTypeLabel(message, '')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-cyan-100/90">
            {execution.executionId}
          </p>
        </div>
        <Badge variant={isCompleted ? 'successful' : 'secondary'}>
          {execution.status ? execution.status : isCompleted ? 'Completed' : 'Running'}
        </Badge>
      </div>
      {execution.workflowName ||
      execution.workflowId ||
      execution.summary ||
      execution.finalOutput ? (
        <ApprovalInnerWorkings
          title="Execution details"
          description="Open to inspect the workflow, summary, final output, and timeline."
        >
          <div className="space-y-3">
            {execution.workflowName || execution.workflowId ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-cyan-100/85">
                Workflow:{' '}
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {execution.workflowName || execution.workflowId}
                </span>
              </div>
            ) : null}
            {execution.summary ? <DataBlock title="Summary" value={execution.summary} /> : null}
            {execution.finalOutput ? (
              <DataBlock title="Final Output" value={execution.finalOutput} />
            ) : null}
          </div>
          <ExecutionTimelinePreview executionId={execution.executionId} status={execution.status} />
        </ApprovalInnerWorkings>
      ) : (
        <ExecutionTimelinePreview executionId={execution.executionId} status={execution.status} />
      )}
      <div className="mt-3">
        <div className="flex flex-wrap gap-2">
          {onPlayOutcome ? (
            <Button type="button" variant="outline" size="sm" onClick={onPlayOutcome}>
              Play outcome
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm">
            <Link href={`/runs/${execution.executionId}`}>Open run</Link>
          </Button>
          {execution.workflowId ? (
            <WorkflowRunActionButton workflowId={execution.workflowId} label="Run again" />
          ) : null}
          <RunLifecycleActions
            runId={execution.executionId}
            workflowId={execution.workflowId}
            status={execution.status}
          />
        </div>
      </div>
    </div>
  );
}
