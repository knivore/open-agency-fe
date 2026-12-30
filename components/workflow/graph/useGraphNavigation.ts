import { useMemo, useCallback } from 'react';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import type { GraphPreferences } from './useGraphPreferences';
import type { WorkflowGraphDocument } from './useWorkflowGraphDocument';
import { workflowEntrypointTaskId } from './graphLayout';
import { readDataString } from './graphData';

export function useGraphNavigation(preferences: GraphPreferences, graph: WorkflowGraphDocument) {
  const {
    workflow,
    graphJumpNodeId,
    setGraphFocusNodeId,
    setGraphFocusNodeRevision,
    graphSelection,
  } = preferences;
  const { canvasDocument } = graph;

  const entrypointTaskId = workflowEntrypointTaskId(workflow);
  const defaultGraphFocusNodeId = useMemo(() => {
    const entrypointNode = entrypointTaskId
      ? canvasDocument.nodes.find(
          (node) =>
            node.type === workflowGraphNodeTypes.task &&
            readDataString(node, 'taskId') === entrypointTaskId
        )
      : null;

    // A readable first node is a better starting point than a compressed, cropped overview.
    return (
      entrypointNode?.id ??
      canvasDocument.nodes.find((node) => node.type === workflowGraphNodeTypes.task)?.id ??
      null
    );
  }, [canvasDocument.nodes, entrypointTaskId]);
  const graphJumpNodes = useMemo(() => {
    const typeOrder = new Map<string, number>([
      [workflowGraphNodeTypes.task, 0],
      [workflowGraphNodeTypes.approval, 1],
      [workflowGraphNodeTypes.agent, 2],
      [workflowGraphNodeTypes.tool, 3],
      [workflowGraphNodeTypes.memory, 4],
      [workflowGraphNodeTypes.artifact, 5],
    ]);

    return [...canvasDocument.nodes].sort((left, right) => {
      const leftTypeOrder = typeOrder.get(left.type) ?? 99;
      const rightTypeOrder = typeOrder.get(right.type) ?? 99;

      if (leftTypeOrder !== rightTypeOrder) {
        return leftTypeOrder - rightTypeOrder;
      }

      return left.label.localeCompare(right.label);
    });
  }, [canvasDocument.nodes]);
  const selectedGraphJumpNodeId = graphJumpNodes.some((node) => node.id === graphJumpNodeId)
    ? graphJumpNodeId
    : '';
  const handleGraphNodeJump = useCallback(
    (nodeId: string) => {
      if (!nodeId) {
        return;
      }

      setGraphFocusNodeId(nodeId);
      setGraphFocusNodeRevision((revision) => revision + 1);
    },
    [setGraphFocusNodeId, setGraphFocusNodeRevision]
  );
  const selectedGraphNodeId = graphSelection.nodeIds[0] ?? null;
  const previousConnectedNodeId = selectedGraphNodeId
    ? (canvasDocument.edges.find((edge) => edge.target === selectedGraphNodeId)?.source ?? null)
    : null;
  const nextConnectedNodeId = selectedGraphNodeId
    ? (canvasDocument.edges.find((edge) => edge.source === selectedGraphNodeId)?.target ?? null)
    : null;
  return {
    defaultGraphFocusNodeId,
    handleGraphNodeJump,
    graphJumpNodes,
    selectedGraphJumpNodeId,
    previousConnectedNodeId,
    nextConnectedNodeId,
  };
}

export type GraphNavigation = ReturnType<typeof useGraphNavigation>;
