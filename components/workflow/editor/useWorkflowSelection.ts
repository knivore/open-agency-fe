import type { GraphEdge } from '@/modules/react-flow-graph/types';
import { graphEdgeReference } from './graphEvents';
import { useEffect } from 'react';
import { workflowMemoryDefinitionsFor, workflowArtifactDefinitionsFor } from '@/types/workflows';
import { workflowGraphToolListSelectionId } from '@/lib/workflows/workflowGraphAdapter';
import { toolDisplayName } from '@/lib/tools/displayName';
import { useRegisterAssistantPageContext } from '@/components/assistant/AssistantPageContext';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowPreviewModel } from './useWorkflowPreview';

type GraphSelection =
  | { kind: 'agent' | 'artifact' | 'memory' | 'task' | 'approval'; id: string | null }
  | { kind: 'tool'; id: string | null; toolIds?: string[]; nodeId?: string | null }
  | { kind: 'edge'; edge: GraphEdge | null };

export function useWorkflowSelection(
  draft: WorkflowDraftStateModel,
  resources: WorkflowResourcesModel,
  preview: WorkflowPreviewModel
) {
  const {
    workflowPreview,
    workflow,
    visibleAgentDefinitions,
    visibleTaskDefinitions,
    selectedGraphAgent,
    isEditing,
    hasUnsavedChanges,
    draftValidationIssues,
    edgeMetadataByTaskPair,
    invalidEdgeConditionByTaskPair,
    invalidEdgeMetadataByTaskPair,
    updateWorkflowUrl,
  } = draft;
  const {
    selectedGraphApprovalTaskId,
    requestedTaskId,
    selectedGraphToolId,
    selectedGraphToolNodeId,
    selectedGraphMemoryId,
    selectedGraphArtifactId,
    workflowId,
    activeTab,
    activeMode,
    selectedGraphAgentId,
    selectedGraphToolIds,
    selectedGraphEdgeRef,
    runsQuery,
    setSelectedGraphApprovalTaskId,
    setSelectedGraphAgentId,
    setSelectedGraphToolId,
    setSelectedGraphToolNodeId,
    setSelectedGraphMemoryId,
    setSelectedGraphArtifactId,
    setSelectedGraphEdgeRef,
  } = resources;
  const { toolMap, workflowToolDefinitions } = preview;

  const workflowMemoryDefinitions = workflowMemoryDefinitionsFor(workflowPreview ?? workflow);
  const workflowArtifactDefinitions = workflowArtifactDefinitionsFor(workflowPreview ?? workflow);
  const memoryMap = new Map(workflowMemoryDefinitions.map((memory) => [memory.id, memory]));
  const artifactMap = new Map(
    workflowArtifactDefinitions.map((artifact) => [artifact.id, artifact])
  );
  const agentMap = new Map(visibleAgentDefinitions.map((agent) => [agent.id, agent]));
  const taskMap = new Map(visibleTaskDefinitions.map((task) => [task.id, task]));
  const selectedTaskId =
    selectedGraphApprovalTaskId &&
    visibleTaskDefinitions.some((task) => task.id === selectedGraphApprovalTaskId)
      ? selectedGraphApprovalTaskId
      : requestedTaskId && visibleTaskDefinitions.some((task) => task.id === requestedTaskId)
        ? requestedTaskId
        : null;
  const selectedTask = selectedTaskId
    ? (visibleTaskDefinitions.find((task) => task.id === selectedTaskId) ?? null)
    : null;
  const selectedTaskWasOpenedFromApproval = Boolean(
    selectedGraphApprovalTaskId && selectedTask?.id === selectedGraphApprovalTaskId
  );
  const selectedGraphTool = selectedGraphToolId ? (toolMap.get(selectedGraphToolId) ?? null) : null;
  const selectedGraphToolListOpen =
    selectedGraphToolId === workflowGraphToolListSelectionId || Boolean(selectedGraphToolNodeId);
  const selectedGraphMemory = selectedGraphMemoryId
    ? (memoryMap.get(selectedGraphMemoryId) ?? null)
    : null;
  const selectedGraphArtifact = selectedGraphArtifactId
    ? (artifactMap.get(selectedGraphArtifactId) ?? null)
    : null;
  const selectedTaskAgent = selectedTask?.agent_id
    ? (agentMap.get(selectedTask.agent_id) ?? null)
    : null;
  const assistantPageContext = {
    surface: 'workflow.detail' as const,
    title: workflowPreview?.name ?? workflow?.name ?? 'Workflow',
    description:
      workflowPreview?.description ?? workflow?.description ?? 'Canonical workflow detail.',
    entities: [
      {
        type: 'workflow',
        id: workflowId,
        name: workflowPreview?.name ?? workflow?.name ?? null,
      },
      ...(selectedTask
        ? [
            {
              type: 'task',
              id: selectedTask.id,
              name: selectedTask.name,
            },
          ]
        : []),
      ...(selectedTaskAgent
        ? [
            {
              type: 'agent',
              id: selectedTaskAgent.id,
              name: selectedTaskAgent.name,
            },
          ]
        : []),
      ...(selectedGraphAgent
        ? [
            {
              type: 'agent',
              id: selectedGraphAgent.id,
              name: selectedGraphAgent.name,
            },
          ]
        : []),
      ...(selectedGraphTool
        ? [
            {
              type: 'tool',
              id: selectedGraphTool.id,
              name: toolDisplayName(selectedGraphTool),
            },
          ]
        : []),
      ...(selectedGraphMemory
        ? [
            {
              type: 'memory',
              id: selectedGraphMemory.id,
              name: selectedGraphMemory.name,
            },
          ]
        : []),
    ],
    selection: {
      tab: activeTab,
      mode: activeMode,
      workflowId,
      taskId: selectedTaskId,
      agentId: selectedGraphAgentId ?? selectedTaskAgent?.id ?? null,
      toolId: selectedGraphToolId,
      toolIds: selectedGraphToolIds,
      memoryId: selectedGraphMemoryId,
      edgeId: selectedGraphEdgeRef?.id ?? null,
    },
    summary: {
      workflowId,
      isEditing,
      hasUnsavedChanges,
      validationIssueCount: draftValidationIssues.length,
      agentCount: visibleAgentDefinitions.length,
      taskCount: visibleTaskDefinitions.length,
      toolCount: workflowToolDefinitions.length,
      memoryCount: workflowMemoryDefinitions.length,
      runCount: runsQuery.data?.length ?? 0,
      selectedTaskName: selectedTask?.name ?? null,
      selectedTaskAgentName: selectedTaskAgent?.name ?? null,
    },
    allowedActions: [
      'workflow.inspect',
      'workflow.propose_update',
      'workflow.apply_update',
      'workflow.validate',
      'workflow.run',
      'workflow.configure_monitoring',
      'workflow.configure_runtime_governance',
      'workflow.configure_shared_memory',
    ],
  };
  useRegisterAssistantPageContext(assistantPageContext);
  const selectedTaskIndex = selectedTaskId
    ? visibleTaskDefinitions.findIndex((task) => task.id === selectedTaskId)
    : -1;
  const fallbackPreviousTask =
    selectedTaskIndex > 0 ? visibleTaskDefinitions[selectedTaskIndex - 1] : null;
  const fallbackNextTask =
    selectedTaskIndex >= 0 && selectedTaskIndex < visibleTaskDefinitions.length - 1
      ? visibleTaskDefinitions[selectedTaskIndex + 1]
      : null;
  const dependencyTasks = selectedTask
    ? visibleTaskDefinitions.filter((task) =>
        (selectedTask.depends_on_task_ids ?? []).includes(task.id)
      )
    : [];
  const dependentTasks = selectedTask
    ? visibleTaskDefinitions.filter((task) =>
        (task.depends_on_task_ids ?? []).includes(selectedTask.id)
      )
    : [];
  const dependencyLinks = dependencyTasks.map((task) => ({
    task,
    edgeType: edgeMetadataByTaskPair[`${task.id}->${selectedTask?.id}`]?.edgeType || 'default',
    condition: edgeMetadataByTaskPair[`${task.id}->${selectedTask?.id}`]?.condition || '',
    conditionError: invalidEdgeConditionByTaskPair[`${task.id}->${selectedTask?.id}`],
    metadataJson: edgeMetadataByTaskPair[`${task.id}->${selectedTask?.id}`]?.metadataJson || '',
    metadataError: invalidEdgeMetadataByTaskPair[`${task.id}->${selectedTask?.id}`],
  }));
  const dependentLinks = dependentTasks.map((task) => ({
    task,
    edgeType: edgeMetadataByTaskPair[`${selectedTask?.id}->${task.id}`]?.edgeType || 'default',
    condition: edgeMetadataByTaskPair[`${selectedTask?.id}->${task.id}`]?.condition || '',
    conditionError: invalidEdgeConditionByTaskPair[`${selectedTask?.id}->${task.id}`],
    metadataJson: edgeMetadataByTaskPair[`${selectedTask?.id}->${task.id}`]?.metadataJson || '',
    metadataError: invalidEdgeMetadataByTaskPair[`${selectedTask?.id}->${task.id}`],
  }));
  const previousTask = dependencyTasks[dependencyTasks.length - 1] ?? fallbackPreviousTask;
  const nextTask = dependentTasks[0] ?? fallbackNextTask;
  const previousTaskLabel = previousTask ? `${previousTask.name}` : null;
  const nextTaskLabel = nextTask
    ? `${dependentTasks.length > 0 ? 'Downstream' : 'Next'}: ${nextTask.name}`
    : null;
  const selectAdjacentTask = (direction: 'previous' | 'next') => {
    if (!selectedTask) {
      const fallbackTask =
        direction === 'next'
          ? visibleTaskDefinitions[0]
          : visibleTaskDefinitions[visibleTaskDefinitions.length - 1];
      if (fallbackTask) {
        setSelectedGraphApprovalTaskId(null);
        updateWorkflowUrl({ nextTaskId: fallbackTask.id });
      }
      return;
    }

    const targetTask = direction === 'previous' ? previousTask : nextTask;
    if (targetTask) {
      setSelectedGraphApprovalTaskId(null);
      updateWorkflowUrl({ nextTaskId: targetTask.id });
    }
  };

  function selectGraphItem(item: GraphSelection) {
    setSelectedGraphApprovalTaskId(item.kind === 'approval' ? item.id : null);
    setSelectedGraphEdgeRef(
      item.kind === 'edge' && item.edge ? graphEdgeReference(item.edge) : null
    );
    // The canvas may clear an edge after it selects a node. Keep that node's drawer open.
    if (item.kind === 'edge' && !item.edge) return;

    setSelectedGraphAgentId(item.kind === 'agent' ? item.id : null);
    setSelectedGraphMemoryId(item.kind === 'memory' ? item.id : null);
    setSelectedGraphArtifactId(item.kind === 'artifact' ? item.id : null);
    setSelectedGraphToolId(item.kind === 'tool' ? item.id : null);
    setSelectedGraphToolNodeId(item.kind === 'tool' ? (item.nodeId ?? null) : null);
    if (item.kind === 'tool') {
      resources.setSelectedGraphToolIds(item.toolIds ?? (item.id ? [item.id] : []));
      resources.setToolDrawerSearch('');
    } else {
      resources.setSelectedGraphToolIds([]);
    }
    if (item.kind === 'memory') resources.setSelectedMemoryTypeTab('all');

    if (item.kind === 'task' || item.kind === 'approval') {
      updateWorkflowUrl({ nextTaskId: item.id });
    } else if (requestedTaskId) {
      updateWorkflowUrl({ nextTaskId: null });
    }
  }

  const focusSelectedTaskApprovalGate = () => {
    if (!selectedTask) {
      return;
    }

    setSelectedGraphApprovalTaskId(selectedTask.id);
    setSelectedGraphAgentId(null);
    setSelectedGraphToolId(null);
    setSelectedGraphToolNodeId(null);
    setSelectedGraphMemoryId(null);
    setSelectedGraphArtifactId(null);
    setSelectedGraphEdgeRef(null);
    updateWorkflowUrl({ nextTaskId: selectedTask.id });
  };
  const focusSelectedApprovalLinkedTask = () => {
    if (!selectedTask) {
      return;
    }

    setSelectedGraphApprovalTaskId(null);
    updateWorkflowUrl({ nextTaskId: selectedTask.id });
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (!selectedTask) {
          const fallbackTask = visibleTaskDefinitions[visibleTaskDefinitions.length - 1];
          if (fallbackTask) {
            setSelectedGraphApprovalTaskId(null);
            updateWorkflowUrl({ nextTaskId: fallbackTask.id });
          }
          return;
        }

        if (previousTask) {
          setSelectedGraphApprovalTaskId(null);
          updateWorkflowUrl({ nextTaskId: previousTask.id });
        }
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (!selectedTask) {
          const fallbackTask = visibleTaskDefinitions[0];
          if (fallbackTask) {
            setSelectedGraphApprovalTaskId(null);
            updateWorkflowUrl({ nextTaskId: fallbackTask.id });
          }
          return;
        }

        if (nextTask) {
          setSelectedGraphApprovalTaskId(null);
          updateWorkflowUrl({ nextTaskId: nextTask.id });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    nextTask,
    previousTask,
    selectedTask,
    setSelectedGraphApprovalTaskId,
    updateWorkflowUrl,
    visibleTaskDefinitions,
  ]);
  return {
    selectGraphItem,
    selectedGraphToolListOpen,
    agentMap,
    selectedTask,
    selectedTaskWasOpenedFromApproval,
    memoryMap,
    focusSelectedApprovalLinkedTask,
    focusSelectedTaskApprovalGate,
    selectedTaskAgent,
    workflowMemoryDefinitions,
    dependencyLinks,
    dependentLinks,
    dependencyTasks,
    previousTask,
    dependentTasks,
    nextTask,
    previousTaskLabel,
    nextTaskLabel,
    selectedTaskIndex,
    selectAdjacentTask,
    selectedGraphMemory,
    selectedGraphArtifact,
    workflowArtifactDefinitions,
    taskMap,
    selectedGraphTool,
  };
}

export type WorkflowSelectionModel = ReturnType<typeof useWorkflowSelection>;
