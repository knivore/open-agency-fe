import type { GraphNode, GraphEdge } from '@/modules/react-flow-graph/types';
import type { WorkflowDefinition } from '@/types/workflows';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';

export function readDataString(node: GraphNode | undefined, key: string) {
  const value = node?.data?.[key];
  return typeof value === 'string' ? value : null;
}

export function readDataNumber(node: GraphNode | undefined, key: string) {
  const value = node?.data?.[key];
  return typeof value === 'number' ? value : 0;
}

export function readDataBoolean(node: GraphNode | undefined, key: string) {
  const value = node?.data?.[key];
  return typeof value === 'boolean' ? value : false;
}

export function readDataStringArray(node: GraphNode | undefined, key: string) {
  const value = node?.data?.[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

export function readEdgeDataString(edge: GraphEdge | undefined, key: string) {
  const value = edge?.data?.[key];
  return typeof value === 'string' ? value : null;
}

export function workflowMemoryLinkTargetKey(
  targetType: 'workflow' | 'agent' | 'task',
  targetId?: string | null
) {
  return `${targetType}:${targetId ?? ''}`;
}

function workflowMonitoringStringList(
  workflow: WorkflowDefinition | undefined,
  key: 'excluded_subagent_ids' | 'excluded_task_ids'
) {
  const value = workflow?.monitoring?.controls?.[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function workflowTaskAgentId(workflow: WorkflowDefinition | undefined, taskId: string | null) {
  if (!workflow || !taskId) {
    return null;
  }

  return workflow.task_definitions?.find((task) => task.id === taskId)?.agent_id ?? null;
}

export function nodeMonitoringPolicy(node: GraphNode, workflow: WorkflowDefinition | undefined) {
  if (node.type !== workflowGraphNodeTypes.agent && node.type !== workflowGraphNodeTypes.task) {
    return null;
  }

  const monitoring = workflow?.monitoring;
  if (!monitoring) {
    return null;
  }

  if (!monitoring.enabled || !monitoring.controls?.enabled) {
    return { label: 'Monitoring off', state: 'off' };
  }

  const excludedAgentIds = workflowMonitoringStringList(workflow, 'excluded_subagent_ids');
  const excludedTaskIds = workflowMonitoringStringList(workflow, 'excluded_task_ids');
  const agentId = readDataString(node, 'agentId');
  const taskId = readDataString(node, 'taskId');
  const taskAgentId = workflowTaskAgentId(workflow, taskId);

  if (node.type === workflowGraphNodeTypes.agent) {
    if (monitoring.controls?.supervise_subagents === false) {
      return { label: 'Sub-agent supervision off', state: 'off' };
    }
    if (agentId && excludedAgentIds.includes(agentId)) {
      return { label: 'Excluded from supervision', state: 'excluded' };
    }
    return { label: 'Main-agent supervised', state: 'monitored' };
  }

  if (taskId && excludedTaskIds.includes(taskId)) {
    return { label: 'Task excluded', state: 'excluded' };
  }
  if (taskAgentId && excludedAgentIds.includes(taskAgentId)) {
    return { label: 'Assigned agent excluded', state: 'excluded' };
  }

  return { label: 'Main-agent supervised', state: 'monitored' };
}
