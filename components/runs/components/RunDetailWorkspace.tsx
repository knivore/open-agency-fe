'use client';

import { toast } from 'sonner';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Clock3, RefreshCw, Pause, Play, Square } from 'lucide-react';
import Link from 'next/link';
import { useRunsModule } from '@/components/runs/context';
import { useAgencyUserPreferences } from '@/lib/userPreferences';
import { useRunDetailData } from '@/components/runs/hooks/useRunDetailData';
import { useWorkflowRunLauncher } from '@/lib/workflows/useWorkflowRunLauncher';
import { LoadingCard, ErrorAlert, EmptyCard } from '@/components/agent-app/StatePanels';
import {
  isPausableRunStatus,
  isTerminalRunStatus,
  readRunLifecycle,
} from '@/lib/runs/runLifecycle';
import PageHeader from '@/components/app-shell/PageHeader';
import RunStatusBadge from '@/components/runs/components/RunStatusBadge';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import { workspaceHref } from '@/components/workspace/workspaceHref';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import RunFailureRecoveryPanel from '@/components/runs/components/RunFailureRecoveryPanel';
import WorkflowRuntimeAdapterPanel from '@/components/workflow/WorkflowRuntimeAdapterPanel';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { formatRunError } from '@/lib/workflows/runFormatting';
import {
  type EventViewMode,
  type RunEvidenceTab,
  RunEvidenceNavigator,
  RunEvidence,
} from './detail/RunEvidence';
import { useRunDetailView } from './detail/runView';
import { useRunAssistantContext } from './detail/useRunAssistantContext';
import { formatDate } from './detail/runValues';
import { PersistentRunLifecyclePanel, ActiveApprovalCheckpointPanel } from './detail/RunLifecycle';
import { RunSummary, RuntimeSession, RunConversation } from './detail/RunSummary';
import { runLogEvidenceCount } from './detail/RunLogs';
import { RunGovernance } from './detail/RunGovernance';
import { RunOutputs } from './detail/RunOutputs';

export { ArtifactCard } from './detail/RunOutputs';

async function notifyRunAction(
  request: Promise<unknown>,
  loading: string,
  success: string,
  failure: string
) {
  await toast.promise(request, {
    loading,
    success,
    error: (error) => (error instanceof Error ? error.message : failure),
    position: 'top-right',
  });
}

export default function RunDetailWorkspace({ runId }: { runId: string }) {
  const { api } = useRunsModule();
  const { preferences } = useAgencyUserPreferences();
  const searchParams = useSearchParams();
  const [selectedRerunAdapterId, setSelectedRerunAdapterId] = useState('');
  const [eventViewMode, setEventViewMode] = useState<EventViewMode>('story');
  const destination = JSON.stringify([
    runId,
    searchParams.get('evidence'),
    searchParams.get('event'),
  ]);
  const requested = searchParams.get('evidence');
  const initial: RunEvidenceTab =
    requested === 'timeline' || requested === 'approvals' ? requested : 'events';
  const [tab, setTab] = useState<{ destination: string; value: RunEvidenceTab }>({
    destination,
    value: initial,
  });
  if (tab.destination !== destination) setTab({ destination, value: initial });
  const evidenceTab = tab.destination === destination ? tab.value : initial;
  const setEvidenceTab = (value: RunEvidenceTab) => setTab({ destination, value });
  const data = useRunDetailData(runId);
  const {
    runQuery,
    timelineQuery,
    waitsQuery,
    artifactsQuery,
    refreshAll,
    pauseMutation,
    resumeMutation,
    cancelMutation,
    approvalDecisionMutation,
    nativeApprovalDecisionMutation,
    resolveWaitMutation,
  } = data;
  const view = useRunDetailView(runId, searchParams, data);
  const {
    run,
    workflow,
    rerunWorkflowId,
    workflowBackHref,
    workflowLabel,
    executionEvents,
    pendingApprovalCount,
    nativeApprovals,
    shortRunId,
  } = view;
  const runDetail = runQuery.data;
  const {
    runtimeAdaptersQuery,
    runnableRuntimeAdapters,
    preferredRuntimeAdapterId,
    launchMutation: rerunMutation,
    launchWorkflow,
  } = useWorkflowRunLauncher({
    workflowId: rerunWorkflowId,
    workflow,
    listRuntimeAdapters: api.runtimeAdapters.listRuntimeAdapters,
    getWorkflow: api.workflows.getWorkflow,
    executeWorkflow: api.runs.executeWorkflow,
    redirectTo: (nextRunId) => `/runs/${nextRunId}?workflowId=${rerunWorkflowId}&tab=runs`,
  });
  const selectedRerunAdapterStillAvailable = runnableRuntimeAdapters.some(
    (adapter) => adapter.id === selectedRerunAdapterId
  );
  const effectiveSelectedRerunAdapterId = selectedRerunAdapterStillAvailable
    ? selectedRerunAdapterId
    : preferredRuntimeAdapterId;
  // The adapter list can arrive first. Only the saved workflow can establish
  // which adapters are allowed, even if this run used one in the past.
  const canRerun = Boolean(
    rerunWorkflowId &&
    workflow?.id === rerunWorkflowId &&
    runtimeAdaptersQuery.isSuccess &&
    effectiveSelectedRerunAdapterId
  );

  useRunAssistantContext(view, eventViewMode, artifactsQuery.data?.items?.length);
  if (runQuery.isLoading) {
    return (
      <LoadingCard title="Run" description="Loading canonical execution detail from the backend." />
    );
  }

  if (runQuery.isError) {
    return (
      <ErrorAlert
        title="Failed to load run"
        message={runQuery.error.message}
        onRetry={() => runQuery.refetch()}
      />
    );
  }

  if (!runDetail) {
    return (
      <EmptyCard
        title="Run not found"
        description="The backend returned no execution detail for this run."
      />
    );
  }

  const canPause = isPausableRunStatus(run.status);
  const canResume = run.status === 'paused';
  const canCancel = !isTerminalRunStatus(run.status);
  const runLifecycle = readRunLifecycle(run.metadata);
  const activeWait =
    waitsQuery.data?.items.find(
      (wait) =>
        wait.status === 'pending' &&
        (!runLifecycle.activeWait?.waitId || wait.id === runLifecycle.activeWait.waitId)
    ) ?? null;
  const activeNativeApproval =
    run.status === 'waiting_for_approval'
      ? (nativeApprovals.find((approval) => approval.status === 'pending') ?? null)
      : null;

  const handlePause = () =>
    notifyRunAction(
      pauseMutation.mutateAsync(),
      'Pausing run...',
      'Run paused.',
      'Failed to pause run.'
    );
  const handleResume = () =>
    notifyRunAction(
      resumeMutation.mutateAsync(),
      'Resuming run...',
      'Run resumed.',
      'Failed to resume run.'
    );
  const handleCancel = () =>
    notifyRunAction(
      cancelMutation.mutateAsync(),
      'Cancelling run...',
      'Run cancellation requested.',
      'Failed to cancel run.'
    );
  const handleApprovalDecision = (approvalRequestId: string, action: 'approve' | 'reject') =>
    notifyRunAction(
      approvalDecisionMutation.mutateAsync({ approvalRequestId, action }),
      (action === 'approve' ? 'Approving' : 'Rejecting') + ' request...',
      'Approval ' + (action === 'approve' ? 'granted' : 'rejected') + '.',
      'Failed to ' + action + ' approval.'
    );
  const handleNativeApprovalDecision = (toolId: string, action: 'approve' | 'reject') =>
    notifyRunAction(
      nativeApprovalDecisionMutation.mutateAsync({ toolId, action }),
      (action === 'approve' ? 'Approving' : 'Rejecting') + ' native approval...',
      'Native approval ' + (action === 'approve' ? 'granted' : 'rejected') + '.',
      'Failed to ' + action + ' native approval.'
    );
  const handleResolveWait = async (resolutionPayload: Record<string, unknown>) => {
    if (!activeWait) {
      return;
    }
    await notifyRunAction(
      resolveWaitMutation.mutateAsync({
        waitId: activeWait.id,
        resolutionPayload,
        resolutionKey: `operator:${Date.now()}`,
      }),
      'Resolving durable wait...',
      'Wait resolved and run resumed.',
      'Failed to resolve durable wait.'
    );
  };

  const handleRerun = async () => {
    if (!canRerun) return;
    const rerunPromise = launchWorkflow(effectiveSelectedRerunAdapterId);
    await notifyRunAction(
      rerunPromise,
      'Starting workflow again...',
      'Workflow run started.',
      'Failed to start workflow.'
    );
    await rerunPromise;
  };

  const openEvidenceTab = (tab: RunEvidenceTab) => {
    setEvidenceTab(tab);
    // The evidence panels live below the operational summary; wait for Radix to reveal the
    // selected panel before scrolling so recovery links never target hidden tab content.
    window.requestAnimationFrame(() => {
      const evidence = document.getElementById('run-evidence');
      const activeTab = evidence?.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
      (activeTab ?? evidence)?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'start',
        inline: 'center',
      });
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        tone="run"
        title={workflowLabel}
        description="Execution details, outputs, and runtime evidence."
        meta={
          <>
            <RunStatusBadge status={run.status} />
            {run.runtimeAdapterId ? (
              <Badge variant="secondary">{run.runtimeAdapterId}</Badge>
            ) : null}
            <Badge variant="outline">
              <Clock3 className="mr-1 h-3 w-3" />
              Started {formatDate(run.startedAt)}
            </Badge>
            <Badge variant="outline" className="font-mono font-normal" title={run.id}>
              Run {shortRunId}
            </Badge>
          </>
        }
        actions={
          <>
            {pendingApprovalCount > 0 ? (
              <Button type="button" onClick={() => openEvidenceTab('approvals')}>
                Review approvals ({pendingApprovalCount})
              </Button>
            ) : null}
            {preferences.interfaceMode === 'advanced' && (
              <Button asChild variant="outline">
                <Link href={workspaceHref({ focus: 'run:' + run.id })}>
                  {canCancel ? 'Locate in workspace' : 'View replay in workspace'}
                </Link>
              </Button>
            )}
            {workflowBackHref ? (
              <Button asChild type="button" variant="outline">
                <Link href={workflowBackHref}>Back to Workflow Runs</Link>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => refreshAll()}
              disabled={runQuery.isFetching || timelineQuery.isFetching}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${runQuery.isFetching || timelineQuery.isFetching ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
            {canPause ? (
              <Button
                type="button"
                variant="outline"
                onClick={handlePause}
                disabled={pauseMutation.isPending}
              >
                <Pause className="mr-2 h-4 w-4" />
                {pauseMutation.isPending ? 'Pausing...' : 'Pause'}
              </Button>
            ) : null}
            {canResume ? (
              <Button
                type="button"
                variant="outline"
                onClick={handleResume}
                disabled={resumeMutation.isPending}
              >
                <Play className="mr-2 h-4 w-4" />
                {resumeMutation.isPending ? 'Resuming...' : 'Resume'}
              </Button>
            ) : null}
            {canCancel ? (
              <ConfirmActionDialog
                title="Cancel this run?"
                description={
                  runLifecycle.persistentCycle
                    ? 'Cancellation stops this monitor and all future cycles. Completed cycle outputs and existing evidence remain available, but this run cannot be resumed.'
                    : 'Cancellation stops future execution work for this run. Completed work and existing evidence remain available, but this action cannot resume the same active execution.'
                }
                confirmLabel="Cancel run"
                pendingLabel="Cancelling..."
                pending={cancelMutation.isPending}
                destructive
                onConfirm={handleCancel}
                trigger={
                  <Button type="button" variant="destructive" disabled={cancelMutation.isPending}>
                    <Square data-icon="inline-start" />
                    {cancelMutation.isPending ? 'Cancelling...' : 'Cancel'}
                  </Button>
                }
              />
            ) : null}
          </>
        }
      />

      {run.status === 'failed' ? (
        <RunFailureRecoveryPanel
          events={executionEvents}
          onInspectTimeline={() => openEvidenceTab('timeline')}
          runError={run.error}
          workflowId={run.workflowId}
        />
      ) : null}

      <PersistentRunLifecyclePanel
        run={run}
        wait={activeWait}
        resolving={resolveWaitMutation.isPending}
        onResolveWait={(payload) => void handleResolveWait(payload)}
      />

      <ActiveApprovalCheckpointPanel
        approval={activeNativeApproval}
        waitId={runLifecycle.activeWait?.waitId}
        workerReleased={!run.workerId}
        pending={nativeApprovalDecisionMutation.isPending}
        onDecision={(toolId, action) => void handleNativeApprovalDecision(toolId, action)}
        onReview={() => openEvidenceTab('approvals')}
      />

      <RunSummary run={run} />
      <RunEvidenceNavigator
        pendingApprovals={pendingApprovalCount}
        artifacts={artifactsQuery.data?.items.length ?? 0}
        events={executionEvents.length}
        logs={runLogEvidenceCount(data.logsQuery.data)}
        onSelect={openEvidenceTab}
      />

      <section id="run-rerun-configuration" aria-label="Rerun configuration">
        <WorkflowRuntimeAdapterPanel
          title="Rerun Configuration"
          description="Native stays the default rerun path when this workflow allows it. Switch adapters here only when you want this rerun to target a different runtime."
          selectLabel="Runtime adapter for the next run"
          selectId="run-detail-rerun-adapter"
          adapters={runnableRuntimeAdapters}
          selectedAdapterId={effectiveSelectedRerunAdapterId}
          preferredAdapterId={preferredRuntimeAdapterId}
          currentAdapterId={run.runtimeAdapterId}
          isPending={rerunMutation.isPending}
          isDisabled={!canRerun}
          onAdapterChange={setSelectedRerunAdapterId}
          action={
            <ConfirmActionDialog
              title="Start another workflow run?"
              description={`This starts a new execution with ${effectiveSelectedRerunAdapterId || 'the selected adapter'}. Review the failure guidance first because rerunning can repeat external tool side effects and provider costs.`}
              confirmLabel="Start rerun"
              pendingLabel="Starting..."
              pending={rerunMutation.isPending}
              onConfirm={handleRerun}
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canRerun || rerunMutation.isPending}
                >
                  <Play data-icon="inline-start" />
                  {rerunMutation.isPending
                    ? 'Starting...'
                    : `Run Again${effectiveSelectedRerunAdapterId ? ` With ${effectiveSelectedRerunAdapterId}` : ''}`}
                </Button>
              }
            />
          }
        />
      </section>

      <RunGovernance data={data} />
      <RuntimeSession run={run} runDetail={runDetail} />
      {run.error || run.status === 'failed' ? (
        <Card id="run-error">
          <CardHeader>
            <CardTitle>Runtime Error</CardTitle>
            <CardDescription>Normalized from backend execution detail.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-neutral-600 dark:text-neutral-300">
            {formatRunError(run.error)}
          </CardContent>
        </Card>
      ) : null}

      <RunOutputs
        outputPayload={run.outputPayload}
        stateNodeOutputs={runDetail.state.node_outputs}
        artifacts={artifactsQuery.data?.items ?? []}
        isLoadingArtifacts={artifactsQuery.isLoading}
      />

      <RunConversation view={view} conversationContextQuery={data.conversationContextQuery} />
      <RunEvidence
        data={data}
        view={view}
        runId={runId}
        runDetail={runDetail}
        evidenceTab={evidenceTab}
        setEvidenceTab={setEvidenceTab}
        eventViewMode={eventViewMode}
        setEventViewMode={setEventViewMode}
        handleApprovalDecision={handleApprovalDecision}
        handleNativeApprovalDecision={handleNativeApprovalDecision}
      />
    </div>
  );
}
