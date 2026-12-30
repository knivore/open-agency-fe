import { toast } from 'sonner';
import type { WorkflowDefinition } from '@/types/workflows';
import { workflowsApi } from '@/lib/api/backend/workflows';
import type { EditorGraphModel } from './editorGraph';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowSaveModel } from './useWorkflowSave';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowRunControlsModel } from './useWorkflowRunControls';
import type { WorkflowOperationsModel } from './useWorkflowOperations';
import { summarizeBackendValidation, errorMessage } from './validation';

export function createWorkflowCommands({
  graph,
  resources,
  draft,
  save,
  preview,
  runControls,
  operations,
  workflow,
}: {
  graph: EditorGraphModel;
  resources: WorkflowResourcesModel;
  draft: WorkflowDraftStateModel;
  save: WorkflowSaveModel;
  preview: WorkflowPreviewModel;
  runControls: WorkflowRunControlsModel;
  operations: WorkflowOperationsModel;
  workflow: WorkflowDefinition;
}) {
  const { resolvedWorkflowPreview } = graph;
  const {
    setBackendValidationSummary,
    suppressEditModeStartRef,
    workflowQuery,
    runsQuery,
    schedulesQuery,
    setRefreshConfirmOpen,
  } = resources;
  const {
    draftValidationIssues,
    isEditing,
    monitoringExemptionReason,
    stopEditing,
    updateWorkflowUrl,
    hasUnsavedChanges,
  } = draft;
  const { updateMutation } = save;
  const { executeMutation } = preview;
  const {
    graphResumeRunMutation,
    graphRetryTaskMutation,
    graphCheckpointResumeMutation,
    graphNativeApprovalDecisionMutation,
    createGraphSteeringApprovalMutation,
  } = runControls;
  const {
    updateMonitoringMutation,
    updateRuntimeGovernanceMutation,
    updateSharedMemoryMutation,
    monitorApprovalMutation,
    dispatchMonitorProposalMutation,
  } = operations;

  const validateWorkflowBeforeAction = async (actionLabel: string) => {
    try {
      const validation = summarizeBackendValidation(
        await workflowsApi.validateWorkflow(resolvedWorkflowPreview)
      );
      setBackendValidationSummary(validation);

      if (validation.errors.length > 0) {
        throw new Error(
          `Backend validation blocked ${actionLabel}: ${validation.errors.slice(0, 3).join('; ')}`
        );
      }
    } catch (error) {
      if (error instanceof Error && !error.message.startsWith('Backend validation blocked')) {
        setBackendValidationSummary({
          errors: [error.message],
          warnings: [],
        });
      }
      throw error;
    }
  };

  const handleSave = async () => {
    if (draftValidationIssues.length > 0) {
      toast.error('Fix the workflow validation issues before saving.', { position: 'top-right' });
      return;
    }

    try {
      await toast.promise(updateMutation.mutateAsync(undefined), {
        loading: 'Saving workflow changes...',
        success: 'Workflow updated.',
        error: (error) => (error instanceof Error ? error.message : 'Failed to update workflow.'),
        position: 'top-right',
      });
    } catch {
      // The save mutation state drives the persistent inline error and retry action.
    }
  };

  const handleExecute = async () => {
    if (isEditing && draftValidationIssues.length > 0) {
      toast.error('Fix the workflow validation issues before running.', { position: 'top-right' });
      return;
    }

    try {
      await validateWorkflowBeforeAction('run');
    } catch (error) {
      toast.error(errorMessage(error, 'Backend validation failed before running.'), {
        position: 'top-right',
      });
      return;
    }

    executeMutation.mutate(undefined);
  };

  const handleGraphResumeRun = (runId: string) => {
    void toast.promise(graphResumeRunMutation.mutateAsync(runId), {
      loading: 'Resuming workflow run...',
      success: 'Workflow run resumed.',
      error: (error) => errorMessage(error, 'Failed to resume workflow run.'),
      position: 'top-right',
    });
  };

  const handleGraphRetryTask = (runId: string, taskId: string) => {
    void toast.promise(
      graphRetryTaskMutation.mutateAsync({
        runId,
        taskId,
        reason: 'Retried from failed graph task node.',
      }),
      {
        loading: 'Retrying failed task...',
        success: 'Failed task retry queued.',
        error: (error) => errorMessage(error, 'Failed to retry task.'),
        position: 'top-right',
      }
    );
  };

  const handleGraphResumeFromCheckpoint = (runId: string) => {
    void toast.promise(
      graphCheckpointResumeMutation.mutateAsync({
        runId,
        reason: 'Resumed from latest graph checkpoint.',
      }),
      {
        loading: 'Resuming from checkpoint...',
        success: 'Checkpoint resume queued.',
        error: (error) => errorMessage(error, 'Failed to resume from checkpoint.'),
        position: 'top-right',
      }
    );
  };

  const handleGraphNativeApprovalDecision = (
    runId: string,
    toolId: string,
    action: 'approve' | 'reject'
  ) => {
    const reason =
      action === 'approve' ? undefined : window.prompt('Reason for rejecting this tool call?', '');
    if (reason === null) {
      return;
    }

    void toast.promise(
      graphNativeApprovalDecisionMutation.mutateAsync({
        runId,
        toolId,
        action,
        reason: reason?.trim() || undefined,
      }),
      {
        loading: action === 'approve' ? 'Approving tool call...' : 'Rejecting tool call...',
        success: action === 'approve' ? 'Tool call approved.' : 'Tool call rejected.',
        error: (error) =>
          errorMessage(
            error,
            action === 'approve' ? 'Failed to approve tool call.' : 'Failed to reject tool call.'
          ),
        position: 'top-right',
      }
    );
  };

  const handleGraphSteeringRequest = ({
    taskId,
    agentId,
  }: {
    taskId?: string | null;
    agentId?: string | null;
  }) => {
    void toast.promise(createGraphSteeringApprovalMutation.mutateAsync({ taskId, agentId }), {
      loading: 'Requesting main-agent steering...',
      success: 'Main-agent steering request sent for approval.',
      error: (error) => errorMessage(error, 'Failed to request main-agent steering.'),
      position: 'top-right',
    });
  };

  const handleMonitoringEnabledChange = (checked: boolean) => {
    const patch = checked
      ? { enabled: true }
      : {
          enabled: false,
          reason:
            monitoringExemptionReason.trim() ||
            'Human-managed workflow; do not monitor automatically.',
        };
    void toast.promise(updateMonitoringMutation.mutateAsync(patch), {
      loading: 'Updating monitoring controls...',
      success: checked ? 'Workflow monitoring enabled.' : 'Workflow monitoring disabled.',
      error: (error) =>
        error instanceof Error ? error.message : 'Failed to update monitoring controls.',
      position: 'top-right',
    });
  };

  const handleExemptionReasonSave = () => {
    if (workflow?.monitoring?.enabled !== false) {
      return;
    }
    void toast.promise(
      updateMonitoringMutation.mutateAsync({
        enabled: false,
        reason:
          monitoringExemptionReason.trim() ||
          'Human-managed workflow; do not monitor automatically.',
      }),
      {
        loading: 'Saving exemption reason...',
        success: 'Exemption reason saved.',
        error: (error) =>
          error instanceof Error ? error.message : 'Failed to save exemption reason.',
        position: 'top-right',
      }
    );
  };

  const handleAllowSelfMonitoringChange = (checked: boolean) => {
    const patch = checked
      ? { enabled: true, allow_self_monitoring: true }
      : { allow_self_monitoring: false };
    void toast.promise(updateMonitoringMutation.mutateAsync(patch), {
      loading: 'Updating monitoring controls...',
      success: checked ? 'Self-monitoring enabled.' : 'Self-monitoring disabled.',
      error: (error) =>
        error instanceof Error ? error.message : 'Failed to update monitoring controls.',
      position: 'top-right',
    });
  };

  const handleMonitorControlChange = (key: string, value: boolean | string | string[]) => {
    void toast.promise(updateMonitoringMutation.mutateAsync({ [key]: value }), {
      loading: 'Updating monitoring controls...',
      success: 'Monitoring controls updated.',
      error: (error) =>
        error instanceof Error ? error.message : 'Failed to update monitoring controls.',
      position: 'top-right',
    });
  };

  const handleRuntimeGovernanceChange = (patch: Record<string, unknown>) => {
    void toast.promise(updateRuntimeGovernanceMutation.mutateAsync(patch), {
      loading: 'Updating runtime governance...',
      success: 'Runtime governance updated.',
      error: (error) =>
        error instanceof Error ? error.message : 'Failed to update runtime governance.',
      position: 'top-right',
    });
  };

  const handleSharedMemoryEnabledChange = (checked: boolean, applyToAgents: boolean) => {
    void toast.promise(
      updateSharedMemoryMutation.mutateAsync({
        enabled: checked,
        apply_to_agents: applyToAgents,
      }),
      {
        loading: 'Updating shared memory...',
        success: checked ? 'Shared memory enabled.' : 'Shared memory disabled.',
        error: (error) =>
          error instanceof Error ? error.message : 'Failed to update shared memory.',
        position: 'top-right',
      }
    );
  };

  const handleMonitorApprovalDecision = (
    approvalRequestId: string,
    action: 'approve' | 'reject' | 'request_changes' | 'split',
    steeringParameters?: Record<string, unknown>
  ) => {
    const reason =
      action === 'approve'
        ? 'Approved from workflow monitoring panel.'
        : window.prompt(
            action === 'reject'
              ? 'Reason for rejecting this monitor proposal?'
              : action === 'request_changes'
                ? 'What should the main agent revise?'
                : 'Why split this proposal into separate approval requests?',
            ''
          );
    if (reason === null) {
      return;
    }

    const labels = {
      approve: ['Applying approved proposal...', 'Monitor proposal approved.'],
      reject: ['Rejecting proposal...', 'Monitor proposal rejected.'],
      request_changes: ['Requesting proposal changes...', 'Changes requested.'],
      split: ['Splitting proposal...', 'Proposal split into separate approvals.'],
    } as const;
    const [loading, success] = labels[action];

    void toast.promise(
      monitorApprovalMutation.mutateAsync({
        approvalRequestId,
        action,
        reason: reason.trim() || null,
        steeringParameters,
      }),
      {
        loading,
        success,
        error: (error) =>
          error instanceof Error ? error.message : 'Failed to update monitor proposal approval.',
        position: 'top-right',
      }
    );
  };

  const handleSendMonitorProposalToMainAgent = (proposalEventId: string, operatorNote?: string) => {
    void toast.promise(
      dispatchMonitorProposalMutation.mutateAsync({ proposalEventId, operatorNote }),
      {
        loading: 'Sending proposal to main agent...',
        success: 'Proposal sent to main agent.',
        error: (error) =>
          error instanceof Error ? error.message : 'Failed to send proposal to main agent.',
        position: 'top-right',
      }
    );
  };

  const refreshFromBackend = async () => {
    if (isEditing) {
      suppressEditModeStartRef.current = true;
      stopEditing();
      updateWorkflowUrl({ nextMode: null });
    }

    await Promise.all([workflowQuery.refetch(), runsQuery.refetch(), schedulesQuery.refetch()]);
  };

  const handleRefresh = () => {
    if (hasUnsavedChanges) {
      setRefreshConfirmOpen(true);
      return;
    }
    void refreshFromBackend();
  };

  const handleGraphValidationIssues = (issues: Array<{ severity: string; message?: string }>) => {
    const errorCount = issues.filter((issue) => issue.severity === 'error').length;
    if (issues.length === 0) {
      toast.success('Workflow graph looks valid.', { position: 'top-right' });
      return;
    }

    if (issues.length === 1 && issues[0]?.message) {
      toast.error(issues[0].message, { position: 'top-right' });
      return;
    }

    toast.error(
      `${issues.length} graph issue${issues.length === 1 ? '' : 's'} found${
        errorCount > 0 ? `, including ${errorCount} error${errorCount === 1 ? '' : 's'}` : ''
      }.`,
      { position: 'top-right' }
    );
  };
  return {
    handleRuntimeGovernanceChange,
    handleMonitoringEnabledChange,
    handleExemptionReasonSave,
    handleAllowSelfMonitoringChange,
    handleMonitorControlChange,
    handleSendMonitorProposalToMainAgent,
    handleMonitorApprovalDecision,
    handleSharedMemoryEnabledChange,
    handleSave,
    handleGraphSteeringRequest,
    handleGraphResumeRun,
    handleGraphRetryTask,
    handleGraphResumeFromCheckpoint,
    handleGraphNativeApprovalDecision,
    handleRefresh,
    handleExecute,
    refreshFromBackend,
    handleGraphValidationIssues,
  };
}

export type WorkflowCommandsModel = ReturnType<typeof createWorkflowCommands>;
