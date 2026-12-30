import { isRecord } from '@/lib/utils';
import type { ExecutionEventRecord } from '@/types/runtime';
import { numberValue, stringValue } from './runValues';

export function usageBreakdownEntries(value: unknown) {
  if (!isRecord(value)) {
    return [];
  }
  return Object.entries(value)
    .flatMap(([label, bucket]) => (isRecord(bucket) ? [{ label, bucket }] : []))
    .sort(
      (left, right) =>
        (numberValue(right.bucket.total_tokens) ?? 0) - (numberValue(left.bucket.total_tokens) ?? 0)
    );
}

export type ModelFallbackRecord = {
  primaryProvider: string | null;
  primaryModel: string | null;
  fallbackProvider: string | null;
  fallbackModel: string | null;
  fallbackIndex: number | null;
  agentId: string | null;
  taskId: string | null;
  modelRequestId: string | null;
  eventId: string | null;
  sequence: number | null;
  updatedAt: string | null;
};

export function modelFallbackLabel(provider: string | null, model: string | null) {
  if (provider && model) {
    return `${provider}:${model}`;
  }
  return model ?? provider ?? 'unknown';
}

function modelFallbackRecordFromValue(value: unknown): ModelFallbackRecord | null {
  if (!isRecord(value) || value.used !== true) {
    return null;
  }

  return {
    primaryProvider: stringValue(value.primary_provider),
    primaryModel: stringValue(value.primary_model),
    fallbackProvider: stringValue(value.fallback_provider),
    fallbackModel: stringValue(value.fallback_model),
    fallbackIndex: numberValue(value.fallback_index),
    agentId: stringValue(value.agent_id),
    taskId: stringValue(value.task_id),
    modelRequestId: stringValue(value.model_request_id),
    eventId: stringValue(value.event_id),
    sequence: numberValue(value.sequence),
    updatedAt: stringValue(value.updated_at),
  };
}

export function modelFallbackFromEvent(event: ExecutionEventRecord): ModelFallbackRecord | null {
  const payload = isRecord(event.payload) ? event.payload : {};

  const usage = isRecord(payload.usage) ? payload.usage : {};
  const providerUsage = isRecord(usage.provider_usage) ? usage.provider_usage : {};
  const record =
    event.event_type === 'model.fallback.used'
      ? modelFallbackRecordFromValue({ ...payload, used: true })
      : (modelFallbackRecordFromValue(providerUsage.model_fallback) ??
        modelFallbackRecordFromValue(usage.model_fallback));
  return record
    ? {
        ...record,
        agentId: record.agentId ?? event.agent_id ?? null,
        taskId: record.taskId ?? event.task_id ?? null,
        modelRequestId: record.modelRequestId ?? event.model_request_id ?? null,
        eventId: record.eventId ?? event.id,
        sequence: record.sequence ?? event.sequence,
        updatedAt: record.updatedAt ?? event.timestamp ?? null,
      }
    : null;
}

export function modelFallbackEntries(
  tokenUsage: Record<string, unknown>,
  events: ExecutionEventRecord[]
) {
  const snapshotRecords = Array.isArray(tokenUsage.model_fallbacks)
    ? tokenUsage.model_fallbacks
        .map(modelFallbackRecordFromValue)
        .filter((record): record is ModelFallbackRecord => record !== null)
    : [];

  if (snapshotRecords.length > 0) {
    return snapshotRecords;
  }

  return events
    .filter(
      (event) =>
        event.event_type === 'token.usage.recorded' || event.event_type === 'model.fallback.used'
    )
    .map(modelFallbackFromEvent)
    .filter((record): record is ModelFallbackRecord => record !== null);
}
