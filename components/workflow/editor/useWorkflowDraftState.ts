import { useCallback } from 'react';
import { useWorkflowEditorDraft } from '@/components/workflow/useWorkflowEditorDraft';
import type { WorkflowResourcesModel } from './useWorkflowResources';

export function useWorkflowDraftState(resources: WorkflowResourcesModel) {
  const {
    workflowId,
    monitoringExemptionReasonState,
    monitoringDisplayPatchState,
    setMonitoringExemptionReasonState,
    setMonitoringDisplayPatchState,
    activeMode,
    requestedTaskId,
    searchParams,
    router,
    pathname,
    selectedGraphAgentId,
    agentPromotionState,
  } = resources;

  const workflow = resources.workflowQuery.data;
  const {
    state: {
      agentDefinitions,
      allowedRuntimeAdapterIds,
      defaultRuntimeAdapterId,
      description,
      edgeMetadataByTaskPair,
      entrypoint,
      executionHost,
      isEditing,
      name,
      restartActiveExecutions,
      taskDefinitions,
      toolDefinitions,
      workflowMetadata,
      workflowNodes,
      memoryDefinitions,
    },
    derived: {
      draftValidationIssues,
      effectiveEntrypointTaskId,
      hasUnsavedChanges,
      invalidEdgeConditionByTaskPair,
      invalidEdgeMetadataByTaskPair,
      visibleAgentDefinitions,
      visibleTaskDefinitions,
      workflowDescriptionInvalid,
      workflowNameInvalid,
      workflowPreview,
    },
    actions: {
      applyWorkflowDefinition,
      setDescription,
      setEntrypoint,
      setExecutionHost,
      setName,
      setRestartActiveExecutions,
      selectDefaultRuntimeAdapter,
      startEditing,
      stopEditing,
      replaceWorkflowMetadata,
      updateAgentDefinition,
      updateEdgeMetadata,
      updateTaskDefinition,
      upsertToolDefinition,
    },
  } = useWorkflowEditorDraft({ workflow, workflowId });
  const monitoringExemptionReason =
    monitoringExemptionReasonState.workflowId === workflowId
      ? monitoringExemptionReasonState.value
      : typeof workflow?.monitoring?.reason === 'string'
        ? workflow.monitoring.reason
        : '';
  const monitoringDisplayPatch =
    monitoringDisplayPatchState.workflowId === workflowId ? monitoringDisplayPatchState.value : {};
  const setMonitoringExemptionReason = useCallback(
    (value: string) => {
      setMonitoringExemptionReasonState({ workflowId, value });
    },
    [workflowId, setMonitoringExemptionReasonState]
  );
  const setMonitoringDisplayPatch = useCallback(
    (
      value:
        | Record<string, unknown>
        | ((current: Record<string, unknown>) => Record<string, unknown>)
    ) => {
      setMonitoringDisplayPatchState((current) => {
        const currentValue = current.workflowId === workflowId ? current.value : {};
        return {
          workflowId,
          value: typeof value === 'function' ? value(currentValue) : value,
        };
      });
    },
    [workflowId, setMonitoringDisplayPatchState]
  );
  const updateWorkflowUrl = useCallback(
    ({
      nextMode = activeMode,
      nextTaskId = requestedTaskId,
    }: {
      nextMode?: 'edit' | null;
      nextTaskId?: string | null;
    }) => {
      const nextSearchParams = new URLSearchParams(searchParams.toString());

      nextSearchParams.delete('tab');

      if (nextMode === 'edit') {
        nextSearchParams.set('mode', 'edit');
      } else {
        nextSearchParams.delete('mode');
      }

      if (nextTaskId) {
        nextSearchParams.set('task', nextTaskId);
      } else {
        nextSearchParams.delete('task');
      }

      nextSearchParams.delete('edge');

      const nextQuery = nextSearchParams.toString();
      router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
    },
    [activeMode, pathname, requestedTaskId, router, searchParams]
  );

  const selectedGraphAgentIndex = selectedGraphAgentId
    ? visibleAgentDefinitions.findIndex((agent) => agent.id === selectedGraphAgentId)
    : -1;
  const selectedGraphAgent =
    selectedGraphAgentIndex >= 0 ? visibleAgentDefinitions[selectedGraphAgentIndex] : null;
  const selectedGraphAgentPromotionId = selectedGraphAgent?.id ?? '';
  const defaultAgentPromotionState = {
    agentId: selectedGraphAgentPromotionId,
    editorOpen: false,
    globalId: selectedGraphAgentPromotionId,
    replaceWorkflowAgent: false,
  };
  const activeAgentPromotionState =
    agentPromotionState.agentId === selectedGraphAgentPromotionId
      ? agentPromotionState
      : defaultAgentPromotionState;
  const agentPromotionEditorOpen = activeAgentPromotionState.editorOpen;
  const agentPromotionGlobalId = activeAgentPromotionState.globalId;
  const agentPromotionReplaceWorkflowAgent = activeAgentPromotionState.replaceWorkflowAgent;
  const updateAgentPromotionState = (
    patch:
      | Partial<typeof defaultAgentPromotionState>
      | ((
          currentState: typeof defaultAgentPromotionState
        ) => Partial<typeof defaultAgentPromotionState>)
  ) => {
    resources.setAgentPromotionState((currentState) => {
      const baseState =
        currentState.agentId === selectedGraphAgentPromotionId
          ? currentState
          : defaultAgentPromotionState;
      const resolvedPatch = typeof patch === 'function' ? patch(baseState) : patch;
      return {
        ...baseState,
        ...resolvedPatch,
        agentId: selectedGraphAgentPromotionId,
      };
    });
  };
  const setAgentPromotionEditorOpen = (nextOpen: boolean | ((currentOpen: boolean) => boolean)) => {
    updateAgentPromotionState((currentState) => ({
      editorOpen: typeof nextOpen === 'function' ? nextOpen(currentState.editorOpen) : nextOpen,
    }));
  };
  const setAgentPromotionGlobalId = (globalId: string) => {
    updateAgentPromotionState({ globalId });
  };
  const setAgentPromotionReplaceWorkflowAgent = (replaceWorkflowAgent: boolean) => {
    updateAgentPromotionState({ replaceWorkflowAgent });
  };
  return {
    defaultRuntimeAdapterId,
    allowedRuntimeAdapterIds,
    executionHost,
    agentDefinitions,
    taskDefinitions,
    workflowPreview,
    workflow,
    name,
    description,
    entrypoint,
    workflowNodes,
    toolDefinitions,
    restartActiveExecutions,
    edgeMetadataByTaskPair,
    applyWorkflowDefinition,
    stopEditing,
    updateWorkflowUrl,
    setAgentPromotionEditorOpen,
    setAgentPromotionGlobalId,
    setAgentPromotionReplaceWorkflowAgent,
    monitoringDisplayPatch,
    setMonitoringDisplayPatch,
    visibleAgentDefinitions,
    isEditing,
    memoryDefinitions,
    hasUnsavedChanges,
    draftValidationIssues,
    startEditing,
    visibleTaskDefinitions,
    selectedGraphAgent,
    invalidEdgeConditionByTaskPair,
    invalidEdgeMetadataByTaskPair,
    workflowMetadata,
    updateAgentDefinition,
    upsertToolDefinition,
    monitoringExemptionReason,
    updateTaskDefinition,
    updateEdgeMetadata,
    selectedGraphAgentIndex,
    agentPromotionEditorOpen,
    agentPromotionGlobalId,
    agentPromotionReplaceWorkflowAgent,
    setMonitoringExemptionReason,
    effectiveEntrypointTaskId,
    workflowNameInvalid,
    workflowDescriptionInvalid,
    setName,
    setDescription,
    setEntrypoint,
    selectDefaultRuntimeAdapter,
    setExecutionHost,
    setRestartActiveExecutions,
    replaceWorkflowMetadata,
  };
}

export type WorkflowDraftStateModel = ReturnType<typeof useWorkflowDraftState>;
