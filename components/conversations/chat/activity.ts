import type {
  ConversationStreamEvent,
  ConversationActivityEvent,
  ConversationEventApproval,
  ConversationActivityStatus,
  ConversationMessage,
} from '@/types/conversations';
import { isRecord } from '@/lib/utils';
import { cleanLabel } from './context';
import type { ConversationTurnActivity } from './turns';

export const activityEventTypes = new Set<string>([
  'turn.started',
  'turn.completed',
  'turn.failed',
  'turn.cancelled',
  'context.loading',
  'context.loaded',
  'context.compacting',
  'context.compacted',
  'memory.searching',
  'memory.found',
  'memory.writing',
  'planner.started',
  'planner.step',
  'planner.completed',
  'tool_call.started',
  'tool_call.progress',
  'tool_call.completed',
  'tool_call.failed',
  'workflow.proposed',
  'workflow.queued',
  'workflow.running',
  'workflow.completed',
  'approval.requested',
  'approval.resolved',
  'assistant.draft_delta',
  'assistant.summary',
  'assistant.finalizing',
  'artifact.created',
  'file.generated',
  'handoff.started',
  'handoff.completed',
]);

export function isActivityEvent(
  payload: ConversationStreamEvent
): payload is ConversationActivityEvent {
  return activityEventTypes.has(payload.event_type);
}

export function isApprovalStreamEvent(
  payload: ConversationStreamEvent
): payload is ConversationEventApproval {
  return (
    (payload.event_type === 'approval.requested' || payload.event_type === 'approval.resolved') &&
    isRecord(payload.approval)
  );
}

function isTerminalActivityEvent(event: ConversationActivityEvent) {
  return (
    event.event_type === 'turn.completed' ||
    event.event_type === 'turn.failed' ||
    event.event_type === 'turn.cancelled'
  );
}

export function activityEventStatus(event: ConversationActivityEvent): ConversationActivityStatus {
  if (event.status) {
    return event.status;
  }
  if (
    event.event_type.endsWith('.completed') ||
    event.event_type.endsWith('.loaded') ||
    event.event_type.endsWith('.found') ||
    event.event_type === 'approval.resolved' ||
    event.event_type === 'file.generated' ||
    event.event_type === 'artifact.created'
  ) {
    return 'completed';
  }
  if (event.event_type.endsWith('.failed') || event.event_type === 'turn.failed') {
    return 'failed';
  }
  if (event.event_type === 'turn.cancelled') {
    return 'cancelled';
  }
  return 'running';
}

export function activityTitle(event: ConversationActivityEvent) {
  if (event.title?.trim()) {
    return event.title.trim();
  }
  if (event.event_type.startsWith('tool_call.')) {
    const metadata = isRecord(event.metadata) ? event.metadata : null;
    const toolName = cleanLabel(metadata?.tool_name) ?? cleanLabel(metadata?.tool_id);
    if (toolName) {
      if (toolName.includes('workflow.propose')) {
        return 'Preparing workflow proposal';
      }
      if (toolName.includes('agent.propose')) {
        return 'Preparing agent proposal';
      }
      if (toolName.includes('tool.propose')) {
        return 'Preparing tool proposal';
      }
      if (
        toolName.includes('execution.pause') ||
        toolName.includes('execution.resume') ||
        toolName.includes('execution.cancel') ||
        toolName.includes('execution.approve') ||
        toolName.includes('execution.reject')
      ) {
        return 'Controlling run';
      }
      if (
        toolName.includes('execution.get') ||
        toolName.includes('execution.events') ||
        toolName.includes('execution.artifacts') ||
        toolName.includes('execution.approvals')
      ) {
        return 'Reading run state';
      }
      if (toolName.includes('connector.credentials')) {
        return 'Reading connector credentials';
      }
      if (toolName.includes('connector.history')) {
        return 'Reading connector history';
      }
      if (toolName.includes('connector.test')) {
        return 'Testing connector';
      }
      if (toolName.includes('connector.capabilities')) {
        return 'Reading connector capabilities';
      }
    }
  }
  return event.event_type.replace(/[._]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function visibleActivityEvents(events: ConversationActivityEvent[]) {
  return events.filter((event) => {
    if (event.visibility === 'internal') {
      return false;
    }
    return event.event_type !== 'assistant.draft_delta' || Boolean(event.title || event.detail);
  });
}

export function mergeActivityEvent(
  current: Record<string, ConversationTurnActivity>,
  event: ConversationActivityEvent
) {
  if (event.visibility === 'internal') {
    return current;
  }

  const existing = current[event.turn_id];
  const existingEvents = existing?.events ?? [];
  const mergedEvents = existingEvents.some((item) => item.id === event.id)
    ? existingEvents.map((item) => (item.id === event.id ? event : item))
    : [...existingEvents, event];
  const sortedEvents = mergedEvents.sort((left, right) => {
    const leftTime = new Date(left.occurred_at).getTime();
    const rightTime = new Date(right.occurred_at).getTime();
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    return left.id.localeCompare(right.id);
  });
  const terminalStatus = isTerminalActivityEvent(event) ? activityEventStatus(event) : null;
  const draftDelta =
    event.event_type === 'assistant.draft_delta' && typeof event.text_delta === 'string'
      ? event.text_delta
      : '';

  return {
    ...current,
    [event.turn_id]: {
      turnId: event.turn_id,
      conversationId: event.conversation_id,
      // Older servers emit turn.completed after saving an error reply.
      status: existing?.status === 'failed' ? 'failed' : terminalStatus ?? existing?.status ?? 'running',
      events: sortedEvents,
      draftText: `${existing?.draftText ?? ''}${draftDelta}`,
      finalMessageId: event.message_id ?? existing?.finalMessageId,
      startedAt:
        existing?.startedAt ??
        (event.event_type === 'turn.started' ? event.occurred_at : undefined),
      completedAt: isTerminalActivityEvent(event) ? event.occurred_at : existing?.completedAt,
    },
  };
}

export function attachFinalMessageToLatestTurn(
  current: Record<string, ConversationTurnActivity>,
  message: ConversationMessage
) {
  if (message.role !== 'assistant') {
    return current;
  }

  const metadataTurnId =
    message.metadata && typeof message.metadata.turn_id === 'string'
      ? message.metadata.turn_id
      : null;
  const candidates = Object.values(current)
    .filter((turn) => turn.conversationId === message.conversation_id)
    .filter((turn) => !turn.finalMessageId || turn.finalMessageId === message.id)
    .filter((turn) => (metadataTurnId ? turn.turnId === metadataTurnId : true))
    .sort((left, right) => {
      const leftTime = new Date(left.completedAt ?? left.startedAt ?? '1970-01-01').getTime();
      const rightTime = new Date(right.completedAt ?? right.startedAt ?? '1970-01-01').getTime();
      return rightTime - leftTime;
    });
  const turn = candidates[0];
  if (!turn) {
    return current;
  }

  return {
    ...current,
    [turn.turnId]: {
      ...turn,
      status:
        message.metadata?.error === 'model_timeout' || message.metadata?.error === 'model_unavailable'
          ? 'failed'
          : turn.status === 'running'
            ? 'completed'
            : turn.status,
      finalMessageId: message.id,
      completedAt: turn.completedAt ?? message.created_at,
    },
  };
}

export function activityForMessage(
  message: ConversationMessage,
  activities: Record<string, ConversationTurnActivity>
) {
  return Object.values(activities).find((turn) => turn.finalMessageId === message.id) ?? null;
}

export function latestRunningActivity(
  conversationId: string,
  activities: Record<string, ConversationTurnActivity>,
  turnId: string
) {
  return (
    Object.values(activities)
      .filter((turn) => turn.conversationId === conversationId && turn.turnId === turnId)
      .filter((turn) => turn.status === 'running' || !turn.finalMessageId)
      .sort((left, right) => {
        const leftTime = new Date(
          left.startedAt ?? left.events[0]?.occurred_at ?? '1970-01-01'
        ).getTime();
        const rightTime = new Date(
          right.startedAt ?? right.events[0]?.occurred_at ?? '1970-01-01'
        ).getTime();
        return rightTime - leftTime;
      })[0] ?? null
  );
}
