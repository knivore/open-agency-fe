import { useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toolDisplayName } from '@/lib/tools/displayName';
import type { ToolDefinition } from '@/types/tools';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { runsApi } from '@/lib/api/backend/runs';
import { workflowsApi } from '@/lib/api/backend/workflows';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import { workflowRunTimestamp, workflowCheckpointResumeTaskId } from './runtime';
import { graphRuntimeEventPendingApprovalTool } from './graphEvents';

export function useWorkflowRunControls(
  resources: WorkflowResourcesModel,
  preview: WorkflowPreviewModel,
  draft: WorkflowDraftStateModel
) {
  const { runsQuery, queryClient, workflowId, recentWorkflowRuns } = resources;
  const { workflowGraphRuntimeEvents, toolMap } = preview;
  const { workflowPreview, workflow, visibleTaskDefinitions, visibleAgentDefinitions, isEditing } =
    draft;

  const graphRuntimeControlRun = useMemo(() => {
    const runs = [...(runsQuery.data ?? [])].sort((left, right) =>
      workflowRunTimestamp(right).localeCompare(workflowRunTimestamp(left))
    );

    return (
      runs.find(
        (run) =>
          run.status === 'paused' ||
          run.status === 'waiting_for_approval' ||
          run.status === 'failed' ||
          run.status === 'cancelled'
      ) ?? null
    );
  }, [runsQuery.data]);
  const graphRuntimeControlApprovalToolId = graphRuntimeControlRun
    ? ([...workflowGraphRuntimeEvents]
        .reverse()
        .map((event) => graphRuntimeEventPendingApprovalTool(event, graphRuntimeControlRun.id))
        .find((toolId): toolId is string => Boolean(toolId)) ?? null)
    : null;
  const graphRuntimeControlApprovalLabel = graphRuntimeControlApprovalToolId
    ? toolMap.get(graphRuntimeControlApprovalToolId)
      ? toolDisplayName(toolMap.get(graphRuntimeControlApprovalToolId) as ToolDefinition)
      : graphRuntimeControlApprovalToolId
    : null;
  const graphRuntimeControlCheckpointTaskId = graphRuntimeControlRun
    ? workflowCheckpointResumeTaskId(workflowPreview ?? workflow, graphRuntimeControlRun)
    : null;
  const refreshWorkflowRuntimeGraph = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowRuns(workflowId) }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.backendWorkflowMonitoringEvents(workflowId),
      }),
      ...recentWorkflowRuns.map((run) =>
        queryClient.invalidateQueries({ queryKey: queryKeys.backendRunEvents(run.id) })
      ),
    ]);
  };
  const graphResumeRunMutation = useMutation({
    mutationFn: (runId: string) => runsApi.resumeRun(runId),
    onSuccess: refreshWorkflowRuntimeGraph,
  });
  const graphRetryTaskMutation = useMutation({
    mutationFn: ({ runId, taskId, reason }: { runId: string; taskId: string; reason?: string }) =>
      runsApi.retryTask(runId, taskId, reason),
    onSuccess: refreshWorkflowRuntimeGraph,
  });
  const graphCheckpointResumeMutation = useMutation({
    mutationFn: ({ runId, reason }: { runId: string; reason?: string }) =>
      runsApi.resumeFromCheckpoint(runId, reason),
    onSuccess: refreshWorkflowRuntimeGraph,
  });
  const graphNativeApprovalDecisionMutation = useMutation({
    mutationFn: ({
      runId,
      toolId,
      action,
      reason,
    }: {
      runId: string;
      toolId: string;
      action: 'approve' | 'reject';
      reason?: string;
    }) =>
      action === 'approve'
        ? runsApi.approveRun(runId, toolId, reason)
        : runsApi.rejectRun(runId, toolId, reason),
    onSuccess: refreshWorkflowRuntimeGraph,
  });
  const createGraphSteeringApprovalMutation = useMutation({
    mutationFn: ({ taskId, agentId }: { taskId?: string | null; agentId?: string | null }) => {
      const task = taskId
        ? visibleTaskDefinitions.find((candidate) => candidate.id === taskId)
        : null;
      const agent = agentId
        ? visibleAgentDefinitions.find((candidate) => candidate.id === agentId)
        : null;
      const nodeLabel = task?.name || agent?.name || taskId || agentId || 'graph node';
      const targetKind = taskId ? 'task' : 'agent';
      const instructions =
        targetKind === 'task'
          ? `Review and steer task "${nodeLabel}" while preserving visible task graph relationships.`
          : `Review and steer agent "${nodeLabel}" while preserving visible task assignments.`;

      return workflowsApi.createWorkflowSteeringApproval(workflowId, {
        recommendedAction: targetKind === 'task' ? 'request_replan' : 'redirect_subagent',
        title: `Steer ${nodeLabel}`,
        reason: `Graph node steering requested for ${targetKind} "${nodeLabel}".`,
        executionId: graphRuntimeControlRun?.id ?? undefined,
        targetTaskId: taskId ?? undefined,
        targetAgentId: agentId ?? undefined,
        operatorParameters: {
          instructions,
        },
        evidence: {
          graph_node_type: targetKind,
          graph_node_label: nodeLabel,
          workflow_revision: workflow?.versioning?.revision ?? null,
          run_status: graphRuntimeControlRun?.status ?? null,
        },
        metadata: {
          source: 'workflow_graph_node',
          workflow_detail_mode: isEditing ? 'edit' : 'view',
        },
        requestApproval: true,
      });
    },
    onSuccess: async (response) => {
      if (response.workflow) {
        queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), response.workflow);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowMonitoringEvents(workflowId),
        }),
      ]);
    },
  });
  return {
    graphResumeRunMutation,
    graphRetryTaskMutation,
    graphCheckpointResumeMutation,
    graphNativeApprovalDecisionMutation,
    createGraphSteeringApprovalMutation,
    graphRuntimeControlRun,
    graphRuntimeControlApprovalToolId,
    graphRuntimeControlApprovalLabel,
    graphRuntimeControlCheckpointTaskId,
  };
}

export type WorkflowRunControlsModel = ReturnType<typeof useWorkflowRunControls>;
