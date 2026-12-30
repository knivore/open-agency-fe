import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from '@/components/library/shadcn/card';
import { cn } from '@/lib/utils';
import type { RunSessionSummary } from '@/types/runtime';
import { runStatusTone } from '@/lib/runs/runPresentation';
import RunStatusBadge from '@/components/runs/components/RunStatusBadge';
import { isTerminalRunStatus } from '@/lib/runs/runLifecycle';
import { Badge } from '@/components/library/shadcn/badge';
import { ErrorAlert } from '@/components/agent-app/StatePanels';
import { formatDate } from './runValues';
import type { RunDetail, RunDetailView, RunDetailData } from './runView';

function containerStatusTone(status?: string | null) {
  switch (status) {
    case 'running':
    case 'healthy':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200';
    case 'created':
    case 'starting':
    case 'restarting':
      return 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200';
    case 'exited':
    case 'removed':
    case 'failed':
    case 'dead':
      return 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-200';
    default:
      return 'border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-white/10 dark:bg-white/6 dark:text-neutral-200';
  }
}

function SummaryCard({
  title,
  value,
  description,
  children,
  className,
}: {
  title: string;
  value?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        'border-neutral-200 shadow-sm dark:border-white/10 dark:bg-[rgba(10,17,30,0.78)]',
        className
      )}
    >
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {children ?? (
          <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{value}</div>
        )}
        {description ? (
          <div className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">{description}</div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function RunSummary({ run }: { run: RunSessionSummary }) {
  const statusTone = runStatusTone(run.status);
  const containerStatus = run.container?.status || 'Not attached';

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <SummaryCard
        title="Status"
        className={cn('border-l-4 lg:col-span-4', statusTone.card)}
        description={
          run.currentNodeId ? (
            <>
              Current node <span className="font-mono">{run.currentNodeId}</span>
            </>
          ) : (
            'No active node reported'
          )
        }
      >
        <div className="flex items-center justify-between gap-3">
          <RunStatusBadge status={run.status} className="px-3 py-1 text-sm" />
          <span className={cn('text-xs font-medium', statusTone.text)}>
            {isTerminalRunStatus(run.status) ? 'Terminal' : 'Active'}
          </span>
        </div>
      </SummaryCard>
      <SummaryCard
        title="Created"
        value={formatDate(run.createdAt)}
        description="Queued by the backend"
        className="lg:col-span-2"
      />
      <SummaryCard
        title="Started"
        value={formatDate(run.startedAt)}
        description="Runtime handoff"
        className="lg:col-span-2"
      />
      <SummaryCard
        title="Completed"
        value={formatDate(run.completedAt)}
        description="Final state timestamp"
        className="lg:col-span-2"
      />
      <SummaryCard
        title="Last Heartbeat"
        value={formatDate(run.lastHeartbeatAt)}
        description="Worker liveness"
        className="lg:col-span-2"
      />
      <SummaryCard title="Runtime Adapter" className="lg:col-span-3">
        <Badge variant="secondary">{run.runtimeAdapterId || 'Unknown'}</Badge>
      </SummaryCard>
      <SummaryCard title="Runtime Revision" className="lg:col-span-3">
        <div
          className="truncate font-mono text-xs text-neutral-700 dark:text-neutral-300"
          title={run.runtimeRevisionId || undefined}
        >
          {run.runtimeRevisionId || '—'}
        </div>
      </SummaryCard>
      <SummaryCard title="Container Status" className="lg:col-span-3">
        <Badge
          variant="outline"
          className={cn('capitalize', containerStatusTone(run.container?.status))}
        >
          {containerStatus}
        </Badge>
      </SummaryCard>
      <SummaryCard title="Worker" className="lg:col-span-3">
        <div
          className="truncate font-mono text-xs text-neutral-700 dark:text-neutral-300"
          title={run.workerId || undefined}
        >
          {run.workerId || '—'}
        </div>
      </SummaryCard>
    </div>
  );
}

export function RuntimeSession({
  run,
  runDetail,
}: {
  run: RunSessionSummary;
  runDetail: RunDetail;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Runtime Session</CardTitle>
        <CardDescription>
          Container, worker, replacement, and node context for this execution.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 text-sm text-neutral-600 dark:text-neutral-300">
          <p>
            <span className="font-medium text-neutral-900 dark:text-neutral-100">Container</span>:{' '}
            {run.container?.containerName || run.container?.containerId || 'Not attached'}
          </p>
          <p>
            <span className="font-medium text-neutral-900 dark:text-neutral-100">Image</span>:{' '}
            {run.container?.image || '—'}
          </p>
          <p>
            <span className="font-medium text-neutral-900 dark:text-neutral-100">Worker</span>:{' '}
            {run.workerId || '—'}
          </p>
          <p>
            <span className="font-medium text-neutral-900 dark:text-neutral-100">Current Node</span>
            : {runDetail.state.current_node_id || '—'}
          </p>
        </div>
        <div className="space-y-2 text-sm text-neutral-600 dark:text-neutral-300">
          <p>
            <span className="font-medium text-neutral-900 dark:text-neutral-100">
              Restart Reason
            </span>
            : {runDetail.replacement?.restartReason || run.restartReason || '—'}
          </p>
          <p>
            <span className="font-medium text-neutral-900 dark:text-neutral-100">
              Replaces Execution
            </span>
            : {runDetail.replacement?.replacesExecution?.id || '—'}
          </p>
          <p>
            <span className="font-medium text-neutral-900 dark:text-neutral-100">
              Replacement Count
            </span>
            : {runDetail.replacement?.replacedByExecutions?.length ?? 0}
          </p>
          <p>
            <span className="font-medium text-neutral-900 dark:text-neutral-100">
              Diagnostics Keys
            </span>
            : {Object.keys(runDetail.runtime?.diagnostics || {}).length}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function RunConversation({
  view,
  conversationContextQuery,
}: {
  view: RunDetailView;
  conversationContextQuery: RunDetailData['conversationContextQuery'];
}) {
  const {
    linkedConversation,
    linkedApprovals,
    linkedMessages,
    hitlDelegationEnabled,
    nativeApprovals,
  } = view;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Conversation Context</CardTitle>
        <CardDescription>
          Linked assistant conversation and execution-scoped approval activity.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm text-neutral-600 dark:text-neutral-300">
        {conversationContextQuery.isLoading ? (
          <p>Loading conversation linkage...</p>
        ) : conversationContextQuery.isError ? (
          <ErrorAlert
            title="Failed to load conversation context"
            message={conversationContextQuery.error.message}
            onRetry={() => conversationContextQuery.refetch()}
          />
        ) : linkedConversation ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{linkedConversation.channel_type}</Badge>
              <Badge variant="outline">{linkedApprovals.length} approvals</Badge>
              <Badge variant="outline">{nativeApprovals.length} native approvals</Badge>
              <Badge variant="outline">{linkedMessages.length} linked messages</Badge>
              <Badge variant={hitlDelegationEnabled ? 'default' : 'outline'}>
                HITL delegation: {hitlDelegationEnabled ? 'Main agent' : 'Human'}
              </Badge>
            </div>
            <p>
              Conversation:{' '}
              <Link
                href="/assistant"
                className="font-medium text-neutral-900 underline-offset-4 hover:underline dark:text-neutral-100"
              >
                {linkedConversation.title || linkedConversation.id}
              </Link>
            </p>
          </>
        ) : (
          <p>No linked conversation was found for this execution.</p>
        )}
      </CardContent>
    </Card>
  );
}
