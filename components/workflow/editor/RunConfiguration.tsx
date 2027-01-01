import { toast } from 'sonner';
import { SettingsPanel } from './SettingsPanel';
import WorkflowSchedulesPanel from '@/components/workflow/WorkflowSchedulesPanel';
import WorkflowRuntimeGovernanceControls from '@/components/workflow/WorkflowRuntimeGovernanceControls';
import WorkflowMonitoringControls from '@/components/workflow/WorkflowMonitoringControls';
import WorkflowObservabilitySummary from '@/components/workflow/WorkflowObservabilitySummary';
import WorkflowMonitoringProposals from '@/components/workflow/WorkflowMonitoringProposals';
import WorkflowGovernancePanel from '@/components/workflow/WorkflowGovernancePanel';
import WorkflowSharedMemoryControls from '@/components/workflow/WorkflowSharedMemoryControls';
import DocumentIngestionControl from '@/components/memory-app/DocumentIngestionControl';
import UploadedDocumentsList from '@/components/memory-app/UploadedDocumentsList';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowOperationsModel } from './useWorkflowOperations';
import type { EditorGraphModel } from './editorGraph';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowCommandsModel } from './workflowCommands';

export function RunConfiguration({
  draft,
  resources,
  operations,
  graph,
  preview,
  commands,
}: {
  draft: WorkflowDraftStateModel;
  resources: WorkflowResourcesModel;
  operations: WorkflowOperationsModel;
  graph: EditorGraphModel;
  preview: WorkflowPreviewModel;
  commands: WorkflowCommandsModel;
}) {
  const { isEditing, monitoringExemptionReason, setMonitoringExemptionReason } = draft;
  const {
    schedulesQuery,
    workflowId,
    workflowModelUsageQuery,
    workflowObservabilityMetricsQuery,
    monitoringEventsQuery,
    sharedMemoryQuery,
    workflowMemoriesQuery,
  } = resources;
  const {
    createScheduleMutation,
    toggleScheduleMutation,
    triggerScheduleMutation,
    updateScheduleMutation,
    deleteScheduleMutation,
    updateRuntimeGovernanceMutation,
    updateMonitoringMutation,
    monitorApprovalMutation,
    dispatchMonitorProposalMutation,
    updateSharedMemoryMutation,
  } = operations;
  const {
    resolvedWorkflowPreview,
    workflowAgentOptions,
    workflowTaskOptions,
    workflowDocumentOptions,
  } = graph;
  const {
    displayedRuntimeGovernance,
    displayedWorkflowMonitoring,
    workflowAgentObservabilityMetrics,
    workflowObservabilityLoading,
  } = preview;
  const {
    handleRuntimeGovernanceChange,
    handleMonitoringEnabledChange,
    handleExemptionReasonSave,
    handleAllowSelfMonitoringChange,
    handleMonitorControlChange,
    handleSendMonitorProposalToMainAgent,
    handleMonitorApprovalDecision,
    handleSharedMemoryEnabledChange,
  } = commands;

  return (
    <>
      <SettingsPanel value="Schedules">
        <WorkflowSchedulesPanel
          editable={isEditing}
          frame="inline"
          description={
            schedulesQuery.data?.length
              ? `${schedulesQuery.data.length} schedule${schedulesQuery.data.length === 1 ? '' : 's'} configured`
              : 'No schedule configured'
          }
          schedules={schedulesQuery.data ?? []}
          isLoading={schedulesQuery.isLoading}
          errorMessage={schedulesQuery.isError ? schedulesQuery.error.message : undefined}
          isMutating={
            createScheduleMutation.isPending ||
            toggleScheduleMutation.isPending ||
            triggerScheduleMutation.isPending ||
            updateScheduleMutation.isPending
          }
          onRefresh={() => {
            void schedulesQuery.refetch();
          }}
          onCreateSchedule={async (payload) => {
            const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
            const promise = createScheduleMutation.mutateAsync({
              name: `${resolvedWorkflowPreview.name || 'Workflow'} schedule`,
              workflow_id: workflowId,
              enabled: true,
              max_concurrent_executions: 1,
              timezone: timeZone,
              ...payload,
            });
            void toast.promise(promise, {
              loading: 'Creating schedule...',
              success: 'Schedule created.',
              error: (error) =>
                error instanceof Error ? error.message : 'Failed to create schedule.',
              position: 'top-right',
            });
            await promise;
          }}
          onDeleteSchedule={(schedule) => {
            void toast.promise(deleteScheduleMutation.mutateAsync(schedule.id), {
              loading: 'Removing schedule...',
              success: 'Schedule removed.',
              error: (error) =>
                error instanceof Error ? error.message : 'Failed to remove schedule.',
              position: 'top-right',
            });
          }}
          onToggleSchedule={(schedule) => {
            void toast.promise(toggleScheduleMutation.mutateAsync(schedule.id), {
              loading: schedule.enabled ? 'Disabling schedule...' : 'Enabling schedule...',
              success: schedule.enabled ? 'Schedule disabled.' : 'Schedule enabled.',
              error: (error) =>
                error instanceof Error ? error.message : 'Failed to update schedule.',
              position: 'top-right',
            });
          }}
          onTriggerNow={(schedule) => {
            void toast.promise(triggerScheduleMutation.mutateAsync(schedule.id), {
              loading: 'Triggering schedule...',
              success: 'Schedule triggered.',
              error: (error) =>
                error instanceof Error ? error.message : 'Failed to trigger schedule.',
              position: 'top-right',
            });
          }}
          onUpdateSchedule={async (schedule, patch) => {
            const promise = updateScheduleMutation.mutateAsync({
              scheduleId: schedule.id,
              patch,
            });
            void toast.promise(promise, {
              loading: 'Saving schedule...',
              success: 'Schedule updated.',
              error: (error) =>
                error instanceof Error ? error.message : 'Failed to update schedule.',
              position: 'top-right',
            });
            await promise;
          }}
        />
      </SettingsPanel>
      <SettingsPanel value="Runtime">
        <WorkflowRuntimeGovernanceControls
          editable={isEditing}
          frame="inline"
          governance={displayedRuntimeGovernance}
          isSaving={updateRuntimeGovernanceMutation.isPending}
          onGovernanceChange={handleRuntimeGovernanceChange}
        />
      </SettingsPanel>
      <SettingsPanel value="Monitoring">
        <WorkflowMonitoringControls
          editable={isEditing}
          frame="inline"
          monitoring={displayedWorkflowMonitoring}
          agentOptions={workflowAgentOptions}
          taskOptions={workflowTaskOptions}
          isSaving={updateMonitoringMutation.isPending}
          exemptionReason={monitoringExemptionReason}
          onExemptionReasonChange={setMonitoringExemptionReason}
          onMonitoringEnabledChange={handleMonitoringEnabledChange}
          onExemptionReasonSave={handleExemptionReasonSave}
          onAllowSelfMonitoringChange={handleAllowSelfMonitoringChange}
          onMonitorControlChange={handleMonitorControlChange}
        />
      </SettingsPanel>
      <SettingsPanel value="Usage">
        <WorkflowObservabilitySummary
          agentMetrics={workflowAgentObservabilityMetrics}
          isLoading={workflowObservabilityLoading}
          modelUsage={workflowModelUsageQuery.data ?? null}
          workflowMetrics={workflowObservabilityMetricsQuery.data ?? null}
        />
      </SettingsPanel>
      <SettingsPanel value="Review">
        <WorkflowMonitoringProposals
          editable
          frame="inline"
          events={monitoringEventsQuery.data ?? null}
          isLoading={monitoringEventsQuery.isLoading}
          isMutating={
            monitorApprovalMutation.isPending || dispatchMonitorProposalMutation.isPending
          }
          onEnableImprovementProposals={() =>
            handleMonitorControlChange('allow_improvement_proposals', true)
          }
          onSendToMainAgent={handleSendMonitorProposalToMainAgent}
          onApprovalDecision={handleMonitorApprovalDecision}
        />
      </SettingsPanel>
      <SettingsPanel value="Queue">
        <WorkflowGovernancePanel workflowId={workflowId} editable={isEditing} />
      </SettingsPanel>
      <SettingsPanel value="Knowledge">
        <div className="grid gap-4 xl:grid-cols-2">
          <WorkflowSharedMemoryControls
            editable={isEditing}
            frame="inline"
            sharedMemory={sharedMemoryQuery.data ?? null}
            memories={workflowMemoriesQuery.data ?? []}
            isLoading={sharedMemoryQuery.isLoading || workflowMemoriesQuery.isLoading}
            isSaving={updateSharedMemoryMutation.isPending}
            onEnabledChange={handleSharedMemoryEnabledChange}
            onRefresh={() => {
              void Promise.all([sharedMemoryQuery.refetch(), workflowMemoriesQuery.refetch()]);
            }}
          />
          <div className="space-y-3">
            {isEditing ? (
              <DocumentIngestionControl
                frame="inline"
                title="Workflow documents"
                description="Upload source material for this workflow's future runs and shared retrieval."
                scope="workflow"
                lockedScope
                purpose="workflow"
                workflowId={workflowId}
                workflows={workflowDocumentOptions}
                agents={workflowAgentOptions}
                defaultTags={['workflow-rag', `workflow:${workflowId}`]}
                onIngested={async () => {
                  await workflowMemoriesQuery.refetch();
                }}
              />
            ) : null}
            <UploadedDocumentsList
              scope="workflow"
              workflowId={workflowId}
              tagFilter={`workflow:${workflowId}`}
              title="Uploaded workflow documents"
              description="Files currently attached to this workflow's retrieval context."
              showActions={isEditing}
            />
          </div>
        </div>
      </SettingsPanel>
    </>
  );
}
