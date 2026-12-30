import type { GraphRuntimeEvent, GraphNode } from '@/modules/react-flow-graph/types';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import { graphRuntimeEventString, graphRuntimeEventStringArray } from './runtimeValues';
import { readDataString, readDataStringArray } from './graphData';
import { runtimePayloadSummary } from './runtimePayload';

export function runtimeEventToolId(event: GraphRuntimeEvent) {
  const evidence = event.payload?.evidence;
  const evidenceTool =
    evidence && typeof evidence === 'object' && !Array.isArray(evidence)
      ? ((evidence as Record<string, unknown>).toolId ??
        (evidence as Record<string, unknown>).tool_id ??
        (evidence as Record<string, unknown>).tool)
      : null;

  return (
    graphRuntimeEventString(event, 'toolId') ??
    graphRuntimeEventString(event, 'tool_id') ??
    graphRuntimeEventString(event, 'tool') ??
    (typeof evidenceTool === 'string' ? evidenceTool : null)
  );
}

function runtimeEventMemoryIds(event: GraphRuntimeEvent) {
  const evidence = event.payload?.evidence;
  const evidenceRecord =
    evidence && typeof evidence === 'object' && !Array.isArray(evidence)
      ? (evidence as Record<string, unknown>)
      : null;
  const evidenceMemoryIds = [evidenceRecord?.memoryId, evidenceRecord?.memory_id].flatMap(
    (value) => {
      if (typeof value === 'string') {
        return [value];
      }

      return [];
    }
  );
  const evidenceMemoryIdArrays = [evidenceRecord?.memoryIds, evidenceRecord?.memory_ids].flatMap(
    (value) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  );

  return Array.from(
    new Set([
      ...graphRuntimeEventStringArray(event, 'memoryId'),
      ...graphRuntimeEventStringArray(event, 'memory_id'),
      ...graphRuntimeEventStringArray(event, 'memoryIds'),
      ...graphRuntimeEventStringArray(event, 'memory_ids'),
      ...evidenceMemoryIds,
      ...evidenceMemoryIdArrays,
    ])
  );
}

export function runtimeEventMatchesNode(node: GraphNode, event: GraphRuntimeEvent) {
  if (event.nodeId === node.id) {
    return true;
  }

  const taskId = readDataString(node, 'taskId');
  if (
    taskId &&
    (graphRuntimeEventString(event, 'taskId') === taskId ||
      graphRuntimeEventString(event, 'task_id') === taskId)
  ) {
    return true;
  }

  const agentId = readDataString(node, 'agentId');
  if (
    agentId &&
    (graphRuntimeEventString(event, 'agentId') === agentId ||
      graphRuntimeEventString(event, 'agent_id') === agentId)
  ) {
    return true;
  }

  const toolId = runtimeEventToolId(event);
  if (toolId && readDataStringArray(node, 'toolIds').includes(toolId)) {
    return true;
  }

  const memoryId = readDataString(node, 'memoryId');
  if (
    memoryId &&
    (graphRuntimeEventString(event, 'memoryId') === memoryId ||
      graphRuntimeEventString(event, 'memory_id') === memoryId)
  ) {
    return true;
  }

  const artifactId = readDataString(node, 'artifactId');
  return !!(
    artifactId &&
    (graphRuntimeEventString(event, 'artifactId') === artifactId ||
      graphRuntimeEventString(event, 'artifact_id') === artifactId)
  );
}

export function runtimeEventIsFailure(event: GraphRuntimeEvent) {
  const normalizedStatus = event.status?.toLowerCase() ?? '';
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();

  return (
    normalizedStatus === 'failed' ||
    normalizedStatus === 'error' ||
    normalizedType.endsWith('.failed') ||
    normalizedType.endsWith('.error') ||
    event.payload?.error !== undefined
  );
}

export function runtimeEventIsToolCall(event: GraphRuntimeEvent) {
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();
  return normalizedType.startsWith('tool.') || Boolean(runtimeEventToolId(event));
}

function runtimeEventDiagnosticText(event: GraphRuntimeEvent) {
  const serializedPayload = event.payload ? JSON.stringify(event.payload) : '';
  const serializedMetadata = event.metadata ? JSON.stringify(event.metadata) : '';
  return [
    event.type,
    event.status,
    runtimePayloadSummary(event),
    serializedPayload,
    serializedMetadata,
  ]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join(' ')
    .toLowerCase();
}

export function runtimeEventIsMissingCredentialState(event: GraphRuntimeEvent) {
  if (!runtimeEventIsToolCall(event)) {
    return false;
  }

  const text = runtimeEventDiagnosticText(event);
  return (
    text.includes('missing credential') ||
    text.includes('no credential') ||
    text.includes('credential required') ||
    text.includes('credentials required') ||
    text.includes('missing api key') ||
    text.includes('api key required') ||
    text.includes('missing token') ||
    text.includes('oauth required')
  );
}

export function runtimeEventIsBlockedToolState(event: GraphRuntimeEvent) {
  const normalizedStatus = event.status?.toLowerCase() ?? '';
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();
  const text = runtimeEventDiagnosticText(event);

  return (
    runtimeEventIsMissingCredentialState(event) ||
    text.includes('blocked tool') ||
    text.includes('tool blocked') ||
    (runtimeEventIsToolCall(event) &&
      (normalizedStatus === 'blocked' ||
        normalizedStatus === 'waiting' ||
        normalizedType.includes('.blocked') ||
        normalizedType.includes('.denied') ||
        normalizedType.includes('.rejected') ||
        text.includes('blocked') ||
        text.includes('forbidden') ||
        text.includes('unauthorized') ||
        text.includes('not authorized') ||
        text.includes('permission denied') ||
        text.includes('permission required') ||
        text.includes('auth required') ||
        text.includes('authentication required')))
  );
}

function runtimeEventIsMissingContextState(event: GraphRuntimeEvent) {
  const text = runtimeEventDiagnosticText(event);
  return (
    runtimeEventIsMissingMemoryState(event) ||
    runtimeEventIsMemoryAuthState(event) ||
    runtimeEventIsMemoryPermissionState(event) ||
    text.includes('missing context') ||
    text.includes('context not found') ||
    text.includes('no context') ||
    text.includes('context pack not found') ||
    text.includes('missing document') ||
    text.includes('document not found')
  );
}

function runtimeEventIsFailedGuardrailState(event: GraphRuntimeEvent) {
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();
  const text = runtimeEventDiagnosticText(event);
  return (
    normalizedType.includes('guardrail') ||
    text.includes('guardrail') ||
    text.includes('policy violation') ||
    text.includes('policy check failed') ||
    text.includes('safety check failed') ||
    text.includes('validation guard failed')
  );
}

export function runtimeEventIsAgentStep(event: GraphRuntimeEvent) {
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();
  return normalizedType.startsWith('agent.step.') || normalizedType.startsWith('subagent.step.');
}

export function runtimeEventPausePointLabel(event: GraphRuntimeEvent) {
  if (runtimeEventIsFailedGuardrailState(event)) {
    return 'Guardrail pause point: retry task';
  }

  if (runtimeEventIsBlockedToolState(event)) {
    return 'Blocked tool pause point: retry task';
  }

  if (runtimeEventIsMissingContextState(event)) {
    return 'Missing context pause point: retry task';
  }

  return null;
}

export function runtimeEventIsMemoryContext(event: GraphRuntimeEvent) {
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();
  return (
    normalizedType.startsWith('memory.') ||
    normalizedType.startsWith('context.') ||
    runtimeEventMemoryIds(event).length > 0
  );
}

export function runtimeEventIsStaleMemoryState(event: GraphRuntimeEvent) {
  if (!runtimeEventIsMemoryContext(event)) {
    return false;
  }

  const text = runtimeEventDiagnosticText(event);
  return (
    text.includes('stale memory') ||
    text.includes('stale context') ||
    text.includes('outdated memory') ||
    text.includes('outdated context') ||
    text.includes('expired memory') ||
    text.includes('expired context')
  );
}

export function runtimeEventIsMissingMemoryState(event: GraphRuntimeEvent) {
  if (!runtimeEventIsMemoryContext(event)) {
    return false;
  }

  const text = runtimeEventDiagnosticText(event);
  return (
    text.includes('missing memory') ||
    text.includes('memory not found') ||
    text.includes('unknown memory') ||
    text.includes('no memory') ||
    text.includes('missing context') ||
    text.includes('context not found') ||
    text.includes('no context')
  );
}

export function runtimeEventIsMemoryAuthState(event: GraphRuntimeEvent) {
  if (!runtimeEventIsMemoryContext(event)) {
    return false;
  }

  const text = runtimeEventDiagnosticText(event);
  return (
    text.includes('unauthorized') ||
    text.includes('auth required') ||
    text.includes('authentication required') ||
    text.includes('oauth required') ||
    text.includes('missing credential') ||
    text.includes('credential required') ||
    text.includes('token expired')
  );
}

export function runtimeEventIsMemoryPermissionState(event: GraphRuntimeEvent) {
  if (!runtimeEventIsMemoryContext(event)) {
    return false;
  }

  const text = runtimeEventDiagnosticText(event);
  return (
    text.includes('permission denied') ||
    text.includes('permission required') ||
    text.includes('access denied') ||
    text.includes('forbidden') ||
    text.includes('not authorized') ||
    text.includes('insufficient permission') ||
    text.includes('insufficient scope')
  );
}

export function runtimeEventTaskKey(event: GraphRuntimeEvent) {
  return (
    graphRuntimeEventString(event, 'taskId') ??
    graphRuntimeEventString(event, 'task_id') ??
    (event.nodeId?.startsWith(`${workflowGraphNodeTypes.task.replace(/\./g, '-')}-`)
      ? event.nodeId
      : null)
  );
}

export function runtimeEventTaskId(event: GraphRuntimeEvent) {
  return graphRuntimeEventString(event, 'taskId') ?? graphRuntimeEventString(event, 'task_id');
}

export function runtimeEventIsTaskCompletion(event: GraphRuntimeEvent) {
  const normalizedStatus = event.status?.toLowerCase() ?? '';
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();

  return (
    Boolean(runtimeEventTaskKey(event)) &&
    (normalizedStatus === 'succeeded' ||
      normalizedStatus === 'completed' ||
      normalizedType.endsWith('.succeeded') ||
      normalizedType.endsWith('.completed'))
  );
}
