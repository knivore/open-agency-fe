import type { GraphRuntimeEvent } from '@/modules/react-flow-graph/types';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';

export function graphRuntimeEventMetadataString(event: GraphRuntimeEvent, key: string) {
  const value = event.metadata?.[key];
  return typeof value === 'string' ? value : null;
}

export function graphRuntimeEventMetadataNumber(event: GraphRuntimeEvent, key: string) {
  const value = event.metadata?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function graphRuntimeEventPayloadString(event: GraphRuntimeEvent, key: string) {
  const value = event.payload?.[key];
  return typeof value === 'string' ? value : null;
}

function graphRuntimeEventPayloadNumber(event: GraphRuntimeEvent, key: string) {
  const value = event.payload?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function graphRuntimeEventMetricNumber(event: GraphRuntimeEvent, key: string) {
  const metrics = event.metadata?.metrics;
  if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) {
    return null;
  }

  const value = (metrics as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function graphRuntimeEventString(event: GraphRuntimeEvent, key: string) {
  return graphRuntimeEventMetadataString(event, key) ?? graphRuntimeEventPayloadString(event, key);
}

export function graphRuntimeEventStringArray(event: GraphRuntimeEvent, key: string) {
  const values = [event.metadata?.[key], event.payload?.[key]];
  return values.flatMap((value) => {
    if (typeof value === 'string') {
      return [value];
    }

    if (Array.isArray(value)) {
      return value.filter((item): item is string => typeof item === 'string');
    }

    return [];
  });
}

export function graphRuntimeEventNumber(event: GraphRuntimeEvent, key: string) {
  return graphRuntimeEventMetadataNumber(event, key) ?? graphRuntimeEventPayloadNumber(event, key);
}

export function runtimeRunId(event: GraphRuntimeEvent) {
  const payloadRunId = event.payload?.runId;
  const metadataRunId = event.metadata?.runId ?? event.metadata?.executionId;

  if (typeof payloadRunId === 'string') {
    return payloadRunId;
  }

  if (typeof metadataRunId === 'string') {
    return metadataRunId;
  }

  return null;
}

export function runtimeEventSequence(event: GraphRuntimeEvent) {
  const sequence = event.metadata?.sequence;
  return typeof sequence === 'number' ? sequence : null;
}

export function shortRuntimeRunId(runId: string) {
  return runId.length > 8 ? runId.slice(0, 8) : runId;
}

function runtimeEventStringMetadata(event: GraphRuntimeEvent, key: string) {
  const value = event.metadata?.[key];
  return typeof value === 'string' ? value : null;
}

export function runtimeRunDateTime(event: GraphRuntimeEvent) {
  return (
    formatRunDateTime(runtimeEventStringMetadata(event, 'startedAt')) ??
    formatRunDateTime(runtimeEventStringMetadata(event, 'createdAt')) ??
    formatRunDateTime(event.timestamp)
  );
}

export function runtimeEventSortTime(event: GraphRuntimeEvent) {
  const timestamp =
    runtimeEventStringMetadata(event, 'updatedAt') ??
    runtimeEventStringMetadata(event, 'completedAt') ??
    runtimeEventStringMetadata(event, 'startedAt') ??
    runtimeEventStringMetadata(event, 'createdAt') ??
    event.timestamp;
  const parsedTimestamp = Date.parse(timestamp);
  return Number.isNaN(parsedTimestamp) ? 0 : parsedTimestamp;
}

export function runtimeEventIsProjection(event: GraphRuntimeEvent) {
  return event.metadata?.source === 'workflowRuntimeProjection';
}
