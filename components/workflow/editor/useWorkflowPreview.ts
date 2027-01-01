import { useQueries } from '@tanstack/react-query';
import { useMemo, useEffect } from 'react';
import type { WorkflowRuntimeGovernanceOperatorPayload } from '@/types/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { observabilityApi, type ObservabilityAgentMetrics } from '@/lib/api/backend/observability';
import type { ExecutionEventRecord } from '@/types/runtime';
import { workflowActivityToGraphRuntimeEvents } from '@/lib/workflows/workflowGraphAdapter';
import { resolveRestartActiveExecutions } from '@/components/workflow/useWorkflowEditorDraft';
import { normalizeBackendPersonaVersionNotices } from '@/lib/workflows/personaVersioning';
import { resolveWorkflowExecutionHost } from '@/lib/workflows/executionPayload';
import { useWorkflowRunLauncher } from '@/lib/workflows/useWorkflowRunLauncher';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowSaveModel } from './useWorkflowSave';
import { applyMonitoringPatch, applyRuntimeGovernancePatch } from './workflowPatches';
import { workflowMemoryLinkTargetValue } from './workflowMemory';
import { isPersonaBackedAgent } from './agentProfiles';
import type { WorkflowAutoSaveStatus } from './types';
import { errorMessage } from './validation';
import { mergeToolDefinitions } from './workflowTools';

export function useWorkflowPreview(
  draft: WorkflowDraftStateModel,
  resources: WorkflowResourcesModel,
  save: WorkflowSaveModel
) {
  const {
    workflow,
    monitoringDisplayPatch,
    visibleAgentDefinitions,
    isEditing,
    restartActiveExecutions,
    name,
    description,
    entrypoint,
    executionHost,
    defaultRuntimeAdapterId,
    allowedRuntimeAdapterIds,
    agentDefinitions,
    taskDefinitions,
    toolDefinitions,
    memoryDefinitions,
    edgeMetadataByTaskPair,
    hasUnsavedChanges,
    draftValidationIssues,
    startEditing,
    visibleTaskDefinitions,
    updateWorkflowUrl,
    workflowPreview,
  } = draft;
  const {
    runtimeGovernanceQuery,
    runtimeGovernanceDisplayPatch,
    shouldRefreshRuntimeActivity,
    workflowObservabilityMetricsQuery,
    workflowModelUsageQuery,
    workflowRunEventsQueries,
    runsQuery,
    monitoringEventsQuery,
    workflowMemoryLinksQuery,
    autoSavePhase,
    setAutoSavePhase,
    setLastAutoSavedState,
    workflowId,
    isEditModeRequested,
    suppressEditModeStartRef,
    requestedTaskId,
    profilesQuery,
    agentsQuery,
    personaVersionNoticesQuery,
    runtimeAdaptersQuery,
    lastAutoSavedState,
    toolsQuery,
  } = resources;
  const { updateMutation } = save;

  const displayedWorkflowMonitoring = workflow?.monitoring
    ? applyMonitoringPatch(workflow.monitoring, monitoringDisplayPatch)
    : null;
  const displayedRuntimeGovernance =
    (runtimeGovernanceQuery.data ?? workflow?.runtime_governance)
      ? applyRuntimeGovernancePatch(
          (runtimeGovernanceQuery.data ??
            workflow?.runtime_governance) as WorkflowRuntimeGovernanceOperatorPayload,
          runtimeGovernanceDisplayPatch
        )
      : null;
  const workflowObservabilityAgentIds = visibleAgentDefinitions
    .map((agent) => agent.id)
    .slice(0, 8);
  const workflowAgentObservabilityQueries = useQueries({
    queries: workflowObservabilityAgentIds.map((agentId) => ({
      queryKey: queryKeys.backendAgentObservabilityMetrics(agentId),
      queryFn: () => observabilityApi.getAgentMetrics(agentId),
      enabled: Boolean(agentId),
      refetchInterval: shouldRefreshRuntimeActivity ? 5000 : false,
    })),
  });
  const workflowAgentObservabilityMetrics = workflowAgentObservabilityQueries
    .map((query) => query.data)
    .filter((item): item is ObservabilityAgentMetrics => Boolean(item));
  const workflowObservabilityLoading =
    workflowObservabilityMetricsQuery.isLoading ||
    workflowModelUsageQuery.isLoading ||
    workflowAgentObservabilityQueries.some((query) => query.isLoading);
  const workflowRunEventsDataSignature = workflowRunEventsQueries
    .map((query) => `${query.dataUpdatedAt}:${query.data?.items?.length ?? 0}`)
    .join('|');
  const workflowExecutionEvents = useMemo(
    () => workflowRunEventsQueries.flatMap((query) => query.data?.items ?? []),
    // Query result wrappers are intentionally excluded; dataUpdatedAt is the stable change signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workflowRunEventsDataSignature]
  ) as ExecutionEventRecord[];
  const workflowGraphRuntimeEvents = workflowActivityToGraphRuntimeEvents({
    runs: runsQuery.data ?? [],
    executionEvents: workflowExecutionEvents,
    monitoringEvents: monitoringEventsQuery.data ?? null,
    workflow,
  });
  const memoryLinkCountsByTarget = useMemo(() => {
    const counts: Record<string, number> = {};
    (workflowMemoryLinksQuery.data?.items ?? []).forEach((link) => {
      const key = workflowMemoryLinkTargetValue(link.targetType, link.targetId);
      counts[key] = (counts[key] ?? 0) + 1;
    });
    return counts;
  }, [workflowMemoryLinksQuery.data?.items]);
  const savedRestartActiveExecutions = resolveRestartActiveExecutions(workflow);
  const effectiveRestartActiveExecutions = isEditing
    ? restartActiveExecutions
    : savedRestartActiveExecutions;
  const autoSaveDraftSignature = JSON.stringify({
    name,
    description,
    entrypoint,
    executionHost,
    defaultRuntimeAdapterId,
    allowedRuntimeAdapterIds,
    restartActiveExecutions,
    agentDefinitions,
    taskDefinitions,
    toolDefinitions,
    memoryDefinitions,
    edgeMetadataByTaskPair,
  });

  useEffect(() => {
    if (
      !isEditing ||
      !hasUnsavedChanges ||
      draftValidationIssues.length > 0 ||
      // A rejected save needs an explicit retry, not a replay on every rerender.
      autoSavePhase === 'error' ||
      updateMutation.isPending
    ) {
      return;
    }

    const timeout = window.setTimeout(() => {
      setAutoSavePhase('saving');
      updateMutation
        .mutateAsync({ keepEditing: true })
        .then(() => {
          setAutoSavePhase('idle');
          setLastAutoSavedState({ workflowId, value: new Date() });
        })
        .catch(() => {
          setAutoSavePhase('error');
        });
    }, 1200);

    return () => window.clearTimeout(timeout);
  }, [
    autoSaveDraftSignature,
    autoSavePhase,
    draftValidationIssues.length,
    hasUnsavedChanges,
    isEditing,
    updateMutation,
    workflowId,
    setAutoSavePhase,
    setLastAutoSavedState,
  ]);

  useEffect(() => {
    if (workflow && isEditModeRequested && !isEditing && !suppressEditModeStartRef.current) {
      startEditing();
    }
  }, [workflow, isEditModeRequested, isEditing, startEditing, suppressEditModeStartRef]);

  useEffect(() => {
    if (!isEditModeRequested) {
      suppressEditModeStartRef.current = false;
    }
  }, [isEditModeRequested, suppressEditModeStartRef]);

  const workflowLoaded = Boolean(workflow);
  const selectedTaskStillExists = requestedTaskId
    ? !workflowLoaded || visibleTaskDefinitions.some((task) => task.id === requestedTaskId)
    : false;

  useEffect(() => {
    if (workflowLoaded && requestedTaskId && !selectedTaskStillExists) {
      updateWorkflowUrl({ nextTaskId: null });
    }
  }, [requestedTaskId, selectedTaskStillExists, updateWorkflowUrl, workflowLoaded]);

  const behaviorProfiles = useMemo(() => profilesQuery.data ?? [], [profilesQuery.data]);
  const personaAgentDefinitions = useMemo(
    () => (agentsQuery.data ?? []).filter(isPersonaBackedAgent),
    [agentsQuery.data]
  );
  const personaVersionNotices = useMemo(
    () => normalizeBackendPersonaVersionNotices(personaVersionNoticesQuery.data?.items),
    [personaVersionNoticesQuery.data?.items]
  );
  const personaVersionNoticeByAgentId = useMemo(
    () => new Map(personaVersionNotices.map((notice) => [notice.agentId, notice])),
    [personaVersionNotices]
  );
  const outdatedPersonaVersionNotices = personaVersionNotices.filter(
    (notice) => notice.status === 'outdated'
  );
  const runtimeAdapters = runtimeAdaptersQuery.data?.items ?? [];
  const defaultExecutionHost = resolveWorkflowExecutionHost(workflow);
  const { preferredRuntimeAdapterId, launchMutation: executeMutation } = useWorkflowRunLauncher({
    workflowId,
    workflow,
    runtimeAdapters,
    additionalInvalidationKeys: (run) => [
      queryKeys.backendWorkflowMonitoringEvents(workflowId),
      queryKeys.backendRunEvents(run.id),
    ],
  });
  const selectedRunRuntimeAdapterId = preferredRuntimeAdapterId ?? '';
  const selectedExecutionHost = defaultExecutionHost;
  const autoSaveStatus: WorkflowAutoSaveStatus = !isEditing
    ? 'idle'
    : updateMutation.isPending || autoSavePhase === 'saving'
      ? 'saving'
      : draftValidationIssues.length > 0
        ? 'blocked'
        : autoSavePhase === 'error'
          ? 'error'
          : hasUnsavedChanges
            ? 'idle'
            : 'saved';
  const lastAutoSavedAt =
    lastAutoSavedState.workflowId === workflowId ? lastAutoSavedState.value : null;
  const saveErrorMessage =
    updateMutation.isError || autoSavePhase === 'error'
      ? errorMessage(updateMutation.error, 'Failed to save workflow changes.')
      : null;
  const workflowToolDefinitions =
    workflowPreview?.tool_definitions ?? workflow?.tool_definitions ?? [];
  const assignableToolDefinitions = mergeToolDefinitions(
    workflowToolDefinitions,
    toolsQuery.data?.items ?? []
  );
  const toolMap = new Map(assignableToolDefinitions.map((tool) => [tool.id, tool]));
  return {
    workflowGraphRuntimeEvents,
    toolMap,
    workflowToolDefinitions,
    assignableToolDefinitions,
    behaviorProfiles,
    executeMutation,
    personaAgentDefinitions,
    personaVersionNoticeByAgentId,
    displayedRuntimeGovernance,
    displayedWorkflowMonitoring,
    workflowAgentObservabilityMetrics,
    workflowObservabilityLoading,
    selectedRunRuntimeAdapterId,
    preferredRuntimeAdapterId,
    effectiveRestartActiveExecutions,
    selectedExecutionHost,
    runtimeAdapters,
    autoSaveStatus,
    lastAutoSavedAt,
    outdatedPersonaVersionNotices,
    saveErrorMessage,
    personaVersionNotices,
    memoryLinkCountsByTarget,
  };
}

export type WorkflowPreviewModel = ReturnType<typeof useWorkflowPreview>;
