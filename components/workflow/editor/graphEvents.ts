import type { GraphEdge, GraphRuntimeEvent } from '@/modules/react-flow-graph/types';
import type { SelectedGraphEdgeReference } from './types';

export function readGraphEdgeDataString(edge: GraphEdge | null | undefined, key: string) {
  const value = edge?.data?.[key];
  return typeof value === 'string' ? value : null;
}

export function readGraphEdgeDataStringArray(edge: GraphEdge | null | undefined, key: string) {
  const value = edge?.data?.[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function readGraphRuntimeEventString(event: GraphRuntimeEvent, key: string) {
  const metadataValue = event.metadata?.[key];
  if (typeof metadataValue === 'string') {
    return metadataValue;
  }

  const payloadValue = event.payload?.[key];
  return typeof payloadValue === 'string' ? payloadValue : null;
}

function graphRuntimeEventRunId(event: GraphRuntimeEvent) {
  return (
    readGraphRuntimeEventString(event, 'runId') ??
    readGraphRuntimeEventString(event, 'executionId') ??
    null
  );
}

function graphRuntimeEventToolId(event: GraphRuntimeEvent) {
  const payloadEvidence = event.payload?.evidence;
  const evidenceTool =
    payloadEvidence && typeof payloadEvidence === 'object' && !Array.isArray(payloadEvidence)
      ? ((payloadEvidence as Record<string, unknown>).toolId ??
        (payloadEvidence as Record<string, unknown>).tool_id ??
        (payloadEvidence as Record<string, unknown>).tool)
      : null;

  return (
    readGraphRuntimeEventString(event, 'toolId') ??
    readGraphRuntimeEventString(event, 'tool_id') ??
    readGraphRuntimeEventString(event, 'tool') ??
    (typeof evidenceTool === 'string' ? evidenceTool : null)
  );
}

export function graphRuntimeEventPendingApprovalTool(event: GraphRuntimeEvent, runId: string) {
  if (graphRuntimeEventRunId(event) !== runId) {
    return null;
  }

  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();
  if (
    !normalizedType.includes('approval') ||
    normalizedType.endsWith('.granted') ||
    normalizedType.endsWith('.approved') ||
    normalizedType.endsWith('.rejected') ||
    normalizedType.endsWith('.resolved')
  ) {
    return null;
  }

  return graphRuntimeEventToolId(event);
}

export function graphEdgeReference(edge: GraphEdge): SelectedGraphEdgeReference {
  return {
    id: edge.id,
    agentId: readGraphEdgeDataString(edge, 'agentId'),
    taskId: readGraphEdgeDataString(edge, 'taskId'),
    toolId: readGraphEdgeDataString(edge, 'toolId'),
    toolIds: readGraphEdgeDataStringArray(edge, 'toolIds'),
    memoryId: readGraphEdgeDataString(edge, 'memoryId'),
    sourceTaskId: readGraphEdgeDataString(edge, 'sourceTaskId'),
    targetTaskId: readGraphEdgeDataString(edge, 'targetTaskId'),
  };
}

export function formatRuntimeJson(value: unknown) {
  if (value === undefined || value === null) {
    return null;
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function runtimeEventSummary(event: GraphRuntimeEvent) {
  const payload = event.payload ?? {};
  const preferredKeys = ['message', 'summary', 'error', 'output', 'result', 'input', 'data'];
  const entry =
    preferredKeys
      .map((key) => [key, payload[key]] as const)
      .find(([, value]) => value !== undefined && value !== null) ??
    Object.entries(payload).find(([, value]) => value !== undefined && value !== null);

  if (!entry) {
    return null;
  }

  const [key, value] = entry;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return `${key}: ${String(value)}`;
  }

  const serializedValue = formatRuntimeJson(value)?.replace(/\s+/g, ' ');
  return serializedValue
    ? `${key}: ${serializedValue.length > 96 ? `${serializedValue.slice(0, 93)}...` : serializedValue}`
    : null;
}
