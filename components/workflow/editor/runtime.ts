import type { WorkflowRun } from '@/types/runtime';
import type { WorkflowDefinition } from '@/types/workflows';
import type { JsonObject } from '@/types/api';

export const workflowGraphRunEventLimit = 5;

const terminalWorkflowRunStatuses = new Set(['completed', 'failed', 'cancelled']);

export function workflowRunTimestamp(run: WorkflowRun) {
  return run.updatedAt ?? run.completedAt ?? run.startedAt ?? run.createdAt ?? '';
}

export function workflowRunHasEnded(run: WorkflowRun) {
  return terminalWorkflowRunStatuses.has(run.status);
}

function workflowTaskNodesInRuntimeOrder(workflow: WorkflowDefinition | null | undefined) {
  const nodes = workflow?.nodes ?? [];
  if (nodes.length === 0) {
    return [];
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const indegree = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map<string, string[]>();
  (workflow?.edges ?? []).forEach((edge) => {
    outgoing.set(edge.source_node_id, [
      ...(outgoing.get(edge.source_node_id) ?? []),
      edge.target_node_id,
    ]);
    indegree.set(edge.target_node_id, (indegree.get(edge.target_node_id) ?? 0) + 1);
  });

  const queue: string[] = [];
  if (workflow?.entrypoint && nodeById.has(workflow.entrypoint)) {
    queue.push(workflow.entrypoint);
  }
  nodes.forEach((node) => {
    if ((indegree.get(node.id) ?? 0) === 0 && node.id !== workflow?.entrypoint) {
      queue.push(node.id);
    }
  });

  const ordered: typeof nodes = [];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const nodeId = queue.shift() as string;
    const node = nodeById.get(nodeId);
    if (!node || seen.has(nodeId)) {
      continue;
    }
    seen.add(nodeId);
    ordered.push(node);
    (outgoing.get(nodeId) ?? []).forEach((targetId) => {
      indegree.set(targetId, (indegree.get(targetId) ?? 0) - 1);
      if ((indegree.get(targetId) ?? 0) <= 0) {
        queue.push(targetId);
      }
    });
  }

  nodes.forEach((node) => {
    if (!seen.has(node.id)) {
      ordered.push(node);
    }
  });

  return ordered.filter((node) => node.node_type === 'task' && typeof node.task_id === 'string');
}

export function workflowCheckpointResumeTaskId(
  workflow: WorkflowDefinition | null | undefined,
  run: WorkflowRun | null | undefined
) {
  const nodeOutputs = run?.outputPayload?.node_outputs;
  if (!nodeOutputs || typeof nodeOutputs !== 'object' || Array.isArray(nodeOutputs)) {
    return null;
  }

  const completedNodeIds = new Set(Object.keys(nodeOutputs as JsonObject));
  const orderedTaskNodes = workflowTaskNodesInRuntimeOrder(workflow);
  const completedIndices = orderedTaskNodes
    .map((node, index) => (completedNodeIds.has(node.id) ? index : -1))
    .filter((index) => index >= 0);
  if (completedIndices.length === 0) {
    return null;
  }

  const lastCompletedIndex = Math.max(...completedIndices);
  const resumeNode = orderedTaskNodes
    .slice(lastCompletedIndex + 1)
    .find((node) => !completedNodeIds.has(node.id));
  return resumeNode?.task_id ?? null;
}
