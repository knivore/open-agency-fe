import type {
  GraphEdge,
  GraphDocument,
  GraphSelection,
  GraphNode,
} from '@/modules/react-flow-graph/types';
import {
  workflowGraphEdgeTypes,
  workflowGraphNodeTypes,
} from '@/lib/workflows/workflowGraphAdapter';
import { readEdgeDataString, readDataString } from './graphData';

export type WorkflowRelationshipKind =
  | 'execution'
  | 'agents'
  | 'tools'
  | 'memory'
  | 'approvals'
  | 'failureRoutes';

export const workflowRelationshipOptions: Array<{
  kind: WorkflowRelationshipKind;
  label: string;
  description: string;
}> = [
  { kind: 'execution', label: 'Execution', description: 'Task dependencies and data flow' },
  { kind: 'agents', label: 'Agents', description: 'Agent assignments' },
  { kind: 'tools', label: 'Tools', description: 'Tool access' },
  { kind: 'memory', label: 'Memory', description: 'Memory access' },
  { kind: 'approvals', label: 'Approvals', description: 'Human approval gates' },
  { kind: 'failureRoutes', label: 'Failure routes', description: 'Conditional and failure paths' },
];

export function workflowRelationshipKind(edge: GraphEdge): WorkflowRelationshipKind {
  const edgeType = readEdgeDataString(edge, 'edgeType');

  if (edge.type === workflowGraphEdgeTypes.assignment) return 'agents';
  if (edge.type === workflowGraphEdgeTypes.tool) return 'tools';
  if (edge.type === workflowGraphEdgeTypes.memory) return 'memory';
  if (edge.type === workflowGraphEdgeTypes.approval) return 'approvals';
  if (
    edge.type === workflowGraphEdgeTypes.condition ||
    edgeType === 'conditional' ||
    edgeType === 'failure'
  ) {
    return 'failureRoutes';
  }

  return 'execution';
}

export function workflowRelationshipHighlights(document: GraphDocument, selection: GraphSelection) {
  const selectedNodeIds = new Set(selection.nodeIds);
  const selectedEdgeIds = new Set(selection.edgeIds);
  const highlightedNodeIds = new Set<string>();
  const highlightedEdgeIds = new Set<string>();

  if (selectedNodeIds.size === 0 && selectedEdgeIds.size === 0) {
    return { nodeIds: highlightedNodeIds, edgeIds: highlightedEdgeIds };
  }

  document.edges.forEach((edge) => {
    const edgeIsSelected = selectedEdgeIds.has(edge.id);
    const edgeTouchesSelectedNode =
      selectedNodeIds.has(edge.source) || selectedNodeIds.has(edge.target);

    if (!edgeIsSelected && !edgeTouchesSelectedNode) {
      return;
    }

    highlightedEdgeIds.add(edge.id);
    highlightedNodeIds.add(edge.source);
    highlightedNodeIds.add(edge.target);
  });

  selectedNodeIds.forEach((nodeId) => highlightedNodeIds.add(nodeId));

  const taskNodeByTaskId = new Map<string, GraphNode>();
  document.nodes.forEach((node) => {
    if (node.type !== workflowGraphNodeTypes.task) {
      return;
    }

    const taskId = readDataString(node, 'taskId');
    if (taskId) {
      taskNodeByTaskId.set(taskId, node);
    }
  });

  const selectedTaskNodeIds = new Set<string>();
  const selectedApprovalNodeIds = new Set<string>();

  document.nodes.forEach((node) => {
    if (!selectedNodeIds.has(node.id)) {
      return;
    }

    if (node.type === workflowGraphNodeTypes.task) {
      selectedTaskNodeIds.add(node.id);
    }

    if (node.type === workflowGraphNodeTypes.approval) {
      selectedApprovalNodeIds.add(node.id);
    }
  });

  document.edges.forEach((edge) => {
    if (!selectedEdgeIds.has(edge.id) || edge.type !== workflowGraphEdgeTypes.approval) {
      return;
    }

    highlightedEdgeIds.add(edge.id);
    highlightedNodeIds.add(edge.source);
    highlightedNodeIds.add(edge.target);
    if (
      document.nodes.find((node) => node.id === edge.source)?.type === workflowGraphNodeTypes.task
    ) {
      selectedTaskNodeIds.add(edge.source);
    }
    if (
      document.nodes.find((node) => node.id === edge.target)?.type === workflowGraphNodeTypes.task
    ) {
      selectedTaskNodeIds.add(edge.target);
    }
    if (
      document.nodes.find((node) => node.id === edge.source)?.type ===
      workflowGraphNodeTypes.approval
    ) {
      selectedApprovalNodeIds.add(edge.source);
    }
    if (
      document.nodes.find((node) => node.id === edge.target)?.type ===
      workflowGraphNodeTypes.approval
    ) {
      selectedApprovalNodeIds.add(edge.target);
    }
  });

  document.nodes.forEach((approvalNode) => {
    if (approvalNode.type !== workflowGraphNodeTypes.approval) {
      return;
    }

    const taskNodeId =
      typeof approvalNode.metadata?.derivedFrom === 'string'
        ? approvalNode.metadata.derivedFrom
        : null;
    const taskId = readDataString(approvalNode, 'taskId');
    const fallbackTaskNodeId = taskId ? taskNodeByTaskId.get(taskId)?.id : null;
    const linkedTaskNodeId = taskNodeId ?? fallbackTaskNodeId;
    const relationshipIsActive =
      selectedApprovalNodeIds.has(approvalNode.id) ||
      Boolean(linkedTaskNodeId && selectedTaskNodeIds.has(linkedTaskNodeId));

    if (!relationshipIsActive) {
      return;
    }

    highlightedNodeIds.add(approvalNode.id);
    if (linkedTaskNodeId) {
      highlightedNodeIds.add(linkedTaskNodeId);
    }

    document.edges.forEach((edge) => {
      if (edge.type !== workflowGraphEdgeTypes.approval) {
        return;
      }

      const edgeTaskId = readEdgeDataString(edge, 'taskId');
      const edgeMatchesApprovalNode =
        edge.source === approvalNode.id || edge.target === approvalNode.id;
      const edgeMatchesTaskNode =
        Boolean(
          linkedTaskNodeId && (edge.source === linkedTaskNodeId || edge.target === linkedTaskNodeId)
        ) || Boolean(taskId && edgeTaskId === taskId);

      if (edgeMatchesApprovalNode || edgeMatchesTaskNode) {
        highlightedEdgeIds.add(edge.id);
      }
    });
  });

  return { nodeIds: highlightedNodeIds, edgeIds: highlightedEdgeIds };
}

export interface WorkflowRelationshipSummary {
  label: string;
  items: string[];
}

function formatRelationshipCount(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function workflowSelectedRelationshipSummary(
  document: GraphDocument,
  selection: GraphSelection
): WorkflowRelationshipSummary | null {
  const selectedNodeId = selection.nodeIds[0] ?? null;
  const selectedEdgeId = selection.edgeIds[0] ?? null;
  const selectedNode = selectedNodeId
    ? document.nodes.find((node) => node.id === selectedNodeId)
    : null;
  const selectedEdge = selectedEdgeId
    ? document.edges.find((edge) => edge.id === selectedEdgeId)
    : null;

  if (!selectedNode && !selectedEdge) {
    return null;
  }

  const selectedNodeIds = new Set(selection.nodeIds);
  const selectedEdgeIds = new Set(selection.edgeIds);
  const relatedEdges = document.edges.filter(
    (edge) =>
      selectedEdgeIds.has(edge.id) ||
      selectedNodeIds.has(edge.source) ||
      selectedNodeIds.has(edge.target)
  );
  const relatedNodeIds = new Set<string>();

  relatedEdges.forEach((edge) => {
    relatedNodeIds.add(edge.source);
    relatedNodeIds.add(edge.target);
  });
  selectedNodeIds.forEach((nodeId) => relatedNodeIds.add(nodeId));

  const relatedNodes = document.nodes.filter((node) => relatedNodeIds.has(node.id));
  const incoming = selectedNodeId
    ? relatedEdges.filter((edge) => edge.target === selectedNodeId).length
    : 0;
  const outgoing = selectedNodeId
    ? relatedEdges.filter((edge) => edge.source === selectedNodeId).length
    : 0;
  const agents = relatedNodes.filter((node) => node.type === workflowGraphNodeTypes.agent).length;
  const tools = relatedNodes.filter((node) => node.type === workflowGraphNodeTypes.tool).length;
  const memories = relatedNodes.filter(
    (node) => node.type === workflowGraphNodeTypes.memory
  ).length;
  const approvals = relatedNodes.filter(
    (node) => node.type === workflowGraphNodeTypes.approval
  ).length;
  const tasks = relatedNodes.filter((node) => node.type === workflowGraphNodeTypes.task).length;
  const items = [
    incoming > 0 ? formatRelationshipCount(incoming, 'upstream') : null,
    outgoing > 0 ? formatRelationshipCount(outgoing, 'downstream') : null,
    agents > 0 ? formatRelationshipCount(agents, 'agent') : null,
    tasks > 0 && selectedNode?.type !== workflowGraphNodeTypes.task
      ? formatRelationshipCount(tasks, 'task')
      : null,
    tools > 0 ? formatRelationshipCount(tools, 'tool') : null,
    memories > 0 ? formatRelationshipCount(memories, 'memory', 'memory links') : null,
    approvals > 0 ? formatRelationshipCount(approvals, 'approval') : null,
  ].filter((item): item is string => Boolean(item));

  return {
    label: selectedNode?.label ?? selectedEdge?.label ?? 'Selected relationship',
    items,
  };
}
