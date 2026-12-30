import { toast } from 'sonner';
import type { WorkflowDefinition } from '@/types/workflows';
import { readWorkflowCapabilityTags } from '@/lib/workflows/capabilities';
import { createWorkflowChangeSummary } from '@/lib/workflows/workflowChangeSummary';
import {
  workflowDefinitionToGraphDocument,
  validateWorkflowResourceReferences,
  validateWorkflowRuntimeWarnings,
  workflowGraphNodeTypes,
  workflowGraphEdgeTypes,
} from '@/lib/workflows/workflowGraphAdapter';
import type { AgentDefinition } from '@/types/agents';
import { downloadWorkflowExportPackage } from '@/lib/workflows/workflowExport';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowSelectionModel } from './useWorkflowSelection';
import { workflowGraphReviewNotesFor, workflowGraphReviewNoteKey } from './reviewNotes';
import { withoutAgentToolRuntimeConfig } from './toolParameters';
import { readGraphEdgeDataString, readGraphEdgeDataStringArray } from './graphEvents';

export function buildEditorGraph(
  draft: WorkflowDraftStateModel,
  workflow: WorkflowDefinition,
  preview: WorkflowPreviewModel,
  resources: WorkflowResourcesModel,
  selection: WorkflowSelectionModel
) {
  const {
    workflowPreview,
    isEditing,
    workflowMetadata,
    updateAgentDefinition,
    visibleAgentDefinitions,
    visibleTaskDefinitions,
    upsertToolDefinition,
    selectedGraphAgent,
  } = draft;
  const { assignableToolDefinitions, behaviorProfiles, workflowGraphRuntimeEvents, toolMap } =
    preview;
  const { selectedGraphToolNodeId, selectedGraphEdgeRef, workflowId } = resources;
  const { selectedGraphToolListOpen, agentMap, selectedTask, selectedTaskWasOpenedFromApproval } =
    selection;

  const resolvedWorkflowPreview = workflowPreview ?? workflow;
  const effectiveWorkflowCapabilityTags = isEditing
    ? readWorkflowCapabilityTags(workflowMetadata)
    : readWorkflowCapabilityTags(workflow?.metadata);
  const draftChangeSummary = createWorkflowChangeSummary(workflow, resolvedWorkflowPreview);
  const workflowGraphDocument = workflowDefinitionToGraphDocument(resolvedWorkflowPreview, {
    includeAgents: true,
    includeTools: true,
    includeMemories: true,
    toolDefinitions: assignableToolDefinitions,
    modelProfiles: behaviorProfiles,
  });
  const workflowGraphReviewNotes = workflowGraphReviewNotesFor(resolvedWorkflowPreview);
  const workflowGraphReviewNoteByKey = new Map(
    workflowGraphReviewNotes.map((note) => [
      workflowGraphReviewNoteKey({ type: note.target_type, id: note.target_id }),
      note,
    ])
  );
  const workflowInlineWarningIssues = [
    ...validateWorkflowResourceReferences(resolvedWorkflowPreview, workflowGraphDocument, {
      toolDefinitions: assignableToolDefinitions,
    }),
    ...validateWorkflowRuntimeWarnings(resolvedWorkflowPreview, workflowGraphRuntimeEvents),
  ];
  const selectedGraphToolNode = (() => {
    const directNode = selectedGraphToolNodeId
      ? (workflowGraphDocument.nodes.find((node) => node.id === selectedGraphToolNodeId) ?? null)
      : null;
    if (directNode) {
      return directNode;
    }

    if (selectedGraphToolListOpen) {
      return (
        workflowGraphDocument.nodes
          .filter((node) => node.type === workflowGraphNodeTypes.tool)
          .at(-1) ?? null
      );
    }

    return null;
  })();
  const selectedGraphToolNodeAgentId = selectedGraphToolNode
    ? (() => {
        const edge = workflowGraphDocument.edges.find(
          (candidate) =>
            candidate.type === workflowGraphEdgeTypes.tool &&
            candidate.source === selectedGraphToolNode.id
        );
        const edgeAgentId = typeof edge?.data?.agentId === 'string' ? edge.data.agentId : undefined;
        if (edgeAgentId) {
          return edgeAgentId;
        }

        const targetNode = edge
          ? workflowGraphDocument.nodes.find((node) => node.id === edge.target)
          : null;
        return typeof targetNode?.data?.agentId === 'string' ? targetNode.data.agentId : null;
      })()
    : null;
  const selectedGraphToolNodeAgent = selectedGraphToolNodeAgentId
    ? (agentMap.get(selectedGraphToolNodeAgentId) ?? null)
    : null;
  const workflowHasToolReference = (
    definition: WorkflowDefinition | null | undefined,
    toolId: string
  ) =>
    Boolean(
      (definition?.agent_definitions ?? []).some((agent) =>
        (agent.tool_ids ?? agent.toolIds ?? []).includes(toolId)
      ) ||
      (definition?.task_definitions ?? []).some((task) => (task.tool_ids ?? []).includes(toolId))
    );
  const clearUnusedToolConnectorBindings = (
    definition: WorkflowDefinition,
    toolIds: string[]
  ): WorkflowDefinition => {
    const unusedToolIds = toolIds.filter((toolId) => !workflowHasToolReference(definition, toolId));
    if (unusedToolIds.length === 0) {
      return definition;
    }

    return {
      ...definition,
      tool_definitions: (definition.tool_definitions ?? []).map((tool) =>
        unusedToolIds.includes(tool.id)
          ? {
              ...tool,
              security: {
                ...(tool.security ?? {}),
                connector_bindings: [],
              },
            }
          : tool
      ),
    };
  };
  const clearToolConnectorBinding = (
    definition: WorkflowDefinition,
    toolId: string
  ): WorkflowDefinition => ({
    ...definition,
    tool_definitions: (definition.tool_definitions ?? []).map((tool) =>
      tool.id === toolId
        ? {
            ...tool,
            security: {
              ...(tool.security ?? {}),
              connector_bindings: [],
            },
          }
        : tool
    ),
  });
  const revokeAgentToolAccess = (agent: AgentDefinition, agentIndex: number, toolId: string) => {
    const currentToolIds = agent.tool_ids ?? agent.toolIds ?? [];
    if (!currentToolIds.includes(toolId)) {
      return;
    }

    updateAgentDefinition(agentIndex, {
      tool_ids: currentToolIds.filter((candidateId) => candidateId !== toolId),
      metadata: withoutAgentToolRuntimeConfig(agent, [toolId]).metadata,
    });

    if (
      !visibleAgentDefinitions.some((candidate, candidateIndex) =>
        candidateIndex === agentIndex
          ? false
          : (candidate.tool_ids ?? candidate.toolIds ?? []).includes(toolId)
      ) &&
      !visibleTaskDefinitions.some((task) => (task.tool_ids ?? []).includes(toolId))
    ) {
      const existingTool = toolMap.get(toolId);
      if (!existingTool) {
        return;
      }
      upsertToolDefinition({
        ...existingTool,
        security: {
          ...(existingTool.security ?? {}),
          connector_bindings: [],
        },
      });
    }
  };
  const handleExportWorkflow = () => {
    const downloaded = downloadWorkflowExportPackage(resolvedWorkflowPreview, {
      availableModelProfiles: behaviorProfiles,
      availableTools: assignableToolDefinitions,
    });

    if (downloaded) {
      toast.success('Workflow package exported.');
    } else {
      toast.error('Workflow export is unavailable in this environment.');
    }
  };
  const selectedGraphEdge =
    selectedGraphEdgeRef &&
    (workflowGraphDocument.edges.find((edge) => edge.id === selectedGraphEdgeRef.id) ??
      (selectedGraphEdgeRef.sourceTaskId && selectedGraphEdgeRef.targetTaskId
        ? workflowGraphDocument.edges.find(
            (edge) =>
              readGraphEdgeDataString(edge, 'sourceTaskId') === selectedGraphEdgeRef.sourceTaskId &&
              readGraphEdgeDataString(edge, 'targetTaskId') === selectedGraphEdgeRef.targetTaskId
          )
        : undefined) ??
      workflowGraphDocument.edges.find(
        (edge) =>
          edge.type === workflowGraphEdgeTypes.assignment &&
          readGraphEdgeDataString(edge, 'taskId') === selectedGraphEdgeRef.taskId
      ) ??
      workflowGraphDocument.edges.find(
        (edge) =>
          edge.type === workflowGraphEdgeTypes.tool &&
          readGraphEdgeDataString(edge, 'agentId') === selectedGraphEdgeRef.agentId &&
          (selectedGraphEdgeRef.toolIds.length > 0
            ? readGraphEdgeDataStringArray(edge, 'toolIds').some((toolId) =>
                selectedGraphEdgeRef.toolIds.includes(toolId)
              )
            : readGraphEdgeDataString(edge, 'toolId') === selectedGraphEdgeRef.toolId)
      ) ??
      workflowGraphDocument.edges.find(
        (edge) =>
          edge.type === workflowGraphEdgeTypes.memory &&
          readGraphEdgeDataString(edge, 'memoryId') === selectedGraphEdgeRef.memoryId &&
          (readGraphEdgeDataString(edge, 'agentId') === selectedGraphEdgeRef.agentId ||
            readGraphEdgeDataString(edge, 'taskId') === selectedGraphEdgeRef.taskId)
      ));
  const selectedTaskGraphNodeId = selectedTask
    ? workflowGraphDocument.nodes.find(
        (node) =>
          node.data?.taskId === selectedTask.id &&
          (!selectedTaskWasOpenedFromApproval || node.type === workflowGraphNodeTypes.approval)
      )?.id
    : null;
  const selectedGraphAgentNodeId = selectedGraphAgent
    ? workflowGraphDocument.nodes.find((node) => node.data?.agentId === selectedGraphAgent.id)?.id
    : null;
  const selectedTaskRuntimeEvent = selectedTaskGraphNodeId
    ? [...workflowGraphRuntimeEvents]
        .reverse()
        .find((event) => event.nodeId === selectedTaskGraphNodeId)
    : null;
  const selectedGraphAgentRuntimeEvent = selectedGraphAgentNodeId
    ? [...workflowGraphRuntimeEvents]
        .reverse()
        .find((event) => event.nodeId === selectedGraphAgentNodeId)
    : null;
  const selectedGraphEdgeRuntimeEvent = selectedGraphEdge
    ? [...workflowGraphRuntimeEvents]
        .reverse()
        .find((event) => event.edgeId === selectedGraphEdge.id)
    : null;
  const workflowDocumentOptions = [
    {
      id: workflowId,
      label: `${resolvedWorkflowPreview.name || workflowId} (${workflowId})`,
    },
  ];
  const workflowAgentOptions = visibleAgentDefinitions.map((agent) => ({
    id: agent.id,
    label: agent.name ? `${agent.name} (${agent.id})` : agent.id,
  }));
  const workflowTaskOptions = (resolvedWorkflowPreview.task_definitions ?? []).map((task) => ({
    id: task.id,
    label: task.name ? `${task.name} (${task.id})` : task.id,
  }));
  return {
    resolvedWorkflowPreview,
    workflowInlineWarningIssues,
    workflowGraphReviewNotes,
    workflowGraphReviewNoteByKey,
    workflowGraphDocument,
    effectiveWorkflowCapabilityTags,
    selectedTaskRuntimeEvent,
    selectedGraphAgentRuntimeEvent,
    selectedGraphToolNode,
    selectedGraphToolNodeAgentId,
    clearToolConnectorBinding,
    clearUnusedToolConnectorBindings,
    revokeAgentToolAccess,
    selectedGraphToolNodeAgent,
    workflowDocumentOptions,
    selectedGraphEdge,
    selectedGraphEdgeRuntimeEvent,
    workflowAgentOptions,
    workflowTaskOptions,
    draftChangeSummary,
    handleExportWorkflow,
  };
}

export type EditorGraphModel = ReturnType<typeof buildEditorGraph>;
