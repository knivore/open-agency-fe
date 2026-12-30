import type { GraphDocument, GraphPosition } from '@/modules/react-flow-graph/types';
import {
  workflowGraphNodeTypes,
  workflowGraphEdgeTypes,
} from '@/lib/workflows/workflowGraphAdapter';
import type { WorkflowDefinition } from '@/types/workflows';
import type { WorkflowGraphDensity } from './graphPreferences';
import { readDataString } from './graphData';

export function layoutWorkflowExecutionPath<TDocument extends GraphDocument>(
  document: TDocument,
  density: WorkflowGraphDensity = 'clean'
): TDocument {
  const executionNodeTypes = new Set<string>([
    workflowGraphNodeTypes.task,
    workflowGraphNodeTypes.router,
    workflowGraphNodeTypes.approval,
    workflowGraphNodeTypes.artifact,
  ]);
  const executionNodes = document.nodes.filter((node) => executionNodeTypes.has(node.type));
  const executionNodeIds = new Set(executionNodes.map((node) => node.id));
  const agentNodes = document.nodes.filter((node) => node.type === workflowGraphNodeTypes.agent);
  const toolNodes = document.nodes.filter((node) => node.type === workflowGraphNodeTypes.tool);
  const resourceNodes = document.nodes.filter(
    (node) =>
      !executionNodeTypes.has(node.type) &&
      node.type !== workflowGraphNodeTypes.agent &&
      node.type !== workflowGraphNodeTypes.tool
  );
  const incomingCount = new Map(executionNodes.map((node) => [node.id, 0]));
  const outgoing = new Map(executionNodes.map((node) => [node.id, [] as string[]]));
  const levels = new Map(executionNodes.map((node) => [node.id, 0]));

  document.edges.forEach((edge) => {
    if (!executionNodeIds.has(edge.source) || !executionNodeIds.has(edge.target)) {
      return;
    }
    outgoing.get(edge.source)?.push(edge.target);
    incomingCount.set(edge.target, (incomingCount.get(edge.target) ?? 0) + 1);
  });

  const queue = executionNodes
    .filter((node) => (incomingCount.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  const visited = new Set<string>();

  while (queue.length > 0) {
    const nodeId = queue.shift();
    if (!nodeId || visited.has(nodeId)) {
      continue;
    }
    visited.add(nodeId);
    const nextLevel = (levels.get(nodeId) ?? 0) + 1;

    outgoing.get(nodeId)?.forEach((targetId) => {
      levels.set(targetId, Math.max(levels.get(targetId) ?? 0, nextLevel));
      const nextIncomingCount = (incomingCount.get(targetId) ?? 1) - 1;
      incomingCount.set(targetId, nextIncomingCount);
      if (nextIncomingCount === 0) {
        queue.push(targetId);
      }
    });
  }

  const highestResolvedLevel = Math.max(0, ...levels.values());
  executionNodes.forEach((node, index) => {
    if (!visited.has(node.id)) {
      levels.set(node.id, highestResolvedLevel + 1 + index);
    }
  });

  const nodesByLevel = new Map<number, string[]>();
  executionNodes.forEach((node) => {
    const level = levels.get(node.id) ?? 0;
    nodesByLevel.set(level, [...(nodesByLevel.get(level) ?? []), node.id]);
  });
  const maxRows = Math.max(1, ...Array.from(nodesByLevel.values(), (nodes) => nodes.length));
  const laneColumns = density === 'detailed' ? 3 : 4;
  // Detailed cards expose substantially more content, so their lanes need enough room
  // for the measured card bounds and a clear connector channel between neighboring nodes.
  const horizontalGap = density === 'detailed' ? 580 : 420;
  const laneVerticalGap = density === 'detailed' ? 400 : 200;
  const branchVerticalGap = density === 'detailed' ? 440 : 220;
  const toolRows = Math.ceil(toolNodes.length / laneColumns);
  const agentRows = Math.ceil(agentNodes.length / laneColumns);
  const agentTop = 96 + toolRows * laneVerticalGap + (toolNodes.length > 0 ? 120 : 0);
  const executionTop = agentTop + agentRows * laneVerticalGap + (agentNodes.length > 0 ? 120 : 0);
  const executionCenter = executionTop + ((maxRows - 1) * branchVerticalGap) / 2;
  const resourceTop = executionTop + maxRows * branchVerticalGap + 180;
  const agentIndexById = new Map(agentNodes.map((node, index) => [node.id, index]));
  const agentIndexByDefinitionId = new Map(
    agentNodes.map((node, index) => [readDataString(node, 'agentId') || node.id, index])
  );
  const agentDefinitionIdByNodeId = new Map(
    agentNodes.map((node) => [node.id, readDataString(node, 'agentId') ?? node.id])
  );
  const linkedAgentIdByToolNodeId = new Map(
    document.edges.flatMap((edge) =>
      edge.type === workflowGraphEdgeTypes.tool
        ? [[edge.source, agentDefinitionIdByNodeId.get(edge.target) ?? null]]
        : []
    )
  );
  const toolIndexById = new Map(toolNodes.map((node, index) => [node.id, index]));
  const resourceIndexById = new Map(resourceNodes.map((node, index) => [node.id, index]));

  return {
    ...document,
    nodes: document.nodes.map((node) => {
      const agentIndex = agentIndexById.get(node.id);
      if (agentIndex !== undefined) {
        return {
          ...node,
          position: {
            x: 96 + (agentIndex % laneColumns) * horizontalGap,
            y: agentTop + Math.floor(agentIndex / laneColumns) * laneVerticalGap,
          },
        };
      }

      const toolIndex = toolIndexById.get(node.id);
      if (toolIndex !== undefined) {
        const linkedAgentIndex = agentIndexByDefinitionId.get(
          readDataString(node, 'agentId') ?? linkedAgentIdByToolNodeId.get(node.id) ?? ''
        );
        const laneIndex = linkedAgentIndex ?? toolIndex;
        return {
          ...node,
          position: {
            // Tool access flows downward into the linked agent, keeping these relationship lines short.
            x: 96 + (laneIndex % laneColumns) * horizontalGap,
            y: 96 + Math.floor(laneIndex / laneColumns) * laneVerticalGap,
          },
        };
      }

      const resourceIndex = resourceIndexById.get(node.id);
      if (resourceIndex !== undefined) {
        return {
          ...node,
          position: {
            x: 96 + (resourceIndex % laneColumns) * horizontalGap,
            y: resourceTop + Math.floor(resourceIndex / laneColumns) * laneVerticalGap,
          },
        };
      }

      const level = levels.get(node.id) ?? 0;
      const levelNodes = nodesByLevel.get(level) ?? [node.id];
      const row = Math.max(0, levelNodes.indexOf(node.id));
      const centeredRow = row - (levelNodes.length - 1) / 2;

      return {
        ...node,
        position: {
          x: 96 + level * horizontalGap,
          y: executionCenter + centeredRow * branchVerticalGap,
        },
      };
    }),
  };
}

export function graphPositionsForDocument(document: GraphDocument) {
  return Object.fromEntries(
    document.nodes.flatMap((node) => (node.position ? [[node.id, node.position]] : []))
  ) as Record<string, GraphPosition>;
}

export function workflowEntrypointTaskId(workflow: WorkflowDefinition) {
  const entrypoint = workflow.entrypoint?.trim();
  if (!entrypoint) {
    return null;
  }

  const referencedNode = workflow.nodes?.find((node) => node.id === entrypoint);
  if (referencedNode?.task_id) {
    return referencedNode.task_id;
  }

  return entrypoint.startsWith('node-') ? entrypoint.slice('node-'.length) : entrypoint;
}
