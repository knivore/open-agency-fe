import type { GraphRuntimeEvent, GraphNode } from '@/modules/react-flow-graph/types';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import {
  graphRuntimeEventNumber,
  graphRuntimeEventMetricNumber,
  runtimeEventIsProjection,
  runtimeEventSortTime,
} from './runtimeValues';
import {
  runtimeEventIsFailure,
  runtimeEventTaskKey,
  runtimeEventIsTaskCompletion,
  runtimeEventMatchesNode,
  runtimeEventIsAgentStep,
  runtimeEventIsToolCall,
  runtimeEventIsBlockedToolState,
  runtimeEventIsMissingCredentialState,
  runtimeEventIsMemoryContext,
  runtimeEventIsStaleMemoryState,
  runtimeEventIsMissingMemoryState,
  runtimeEventIsMemoryAuthState,
  runtimeEventIsMemoryPermissionState,
} from './runtimeEvents';
import { runtimePayloadDirection, runtimePayloadSummary } from './runtimePayload';
import { compactTokenCount } from './governance';

function runtimeEventDurationMs(event: GraphRuntimeEvent) {
  const durationKeys = [
    'durationMs',
    'duration_ms',
    'elapsedMs',
    'elapsed_ms',
    'latencyMs',
    'latency_ms',
    'runtimeMs',
    'runtime_ms',
  ];

  for (const key of durationKeys) {
    const duration =
      graphRuntimeEventNumber(event, key) ?? graphRuntimeEventMetricNumber(event, key);
    if (duration && duration > 0) {
      return duration;
    }
  }

  const durationSeconds =
    graphRuntimeEventNumber(event, 'durationSeconds') ??
    graphRuntimeEventNumber(event, 'duration_seconds') ??
    graphRuntimeEventMetricNumber(event, 'durationSeconds') ??
    graphRuntimeEventMetricNumber(event, 'duration_seconds');

  return durationSeconds && durationSeconds > 0 ? durationSeconds * 1000 : null;
}

function runtimeEventTokenCount(event: GraphRuntimeEvent) {
  const tokenKeys = [
    'totalTokens',
    'total_tokens',
    'tokenCount',
    'token_count',
    'tokens',
    'usedTokens',
    'used_tokens',
  ];

  for (const key of tokenKeys) {
    const tokenCount =
      graphRuntimeEventNumber(event, key) ?? graphRuntimeEventMetricNumber(event, key);
    if (typeof tokenCount === 'number' && tokenCount > 0) {
      return tokenCount;
    }
  }

  const inputTokens =
    graphRuntimeEventNumber(event, 'inputTokens') ??
    graphRuntimeEventNumber(event, 'input_tokens') ??
    graphRuntimeEventMetricNumber(event, 'inputTokens') ??
    graphRuntimeEventMetricNumber(event, 'input_tokens');
  const outputTokens =
    graphRuntimeEventNumber(event, 'outputTokens') ??
    graphRuntimeEventNumber(event, 'output_tokens') ??
    graphRuntimeEventMetricNumber(event, 'outputTokens') ??
    graphRuntimeEventMetricNumber(event, 'output_tokens');

  return inputTokens || outputTokens ? (inputTokens ?? 0) + (outputTokens ?? 0) : null;
}

function formatRuntimeDuration(durationMs: number) {
  if (durationMs < 1000) {
    return `${Math.round(durationMs)}ms`;
  }

  if (durationMs < 60_000) {
    return `${(durationMs / 1000).toFixed(durationMs < 10_000 ? 1 : 0)}s`;
  }

  return `${(durationMs / 60_000).toFixed(1)}m`;
}

export interface WorkflowGraphRunSummary {
  completedTaskCount: number;
  failedTaskCount: number;
  outputCount: number;
  artifactCount: number;
  tokenLabel: string | null;
  durationLabel: string | null;
  followUpActions: string[];
}

export function workflowGraphRunSummary(
  events: GraphRuntimeEvent[]
): WorkflowGraphRunSummary | null {
  const realEvents = events.filter((event) => !runtimeEventIsProjection(event));
  if (realEvents.length === 0) {
    return null;
  }

  const failedTaskKeys = new Set(
    realEvents
      .filter((event) => runtimeEventIsFailure(event) && Boolean(runtimeEventTaskKey(event)))
      .map(runtimeEventTaskKey)
      .filter((taskKey): taskKey is string => Boolean(taskKey))
  );
  const completedTaskKeys = new Set(
    realEvents
      .filter(runtimeEventIsTaskCompletion)
      .map(runtimeEventTaskKey)
      .filter((taskKey): taskKey is string => Boolean(taskKey))
      .filter((taskKey) => !failedTaskKeys.has(taskKey))
  );
  const outputCount = realEvents.filter(
    (event) => runtimePayloadDirection(event).label === 'Output'
  ).length;
  const artifactCount = realEvents.filter(
    (event) => runtimePayloadDirection(event).label === 'Artifact'
  ).length;
  const waitingApprovalCount = realEvents.filter((event) => {
    const normalizedStatus = event.status?.toLowerCase() ?? '';
    const normalizedType = event.type.replace(/_/g, '.').toLowerCase();

    return (
      normalizedType.startsWith('approval.') &&
      (normalizedStatus === 'waiting' ||
        normalizedStatus === 'blocked' ||
        normalizedType.includes('waiting') ||
        normalizedType.includes('blocked'))
    );
  }).length;
  const tokenCounts = realEvents
    .map(runtimeEventTokenCount)
    .filter((tokenCount): tokenCount is number => typeof tokenCount === 'number' && tokenCount > 0);
  const explicitDurations = realEvents
    .map(runtimeEventDurationMs)
    .filter((duration): duration is number => typeof duration === 'number' && duration > 0);
  const eventTimes = realEvents
    .map(runtimeEventSortTime)
    .filter((time) => Number.isFinite(time) && time > 0);
  const elapsedDuration =
    eventTimes.length > 1 ? Math.max(...eventTimes) - Math.min(...eventTimes) : null;
  const durationMs =
    elapsedDuration && elapsedDuration > 0
      ? elapsedDuration
      : explicitDurations.length > 0
        ? Math.max(...explicitDurations)
        : null;

  return {
    completedTaskCount: completedTaskKeys.size,
    failedTaskCount: failedTaskKeys.size,
    outputCount,
    artifactCount,
    tokenLabel: compactTokenCount(tokenCounts.length > 0 ? Math.max(...tokenCounts) : null),
    durationLabel: durationMs ? formatRuntimeDuration(durationMs) : null,
    followUpActions: [
      failedTaskKeys.size > 0 ? 'Review failed tasks' : null,
      waitingApprovalCount > 0 ? 'Resolve approvals' : null,
      outputCount + artifactCount > 0 ? 'Review outputs' : null,
    ].filter((action): action is string => Boolean(action)),
  };
}

export function nodeRuntimeEvidenceFromEvents(node: GraphNode, runtimeEvents: GraphRuntimeEvent[]) {
  const matchingEvents = runtimeEvents.filter(
    (event) => !runtimeEventIsProjection(event) && runtimeEventMatchesNode(node, event)
  );
  const failureEvents = matchingEvents.filter(runtimeEventIsFailure);
  const failureGroups = new Map<string, { summary: string; count: number }>();
  failureEvents.forEach((event) => {
    const summary = runtimePayloadSummary(event) ?? event.type;
    const normalizedSummary = summary.trim().toLowerCase();
    if (!normalizedSummary) {
      return;
    }

    const existingGroup = failureGroups.get(normalizedSummary);
    failureGroups.set(normalizedSummary, {
      summary: existingGroup?.summary ?? summary,
      count: (existingGroup?.count ?? 0) + 1,
    });
  });
  const repeatedFailureGroup =
    Array.from(failureGroups.values())
      .filter((group) => group.count > 1)
      .sort((left, right) => right.count - left.count || left.summary.localeCompare(right.summary))
      .at(0) ?? null;
  const stepEvents = matchingEvents.filter(runtimeEventIsAgentStep);
  const toolCallCount = matchingEvents.filter(runtimeEventIsToolCall).length;
  const toolStateEvents =
    node.type === workflowGraphNodeTypes.tool ? matchingEvents.filter(runtimeEventIsToolCall) : [];
  const blockedToolEvents = toolStateEvents.filter(runtimeEventIsBlockedToolState);
  const missingCredentialEvents = toolStateEvents.filter(runtimeEventIsMissingCredentialState);
  const memoryContextEvents =
    node.type === workflowGraphNodeTypes.memory
      ? matchingEvents.filter(runtimeEventIsMemoryContext)
      : [];
  const staleMemoryEvents = memoryContextEvents.filter(runtimeEventIsStaleMemoryState);
  const missingMemoryEvents = memoryContextEvents.filter(runtimeEventIsMissingMemoryState);
  const memoryAuthEvents = memoryContextEvents.filter(runtimeEventIsMemoryAuthState);
  const memoryPermissionEvents = memoryContextEvents.filter(runtimeEventIsMemoryPermissionState);
  const durations = matchingEvents
    .map(runtimeEventDurationMs)
    .filter((duration): duration is number => typeof duration === 'number' && duration > 0);
  const averageDuration =
    durations.length > 0
      ? durations.reduce((total, duration) => total + duration, 0) / durations.length
      : null;
  const latestFailure = [...failureEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[failureEvents.length - 1];
  const latestStepEvent = [...stepEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[stepEvents.length - 1];
  const latestMemoryContextEvent = [...memoryContextEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[memoryContextEvents.length - 1];
  const latestStaleMemoryEvent = [...staleMemoryEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[staleMemoryEvents.length - 1];
  const latestMissingMemoryEvent = [...missingMemoryEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[missingMemoryEvents.length - 1];
  const latestMemoryAuthEvent = [...memoryAuthEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[memoryAuthEvents.length - 1];
  const latestMemoryPermissionEvent = [...memoryPermissionEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[memoryPermissionEvents.length - 1];
  const latestBlockedToolEvent = [...blockedToolEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[blockedToolEvents.length - 1];
  const latestMissingCredentialEvent = [...missingCredentialEvents].sort(
    (left, right) => runtimeEventSortTime(left) - runtimeEventSortTime(right)
  )[missingCredentialEvents.length - 1];

  return {
    failureCount: failureEvents.length,
    failureClusterCount: failureGroups.size,
    repeatedFailureLabel: repeatedFailureGroup
      ? `${repeatedFailureGroup.count}x ${repeatedFailureGroup.summary}`
      : null,
    stepCount: stepEvents.length,
    toolCallCount,
    blockedToolCount: blockedToolEvents.length,
    missingCredentialCount: missingCredentialEvents.length,
    memoryContextCount: memoryContextEvents.length,
    staleMemoryCount: staleMemoryEvents.length,
    missingMemoryCount: missingMemoryEvents.length,
    memoryAuthCount: memoryAuthEvents.length,
    memoryPermissionCount: memoryPermissionEvents.length,
    averageDurationLabel: averageDuration ? formatRuntimeDuration(averageDuration) : null,
    latestFailureSummary: latestFailure ? runtimePayloadSummary(latestFailure) : null,
    latestStepSummary: latestStepEvent ? runtimePayloadSummary(latestStepEvent) : null,
    latestBlockedToolSummary: latestBlockedToolEvent
      ? runtimePayloadSummary(latestBlockedToolEvent)
      : null,
    latestMissingCredentialSummary: latestMissingCredentialEvent
      ? runtimePayloadSummary(latestMissingCredentialEvent)
      : null,
    latestMemoryContextSummary: latestMemoryContextEvent
      ? runtimePayloadSummary(latestMemoryContextEvent)
      : null,
    latestStaleMemorySummary: latestStaleMemoryEvent
      ? runtimePayloadSummary(latestStaleMemoryEvent)
      : null,
    latestMissingMemorySummary: latestMissingMemoryEvent
      ? runtimePayloadSummary(latestMissingMemoryEvent)
      : null,
    latestMemoryAuthSummary: latestMemoryAuthEvent
      ? runtimePayloadSummary(latestMemoryAuthEvent)
      : null,
    latestMemoryPermissionSummary: latestMemoryPermissionEvent
      ? runtimePayloadSummary(latestMemoryPermissionEvent)
      : null,
  };
}
