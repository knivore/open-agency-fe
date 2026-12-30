import type { ExecutionEventRecord } from '@/types/runtime';

export function formatDate(value?: string | null) {
  return value ? new Date(value).toLocaleString('en-SG', { timeZone: 'Asia/Singapore' }) : '—';
}

export function numberValue(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function governanceEventLabel(eventType: string | null | undefined) {
  switch (eventType) {
    case 'token.usage.recorded':
      return 'Token usage';
    case 'model.fallback.used':
      return 'Model fallback used';
    case 'model.fallback.failed':
      return 'Model fallback failed';
    case 'token.budget.warning':
      return 'Budget warning';
    case 'token.budget.exceeded':
      return 'Budget exceeded';
    case 'context.health.recorded':
      return 'Context health';
    case 'context.compaction.started':
      return 'Compaction started';
    case 'context.compaction.completed':
      return 'Compaction completed';
    case 'context.compaction.failed':
      return 'Compaction failed';
    case 'supervisor.steering.requested':
      return 'Steering requested';
    case 'supervisor.steering.applied':
      return 'Steering applied';
    default:
      return eventType || 'Governance event';
  }
}

export function orderEventsLatestFirst(events: ExecutionEventRecord[]) {
  return [...events].sort((left, right) => {
    if (right.sequence !== left.sequence) {
      return right.sequence - left.sequence;
    }
    return new Date(right.timestamp ?? 0).getTime() - new Date(left.timestamp ?? 0).getTime();
  });
}

export function actorLabel(event: ExecutionEventRecord) {
  return event.actor || event.actor_type || 'system';
}

export function stringValue(value: unknown) {
  return typeof value === 'string' && value.trim() ? value : null;
}

export function stringArrayValue(value: unknown) {
  return Array.isArray(value)
    ? value.flatMap((item) => (typeof item === 'string' && item.trim() ? [item] : []))
    : [];
}
