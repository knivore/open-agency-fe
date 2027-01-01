import { useMemo, useCallback } from 'react';
import { toast } from 'sonner';
import {
  validateWorkflowGraphDocument,
  validateWorkflowGraphConversionSafety,
  validateWorkflowResourceReferences,
  validateWorkflowRuntimeWarnings,
  workflowDraftIssuesToGraphValidationIssues,
  workflowGraphActionIds,
  workflowGraphToolbarActionsForCapabilities,
  workflowGraphBuiltInToolbarActions,
  workflowGraphNodeTypes,
  normalizeWorkflowGraphEdgeTypes,
  graphDocumentToWorkflowDefinition,
  addWorkflowTaskNodeToGraphDocument,
  addWorkflowTaskTemplateNodeToGraphDocument,
  addWorkflowAgentNodeToGraphDocument,
  addWorkflowToolNodeToGraphDocument,
  addWorkflowMemoryNodeToGraphDocument,
  addWorkflowArtifactNodeToGraphDocument,
  applyWorkflowGraphConnection,
  workflowGraphToolListSelectionId,
} from '@/lib/workflows/workflowGraphAdapter';
import type {
  GraphToolbarAction,
  GraphDocument,
  GraphEdge,
  GraphNode,
  GraphSelection,
} from '@/modules/react-flow-graph/types';
import {
  type GraphBuiltInToolbarActionId,
  graphBuiltInToolbarActionIds,
  type GraphNodeRendererProps,
} from '@/modules/react-flow-graph/GraphCanvas';
import {
  agenticTaskTemplate,
  type AgenticTaskTemplateId,
} from '@/lib/workflows/capabilityTaskTemplates';
import type { WorkflowGraphDocument } from './useWorkflowGraphDocument';
import type { GraphPreferences } from './useGraphPreferences';
import type { GraphNavigation } from './useGraphNavigation';
import { WorkflowGraphNodeCard } from './WorkflowGraphNodeCard';
import { workflowGraphRuntimeControlForNode } from './runtimeControls';
import { graphPositionsForDocument, layoutWorkflowExecutionPath } from './graphLayout';
import { readDataString, readDataStringArray } from './graphData';
import { workflowEdgeLabel } from './edgeLabels';

export function useGraphEditing(
  graph: WorkflowGraphDocument,
  preferences: GraphPreferences,
  navigation: GraphNavigation
) {
  const {
    displayDocument,
    heights,
    effectiveWorkflowCapabilityTags,
    relationshipHighlights,
    stableRuntimeEvents,
    activeDocument,
  } = graph;
  const {
    workflow,
    toolDefinitions,
    runtimeEvents,
    workflowValidationIssues,
    readOnly,
    onStartEditing,
    includeTools,
    includeMemories,
    onSaveWorkflow,
    saveWorkflowDisabled,
    onRunWorkflow,
    runWorkflowDisabled,
    graphDensity,
    runtimeControls,
    setGraphPositionState,
    onGraphChange,
    onValidationIssues,
    onWorkflowChange,
    onSelectTask,
    onSelectArtifact,
    onSelectAgent,
    onSelectEdge,
    onSelectTool,
    onSelectMemory,
    onSelectApproval,
    setGraphSelection,
    setIsRelationshipFocusActive,
    graphFocusNodeRevision,
  } = preferences;
  const { defaultGraphFocusNodeId } = navigation;

  const visibleValidationIssues = useMemo(
    () => [
      ...validateWorkflowGraphDocument(displayDocument),
      ...validateWorkflowGraphConversionSafety(displayDocument),
      ...validateWorkflowResourceReferences(workflow, displayDocument, { toolDefinitions }),
      ...validateWorkflowRuntimeWarnings(workflow, runtimeEvents),
      ...workflowDraftIssuesToGraphValidationIssues(
        displayDocument,
        workflow,
        workflowValidationIssues
      ),
    ],
    [displayDocument, runtimeEvents, toolDefinitions, workflow, workflowValidationIssues]
  );
  const toolbarActions = useMemo(() => {
    const actions: GraphToolbarAction[] = [];

    if (readOnly && onStartEditing) {
      actions.push({
        id: workflowGraphActionIds.edit,
        label: 'Edit Graph',
        description: 'Enter workflow edit mode to add tasks, agents, and graph connections.',
      });
    }

    actions.push({
      id: workflowGraphActionIds.arrange,
      label: 'Arrange',
      description:
        'Arrange every workflow node into readable tool, agent, execution, and resource lanes.',
      metadata: { fitViewAfterRun: true },
    });
    actions.push({
      id: workflowGraphActionIds.resetLayout,
      label: 'Reset positions',
      description: 'Discard manual positions and restore the semantic workflow lanes.',
      metadata: { fitViewAfterRun: true },
    });

    if (readOnly) {
      actions.push({
        id: workflowGraphActionIds.validate,
        label: 'Validate Workflow',
        description: 'Validate the workflow graph.',
      });
    } else {
      actions.push(
        ...workflowGraphToolbarActionsForCapabilities(effectiveWorkflowCapabilityTags).filter(
          (action) => {
            if (action.id === workflowGraphActionIds.addTool) {
              return includeTools;
            }

            if (action.id === workflowGraphActionIds.addMemory) {
              return includeMemories;
            }

            return true;
          }
        )
      );
    }

    if (onSaveWorkflow && !readOnly) {
      actions.push({
        id: workflowGraphActionIds.save,
        label: 'Save Workflow',
        description: 'Save workflow changes using the existing workflow save flow.',
        disabled: saveWorkflowDisabled,
      });
    }

    if (onRunWorkflow) {
      actions.push({
        id: workflowGraphActionIds.run,
        label: 'Run Workflow',
        description: 'Run the workflow using the existing workflow run flow.',
        disabled: runWorkflowDisabled,
      });
    }

    return actions;
  }, [
    onRunWorkflow,
    onSaveWorkflow,
    onStartEditing,
    includeMemories,
    includeTools,
    readOnly,
    runWorkflowDisabled,
    saveWorkflowDisabled,
    effectiveWorkflowCapabilityTags,
  ]);
  const builtInToolbarActions = useMemo<GraphBuiltInToolbarActionId[]>(
    () =>
      readOnly
        ? [graphBuiltInToolbarActionIds.fitView]
        : workflowGraphBuiltInToolbarActions.filter(
            (actionId) => actionId !== graphBuiltInToolbarActionIds.autoLayout
          ),
    [readOnly]
  );
  const renderWorkflowNode = useCallback(
    (props: GraphNodeRendererProps) => (
      <WorkflowGraphNodeCard
        {...props}
        density={graphDensity}
        relationshipHighlighted={relationshipHighlights.nodeIds.has(props.node.id)}
        runtimeControl={workflowGraphRuntimeControlForNode(
          props.node,
          runtimeControls,
          stableRuntimeEvents
        )}
        runtimeControls={runtimeControls}
      />
    ),
    [graphDensity, relationshipHighlights.nodeIds, runtimeControls, stableRuntimeEvents]
  );
  const nodeRenderers = useMemo(
    () => ({
      [workflowGraphNodeTypes.agent]: renderWorkflowNode,
      [workflowGraphNodeTypes.task]: renderWorkflowNode,
      [workflowGraphNodeTypes.tool]: renderWorkflowNode,
      [workflowGraphNodeTypes.memory]: renderWorkflowNode,
      [workflowGraphNodeTypes.artifact]: renderWorkflowNode,
      [workflowGraphNodeTypes.approval]: renderWorkflowNode,
      [workflowGraphNodeTypes.router]: renderWorkflowNode,
    }),
    [renderWorkflowNode]
  );

  const handleGraphChange = useCallback(
    (nextDocument: GraphDocument) => {
      const normalizedDocument = normalizeWorkflowGraphEdgeTypes(nextDocument);
      const conversionIssues = validateWorkflowGraphConversionSafety(normalizedDocument);
      const activeNodeIds = new Set(activeDocument.nodes.map((node) => node.id));
      const preservesNodeSet =
        normalizedDocument.nodes.length === activeDocument.nodes.length &&
        normalizedDocument.nodes.every((node) => activeNodeIds.has(node.id));
      if (preservesNodeSet) {
        setGraphPositionState({
          workflowId: workflow.id,
          positions: graphPositionsForDocument(normalizedDocument),
        });
      }
      onGraphChange?.(normalizedDocument);
      if (conversionIssues.some((issue) => issue.severity === 'error')) {
        onValidationIssues?.(conversionIssues);
        return;
      }

      onWorkflowChange?.(graphDocumentToWorkflowDefinition(normalizedDocument, workflow));
    },
    [
      activeDocument.nodes,
      onGraphChange,
      onValidationIssues,
      onWorkflowChange,
      workflow,
      setGraphPositionState,
    ]
  );

  const selectCreatedTaskOrArtifactNode = useCallback(
    (previousDocument: GraphDocument, nextDocument: GraphDocument) => {
      const previousNodeIds = new Set(previousDocument.nodes.map((node) => node.id));
      const createdNode = nextDocument.nodes.find((node) => !previousNodeIds.has(node.id));

      if (!createdNode) {
        return;
      }

      if (createdNode.type === workflowGraphNodeTypes.task) {
        const taskId = readDataString(createdNode, 'taskId');
        if (taskId) {
          onSelectTask?.(taskId);
        }
        return;
      }

      if (createdNode.type === workflowGraphNodeTypes.artifact) {
        const artifactId = readDataString(createdNode, 'artifactId');
        if (artifactId) {
          onSelectArtifact?.(artifactId);
        }
      }
    },
    [onSelectArtifact, onSelectTask]
  );

  const handleToolbarAction = useCallback(
    (action: GraphToolbarAction, nextDocument: GraphDocument) => {
      if (action.id === workflowGraphActionIds.edit) {
        onStartEditing?.();
      }

      if (action.id === workflowGraphActionIds.arrange) {
        return layoutWorkflowExecutionPath(nextDocument, graphDensity, heights);
      }

      if (action.id === workflowGraphActionIds.resetLayout) {
        setGraphPositionState({ workflowId: workflow.id, positions: {} });
        return layoutWorkflowExecutionPath(nextDocument, graphDensity, heights);
      }

      if (action.id === workflowGraphActionIds.addTask && !readOnly) {
        const updatedDocument = addWorkflowTaskNodeToGraphDocument(
          nextDocument,
          effectiveWorkflowCapabilityTags
        );
        selectCreatedTaskOrArtifactNode(nextDocument, updatedDocument);
        return updatedDocument;
      }

      if (action.id.startsWith(`${workflowGraphActionIds.addTaskTemplate}.`) && !readOnly) {
        const templateId =
          typeof action.metadata?.templateId === 'string' ? action.metadata.templateId : null;
        if (templateId && agenticTaskTemplate(templateId as AgenticTaskTemplateId)) {
          const updatedDocument = addWorkflowTaskTemplateNodeToGraphDocument(
            nextDocument,
            templateId as AgenticTaskTemplateId
          );
          selectCreatedTaskOrArtifactNode(nextDocument, updatedDocument);
          return updatedDocument;
        }
      }

      if (action.id === workflowGraphActionIds.addAgent && !readOnly) {
        return addWorkflowAgentNodeToGraphDocument(nextDocument);
      }

      if (action.id === workflowGraphActionIds.addTool && !readOnly) {
        return addWorkflowToolNodeToGraphDocument(nextDocument);
      }

      if (action.id === workflowGraphActionIds.addMemory && !readOnly) {
        return addWorkflowMemoryNodeToGraphDocument(nextDocument);
      }

      if (action.id === workflowGraphActionIds.addArtifact && !readOnly) {
        const updatedDocument = addWorkflowArtifactNodeToGraphDocument(nextDocument);
        selectCreatedTaskOrArtifactNode(nextDocument, updatedDocument);
        return updatedDocument;
      }

      if (action.id === workflowGraphActionIds.validate) {
        onValidationIssues?.([
          ...validateWorkflowGraphDocument(nextDocument),
          ...validateWorkflowGraphConversionSafety(nextDocument),
        ]);
      }

      if (action.id === workflowGraphActionIds.save) {
        onSaveWorkflow?.();
      }

      if (action.id === workflowGraphActionIds.run) {
        onRunWorkflow?.();
      }

      return nextDocument;
    },
    [
      effectiveWorkflowCapabilityTags,
      graphDensity,
      heights,
      onRunWorkflow,
      onSaveWorkflow,
      onStartEditing,
      onValidationIssues,
      readOnly,
      selectCreatedTaskOrArtifactNode,
      workflow.id,
      setGraphPositionState,
    ]
  );

  const handleConnect = useCallback(
    (edge: GraphEdge, nextDocument: GraphDocument) => {
      const result = applyWorkflowGraphConnection(nextDocument, edge);
      if (result.issues.length > 0) {
        onValidationIssues?.(result.issues);
        return false;
      }

      const previousEdgeIds = new Set(nextDocument.edges.map((candidate) => candidate.id));
      const createdEdge =
        result.document.edges.find((candidate) => !previousEdgeIds.has(candidate.id)) ??
        result.document.edges.find(
          (candidate) => candidate.source === edge.source && candidate.target === edge.target
        );
      if (createdEdge) {
        toast.success(`${workflowEdgeLabel(createdEdge)} created.`, { position: 'top-right' });
      }

      return result.document;
    },
    [onValidationIssues]
  );

  const handleNodeOpen = useCallback(
    (node: GraphNode) => {
      const taskId = readDataString(node, 'taskId');
      const agentId = readDataString(node, 'agentId');
      const toolId = readDataString(node, 'toolId');
      const toolIds = readDataStringArray(node, 'toolIds');
      const memoryId = readDataString(node, 'memoryId');
      const artifactId = readDataString(node, 'artifactId');

      if (node.type === workflowGraphNodeTypes.approval && taskId) {
        onSelectAgent?.(null);
        onSelectEdge?.(null);
        onSelectTool?.(null);
        onSelectMemory?.(null);
        onSelectArtifact?.(null);
        onSelectApproval?.(taskId);
        return;
      }

      if (taskId) {
        onSelectEdge?.(null);
        onSelectTool?.(null);
        onSelectMemory?.(null);
        onSelectArtifact?.(null);
        onSelectTask?.(taskId);
        return;
      }

      if (node.type === workflowGraphNodeTypes.tool) {
        onSelectAgent?.(null);
        onSelectEdge?.(null);
        onSelectTask?.(null);
        onSelectMemory?.(null);
        onSelectArtifact?.(null);
        onSelectTool?.(toolId ?? workflowGraphToolListSelectionId, toolIds, node.id);
        return;
      }

      if (agentId) {
        onSelectEdge?.(null);
        onSelectTool?.(null);
        onSelectMemory?.(null);
        onSelectArtifact?.(null);
        onSelectAgent?.(agentId);
        return;
      }

      if (memoryId) {
        onSelectAgent?.(null);
        onSelectEdge?.(null);
        onSelectTask?.(null);
        onSelectTool?.(null);
        onSelectArtifact?.(null);
        onSelectMemory?.(memoryId);
        return;
      }

      if (artifactId) {
        onSelectAgent?.(null);
        onSelectEdge?.(null);
        onSelectTask?.(null);
        onSelectTool?.(null);
        onSelectMemory?.(null);
        onSelectArtifact?.(artifactId);
      }
    },
    [
      onSelectAgent,
      onSelectApproval,
      onSelectArtifact,
      onSelectEdge,
      onSelectMemory,
      onSelectTask,
      onSelectTool,
    ]
  );

  const handleNodeRemove = useCallback((node: GraphNode, nextDocument: GraphDocument) => {
    const nodeIdsToRemove = new Set<string>([node.id]);

    nextDocument.nodes.forEach((candidate) => {
      if (candidate.metadata?.derivedFrom === node.id) {
        nodeIdsToRemove.add(candidate.id);
      }
    });

    const approvalTaskNodeId =
      node.type === workflowGraphNodeTypes.approval &&
      typeof node.metadata?.derivedFrom === 'string'
        ? node.metadata.derivedFrom
        : null;

    return {
      ...nextDocument,
      nodes: nextDocument.nodes.flatMap((candidate) => {
        if (nodeIdsToRemove.has(candidate.id)) {
          return [];
        }

        if (approvalTaskNodeId && candidate.id === approvalTaskNodeId) {
          return [
            {
              ...candidate,
              data: {
                ...(candidate.data ?? {}),
                humanApprovalRequired: false,
              },
            },
          ];
        }

        return [candidate];
      }),
      edges: nextDocument.edges.filter(
        (edge) => !nodeIdsToRemove.has(edge.source) && !nodeIdsToRemove.has(edge.target)
      ),
    };
  }, []);

  const handleEdgeOpen = useCallback(
    (edge: GraphEdge) => {
      onSelectEdge?.(edge);
    },
    [onSelectEdge]
  );
  const handleSelectionChange = useCallback(
    (selection: GraphSelection) => {
      setGraphSelection(selection);
      const selectedNodeId = selection.nodeIds[0] ?? null;
      setIsRelationshipFocusActive(
        selection.edgeIds.length > 0 ||
          graphFocusNodeRevision > 0 ||
          Boolean(selectedNodeId && selectedNodeId !== defaultGraphFocusNodeId)
      );
    },
    [
      defaultGraphFocusNodeId,
      graphFocusNodeRevision,
      setGraphSelection,
      setIsRelationshipFocusActive,
    ]
  );
  return {
    nodeRenderers,
    toolbarActions,
    builtInToolbarActions,
    visibleValidationIssues,
    handleGraphChange,
    handleSelectionChange,
    handleNodeOpen,
    handleEdgeOpen,
    handleNodeRemove,
    handleConnect,
    handleToolbarAction,
  };
}
