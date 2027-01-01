'use client';

import { useRef, useState } from 'react';
import { LoadingCard, ErrorAlert, EmptyCard } from '@/components/agent-app/StatePanels';
import WorkflowDetailHeader from '@/components/workflow/WorkflowDetailHeader';
import MainAgentOperations from '@/components/workflow/MainAgentOperations';
import { isProtectedWorkflow } from '@/lib/workflows/protection';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import { shortPersonaVersionId } from '@/lib/workflows/personaVersioning';
import WorkflowOperationError from '@/components/workflow/WorkflowOperationError';
import WorkflowDetailStatus from '@/components/workflow/WorkflowDetailStatus';
import WorkflowInvestigation from './graph/WorkflowInvestigation';
import { useWorkflowResources } from './editor/useWorkflowResources';
import { useWorkflowDraftState } from './editor/useWorkflowDraftState';
import { useWorkflowSave } from './editor/useWorkflowSave';
import { useWorkflowOperations } from './editor/useWorkflowOperations';
import { useWorkflowPreview } from './editor/useWorkflowPreview';
import { useWorkflowRunControls } from './editor/useWorkflowRunControls';
import { useWorkflowSelection } from './editor/useWorkflowSelection';
import { buildEditorGraph } from './editor/editorGraph';
import { createWorkflowCommands } from './editor/workflowCommands';
import { createInspectorContent } from './editor/InspectorContent';
import { createAgentCommands } from './editor/agentCommands';
import { PersonaQuickCreate } from './editor/AgentEditor';
import { WorkflowMetadata } from './editor/WorkflowMetadata';
import { GraphDrawer } from './editor/GraphDrawer';
import { WorkflowCapabilityProvider } from './graph/WorkflowCapabilities';
import { Badge } from '../library/shadcn/badge';
import { personaNoticeKey } from './editor/agentProfiles';
import { Button } from '../library/shadcn/button';

export default function WorkflowDetailWorkspace(props: { workflowId: string }) {
  const [settingsWorkflow, setSettingsWorkflow] = useState<string>();
  const graphRef = useRef<HTMLElement>(null);
  const settingsRef = useRef<HTMLButtonElement>(null);
  const resources = useWorkflowResources(props);
  const draft = useWorkflowDraftState(resources);
  const save = useWorkflowSave(draft, resources);
  const operations = useWorkflowOperations(resources, draft);
  const preview = useWorkflowPreview(draft, resources, save);
  const runControls = useWorkflowRunControls(resources, preview, draft);
  const selection = useWorkflowSelection(draft, resources, preview);

  const { workflow } = draft;

  if (resources.workflowQuery.isLoading) {
    return <LoadingCard title="Workflow" description="Native / Container workflow details" />;
  }

  if (resources.workflowQuery.isError) {
    return (
      <ErrorAlert
        title="Failed to load workflow"
        message={resources.workflowQuery.error.message}
        onRetry={() => resources.workflowQuery.refetch()}
      />
    );
  }

  if (resources.runtimeAdaptersQuery.isError) {
    return (
      <ErrorAlert
        title="Failed to load runtime adapters"
        message={resources.runtimeAdaptersQuery.error.message}
        onRetry={() => resources.runtimeAdaptersQuery.refetch()}
      />
    );
  }

  if (!workflow) {
    return (
      <EmptyCard
        title="Workflow not found"
        description="The backend returned no workflow detail for this ID."
      />
    );
  }
  const graph = buildEditorGraph(draft, workflow, preview, resources, selection);
  const commands = createWorkflowCommands({
    graph,
    resources,
    draft,
    save,
    preview,
    runControls,
    operations,
    workflow,
  });
  const inspector = createInspectorContent(graph, draft, resources, selection);
  const agentCommands = createAgentCommands(draft, save, preview, resources, graph);
  const {
    displayedWorkflowMonitoring,
    executeMutation,
    outdatedPersonaVersionNotices,
    saveErrorMessage,
    assignableToolDefinitions,
    behaviorProfiles,
    workflowGraphRuntimeEvents,
    workflowAgentObservabilityMetrics,
    personaVersionNotices,
    memoryLinkCountsByTarget,
  } = preview;
  const {
    isEditing,
    hasUnsavedChanges,
    startEditing,
    updateWorkflowUrl,
    stopEditing,
    visibleTaskDefinitions,
    visibleAgentDefinitions,
    effectiveEntrypointTaskId,
    draftValidationIssues,
    applyWorkflowDefinition,
  } = draft;
  const {
    graphRuntimeControlRun,
    graphRuntimeControlApprovalToolId,
    graphRuntimeControlApprovalLabel,
    graphRuntimeControlCheckpointTaskId,
    graphResumeRunMutation,
    graphRetryTaskMutation,
    graphCheckpointResumeMutation,
    graphNativeApprovalDecisionMutation,
    createGraphSteeringApprovalMutation,
  } = runControls;
  const {
    handleGraphSteeringRequest,
    handleGraphResumeRun,
    handleGraphRetryTask,
    handleGraphResumeFromCheckpoint,
    handleGraphNativeApprovalDecision,
    handleRefresh,
    handleExecute,
    refreshFromBackend,
    handleSave,
    handleGraphValidationIssues,
  } = commands;
  const { resolvedWorkflowPreview, handleExportWorkflow } = graph;
  const {
    suppressEditModeStartRef,
    refreshConfirmOpen,
    setRefreshConfirmOpen,
    backendValidationSummary,
  } = resources;
  const { updateMutation } = save;

  const canRequestGraphSteering = Boolean(
    displayedWorkflowMonitoring?.enabled &&
    displayedWorkflowMonitoring.controls?.supervise_subagents !== false
  );
  const graphRuntimeControls =
    canRequestGraphSteering || (!isEditing && graphRuntimeControlRun)
      ? {
          runId: !isEditing && graphRuntimeControlRun ? graphRuntimeControlRun.id : undefined,
          status: !isEditing && graphRuntimeControlRun ? graphRuntimeControlRun.status : undefined,
          approvalToolId:
            !isEditing && graphRuntimeControlRun ? graphRuntimeControlApprovalToolId : undefined,
          approvalLabel:
            !isEditing && graphRuntimeControlRun ? graphRuntimeControlApprovalLabel : undefined,
          checkpointResumeTaskId:
            !isEditing && graphRuntimeControlRun ? graphRuntimeControlCheckpointTaskId : undefined,
          canRequestSteering: canRequestGraphSteering,
          isPending:
            graphResumeRunMutation.isPending ||
            graphRetryTaskMutation.isPending ||
            graphCheckpointResumeMutation.isPending ||
            graphNativeApprovalDecisionMutation.isPending ||
            createGraphSteeringApprovalMutation.isPending,
          onRequestSteering: canRequestGraphSteering ? handleGraphSteeringRequest : undefined,
          onResumeRun: !isEditing && graphRuntimeControlRun ? handleGraphResumeRun : undefined,
          onRetryTask: !isEditing && graphRuntimeControlRun ? handleGraphRetryTask : undefined,
          onResumeFromCheckpoint:
            !isEditing && graphRuntimeControlRun && graphRuntimeControlCheckpointTaskId
              ? handleGraphResumeFromCheckpoint
              : undefined,
          onApproveTool:
            !isEditing && graphRuntimeControlRun
              ? (runId: string, toolId: string) =>
                  handleGraphNativeApprovalDecision(runId, toolId, 'approve')
              : undefined,
          onRejectTool:
            !isEditing && graphRuntimeControlRun
              ? (runId: string, toolId: string) =>
                  handleGraphNativeApprovalDecision(runId, toolId, 'reject')
              : undefined,
        }
      : undefined;

  const settingsOpen = settingsWorkflow === workflow.id;
  const setSettingsOpen = (open: boolean) => {
    setSettingsWorkflow(open ? workflow.id : undefined);
    // Wait for the disclosure to lay out before jumping over the canvas.
    if (open)
      window.requestAnimationFrame?.(() => {
        settingsRef.current?.focus({ preventScroll: true });
        settingsRef.current?.scrollIntoView?.({ block: 'start' });
      });
  };
  const workspace = (
    <div className="flex min-w-0 flex-col gap-2.5">
      <WorkflowDetailHeader
        protectedWorkflow={isProtectedWorkflow(workflow)}
        workflowId={workflow.id}
        workflowName={resolvedWorkflowPreview.name}
        savedRevision={workflow.versioning?.revision}
        savedVersion={workflow.versioning?.version}
        workflowDescription={resolvedWorkflowPreview.description ?? undefined}
        isEditing={isEditing}
        hasUnsavedChanges={hasUnsavedChanges}
        isExecuting={executeMutation.isPending}
        onSave={() => void handleSave()}
        autoSaveStatus={preview.autoSaveStatus}
        onOpenSettings={() => setSettingsOpen(true)}
        onReturnToCanvas={() => {
          graphRef.current?.focus({ preventScroll: true });
          graphRef.current?.scrollIntoView?.({ block: 'start' });
        }}
        onRefresh={handleRefresh}
        onStartEditing={() => {
          suppressEditModeStartRef.current = false;
          startEditing();
          updateWorkflowUrl({ nextMode: 'edit' });
        }}
        onCancelEditing={() => {
          suppressEditModeStartRef.current = true;
          stopEditing();
          updateWorkflowUrl({ nextMode: null, nextTaskId: null });
        }}
        onExecute={handleExecute}
        onExportWorkflow={handleExportWorkflow}
      />

      {displayedWorkflowMonitoring?.is_main_agent_default_workflow && (
        <MainAgentOperations monitoring={displayedWorkflowMonitoring} isEditing={isEditing} />
      )}

      <ConfirmActionDialog
        trigger={null}
        open={refreshConfirmOpen}
        onOpenChange={setRefreshConfirmOpen}
        title="Discard unsaved workflow changes?"
        description="Refreshing from the backend replaces the current editor draft. Saved workflow data and run history are not affected."
        confirmLabel="Discard and refresh"
        cancelLabel="Keep editing"
        destructive
        onConfirm={refreshFromBackend}
      />

      {outdatedPersonaVersionNotices.length > 0 ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="font-medium">This workflow uses older persona versions</p>
              <p className="mt-1">
                {outdatedPersonaVersionNotices.length} persona-backed agent
                {outdatedPersonaVersionNotices.length === 1 ? ' is' : 's are'} pinned to a previous
                persona package. Review the workflow agents to apply the latest persona package or
                keep the current workflow snapshot.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {outdatedPersonaVersionNotices.map((notice) => (
                  <Badge
                    key={personaNoticeKey(notice)}
                    variant="outline"
                    className="border-amber-300 bg-white/70 text-amber-900"
                  >
                    @{notice.personaSlug} {shortPersonaVersionId(notice.workflowPersonaVersionId)}{' '}
                    -&gt; {shortPersonaVersionId(notice.currentPersonaVersionId)}
                  </Badge>
                ))}
              </div>
            </div>
            {!isEditing ? (
              <Button
                type="button"
                variant="outline"
                className="shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                onClick={() => {
                  suppressEditModeStartRef.current = false;
                  startEditing();
                  updateWorkflowUrl({ nextMode: 'edit' });
                }}
              >
                Review in editor
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {executeMutation.isError ? (
        <WorkflowOperationError
          fallbackTitle="Failed to start workflow"
          message={executeMutation.error.message}
          onRetry={() => {
            void handleExecute();
          }}
        />
      ) : null}

      {saveErrorMessage ? (
        <WorkflowOperationError
          fallbackTitle="Failed to save workflow"
          message={saveErrorMessage}
          onRetry={() => {
            void handleSave();
          }}
        />
      ) : null}

      {backendValidationSummary.errors.length > 0 ? (
        <div className="rounded-md border border-red-200 bg-red-50/80 p-4 text-sm text-red-900">
          <p className="font-medium">Backend workflow validation failed</p>
          <div className="mt-2 space-y-1">
            {backendValidationSummary.errors.slice(0, 5).map((message) => (
              <p key={message}>{message}</p>
            ))}
            {backendValidationSummary.errors.length > 5 ? (
              <p>{backendValidationSummary.errors.length - 5} more validation errors.</p>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
        <div className="min-w-0 flex-1">
          <WorkflowDetailStatus
            workflow={resolvedWorkflowPreview}
            visibleTaskDefinitions={visibleTaskDefinitions}
            visibleAgentCount={visibleAgentDefinitions.length}
            effectiveEntrypointTaskId={effectiveEntrypointTaskId}
            isEditing={isEditing}
            draftValidationIssues={draftValidationIssues}
          />
        </div>

        <PersonaQuickCreate
          draft={draft}
          preview={preview}
          resources={resources}
          agentCommands={agentCommands}
        />
      </div>

      <section
        id="workflow-graph"
        ref={graphRef}
        tabIndex={-1}
        aria-label="Workflow graph"
        className="min-w-0 scroll-mt-36 rounded-2xl border border-(--agency-shell-border) bg-(--agency-surface-raised) p-2 shadow-(--agency-elevation-1) lg:scroll-mt-20"
      >
        <WorkflowInvestigation
          runs={resources.runsQuery.data ?? []}
          parameters={resources.searchParams}
          className={
            isEditing
              ? 'h-[clamp(28rem,calc(100dvh-19rem),72rem)]! min-h-0! rounded-xl!'
              : 'h-[clamp(28rem,calc(100dvh-22.5rem),72rem)]! min-h-0! rounded-xl!'
          }
          workflow={resolvedWorkflowPreview}
          readOnly={!isEditing}
          includeTools
          toolDefinitions={assignableToolDefinitions}
          modelProfiles={behaviorProfiles}
          includeMemories
          runtimeEvents={isEditing ? undefined : workflowGraphRuntimeEvents}
          runtimeControls={graphRuntimeControls}
          agentObservabilityMetrics={workflowAgentObservabilityMetrics}
          personaVersionNotices={personaVersionNotices}
          workflowValidationIssues={isEditing ? draftValidationIssues : []}
          memoryLinkCountsByTarget={memoryLinkCountsByTarget}
          onWorkflowChange={(nextWorkflow) => {
            if (isEditing) {
              applyWorkflowDefinition(nextWorkflow);
            }
          }}
          onSelectTask={(id) => selection.selectGraphItem({ kind: 'task', id })}
          onSelectApproval={(id) => selection.selectGraphItem({ kind: 'approval', id })}
          onSelectAgent={(id) => selection.selectGraphItem({ kind: 'agent', id })}
          onSelectTool={(id, toolIds, nodeId) =>
            selection.selectGraphItem({ kind: 'tool', id, toolIds, nodeId })
          }
          onSelectMemory={(id) => selection.selectGraphItem({ kind: 'memory', id })}
          onSelectArtifact={(id) => selection.selectGraphItem({ kind: 'artifact', id })}
          onSelectEdge={(edge) => selection.selectGraphItem({ kind: 'edge', edge })}
          onValidationIssues={handleGraphValidationIssues}
          onStartEditing={() => {
            suppressEditModeStartRef.current = false;
            startEditing();
            updateWorkflowUrl({ nextMode: 'edit' });
          }}
          onSaveWorkflow={() => {
            void handleSave();
          }}
          onRunWorkflow={handleExecute}
          saveWorkflowDisabled={!isEditing || updateMutation.isPending}
          runWorkflowDisabled={isEditing || executeMutation.isPending}
        />
      </section>

      <WorkflowMetadata
        key={workflow.id}
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        triggerRef={settingsRef}
        draft={draft}
        preview={preview}
        resources={resources}
        graph={graph}
        workflow={workflow}
        operations={operations}
        save={save}
        commands={commands}
      />

      <GraphDrawer
        selection={selection}
        draft={draft}
        resources={resources}
        graph={graph}
        workflow={workflow}
        operations={operations}
        preview={preview}
        save={save}
        agentCommands={agentCommands}
        inspector={inspector}
      />
    </div>
  );

  if (displayedWorkflowMonitoring?.is_main_agent_default_workflow) return workspace;

  return (
    <WorkflowCapabilityProvider
      catalog={resources.toolsQuery.data}
      workflow={resolvedWorkflowPreview}
    >
      {workspace}
    </WorkflowCapabilityProvider>
  );
}
