import type { GraphRuntimeEvent, GraphNode } from '@/modules/react-flow-graph/types';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import {
  graphRuntimeEventMetadataNumber,
  graphRuntimeEventMetadataString,
  graphRuntimeEventMetricNumber,
} from './runtimeValues';
import type { ObservabilityAgentMetrics } from './types';
import { readDataString } from './graphData';

function latestGovernanceEvent(events: GraphRuntimeEvent[], eventType: string) {
  return [...events]
    .filter(
      (event) => event.type === eventType && event.metadata?.source === 'workflowExecutionEvent'
    )
    .sort((left, right) => {
      const leftSequence = graphRuntimeEventMetadataNumber(left, 'sequence') ?? 0;
      const rightSequence = graphRuntimeEventMetadataNumber(right, 'sequence') ?? 0;
      if (left.timestamp === right.timestamp) {
        return leftSequence - rightSequence;
      }
      return left.timestamp.localeCompare(right.timestamp);
    })
    .at(-1);
}

export function compactTokenCount(value: number | null | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  }

  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  }

  return value.toLocaleString();
}

export function contextBadgeClassName(status: string | null) {
  if (status === 'critical' || status === 'overflow') {
    return 'border-red-300 bg-red-50 text-red-800';
  }

  if (status === 'warning') {
    return 'border-amber-300 bg-amber-50 text-amber-800';
  }

  if (status === 'normal') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }

  return 'border-neutral-200 bg-neutral-50 text-neutral-600';
}

export function latestAgentContextStatus(metrics: ObservabilityAgentMetrics | undefined) {
  const latest = metrics?.context_health?.latest;
  return latest && typeof latest.status === 'string' ? latest.status : null;
}

export function nodeGovernanceFromEvents(node: GraphNode, runtimeEvents: GraphRuntimeEvent[]) {
  const taskId = node.type === workflowGraphNodeTypes.task ? readDataString(node, 'taskId') : null;
  const agentId =
    node.type === workflowGraphNodeTypes.agent ? readDataString(node, 'agentId') : null;

  if (!taskId && !agentId) {
    return { tokens: null, contextStatus: null };
  }

  const matchingEvents = (runtimeEvents ?? []).filter((event) => {
    if (event.metadata?.source !== 'workflowExecutionEvent') {
      return false;
    }
    if (taskId) {
      return (
        event.nodeId === node.id || graphRuntimeEventMetadataString(event, 'taskId') === taskId
      );
    }
    return Boolean(agentId && event.nodeId === node.id);
  });
  const tokenEvents = matchingEvents.filter((event) => event.type === 'token.usage.recorded');
  const tokens = tokenEvents.reduce(
    (total, event) => total + (graphRuntimeEventMetricNumber(event, 'total_tokens') ?? 0),
    0
  );
  const latestHealth = latestGovernanceEvent(matchingEvents, 'context.health.recorded');
  const payloadStatus = latestHealth?.payload?.status;
  const contextStatus = typeof payloadStatus === 'string' ? payloadStatus : null;

  return {
    tokens: tokens > 0 ? tokens : null,
    contextStatus,
  };
}

export function pendingSupervisorRequestCountForNode(node: GraphNode, events: GraphRuntimeEvent[]) {
  const agentId =
    node.type === workflowGraphNodeTypes.agent ? readDataString(node, 'agentId') : null;
  const taskId = node.type === workflowGraphNodeTypes.task ? readDataString(node, 'taskId') : null;

  return events.filter((event) => {
    if (event.type !== 'supervisor.steering.requested') {
      return false;
    }

    if (event.nodeId === node.id) {
      return true;
    }

    return (
      Boolean(agentId && graphRuntimeEventMetadataString(event, 'agentId') === agentId) ||
      Boolean(taskId && graphRuntimeEventMetadataString(event, 'taskId') === taskId)
    );
  }).length;
}

export function appliedSupervisorSteeringCountForNode(
  node: GraphNode,
  events: GraphRuntimeEvent[]
) {
  const agentId =
    node.type === workflowGraphNodeTypes.agent ? readDataString(node, 'agentId') : null;
  const taskId = node.type === workflowGraphNodeTypes.task ? readDataString(node, 'taskId') : null;

  return events.filter((event) => {
    if (event.type !== 'supervisor.steering.applied') {
      return false;
    }

    if (event.nodeId === node.id) {
      return true;
    }

    return (
      Boolean(agentId && graphRuntimeEventMetadataString(event, 'agentId') === agentId) ||
      Boolean(taskId && graphRuntimeEventMetadataString(event, 'taskId') === taskId)
    );
  }).length;
}
