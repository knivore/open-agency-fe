import type { ConversationMessage, ApprovalRequest } from '@/types/conversations';
import { isRecord } from '@/lib/utils';
import type { ExecutionEventRecord } from '@/types/runtime';
import { sanitizeForDisplay } from './payload';
import { cleanLabel } from './context';
import {
  messageCreatedAfter,
  type PendingAsyncTurn,
  messageComesAfterCursor,
  ASYNC_TURN_STALE_MS,
} from './turns';

export function toolPayloadFromMessage(message: ConversationMessage) {
  if (!isRecord(message.content)) {
    return null;
  }

  const toolName = typeof message.content.tool_name === 'string' ? message.content.tool_name : null;
  const toolId = typeof message.content.tool_id === 'string' ? message.content.tool_id : null;
  const argumentsPayload = isRecord(message.content.arguments)
    ? sanitizeForDisplay(message.content.arguments)
    : null;
  const rawResultPayload = isRecord(message.content.result)
    ? message.content.result
    : (message.content.result ?? null);
  const resultPayload = sanitizeForDisplay(rawResultPayload);

  if (!toolName && !toolId) {
    return null;
  }

  return {
    toolName: toolName || toolId || 'Tool',
    toolId,
    argumentsPayload,
    resultPayload,
    rawResultPayload,
  };
}

function toolMessageIds(message: ConversationMessage) {
  const ids = new Set<string>();
  const addId = (value: unknown) => {
    const id = cleanLabel(value);
    if (id) {
      ids.add(id);
    }
  };
  addId(message.tool_call_id);
  const content = isRecord(message.content) ? message.content : null;
  addId(content?.tool_call_id);
  addId(content?.toolCallId);
  addId(content?.call_id);
  return ids;
}

function toolResultMatchesCall(call: ConversationMessage, result: ConversationMessage) {
  if (result.message_type !== 'tool_result' || !messageCreatedAfter(result, call)) {
    return false;
  }

  const callIds = toolMessageIds(call);
  const resultIds = toolMessageIds(result);
  if (callIds.size > 0 && resultIds.size > 0) {
    return Array.from(callIds).some((id) => resultIds.has(id));
  }

  const callTool = toolPayloadFromMessage(call);
  const resultTool = toolPayloadFromMessage(result);
  if (!callTool || !resultTool) {
    return false;
  }

  return Boolean(
    (callTool.toolId && callTool.toolId === resultTool.toolId) ||
    (callTool.toolName && callTool.toolName === resultTool.toolName)
  );
}

function approvalMatchesToolCall(message: ConversationMessage, approval: ApprovalRequest) {
  if (approval.conversation_id !== message.conversation_id) {
    return false;
  }
  if (approval.origin_message_id === message.id) {
    return true;
  }

  const tool = toolPayloadFromMessage(message);
  const toolLabel = `${tool?.toolName ?? ''} ${tool?.toolId ?? ''}`.toLowerCase();
  const isProposalTool = /\bpropos|workflow[._-]?update|workflow[._-]?create/.test(toolLabel);
  const approvalTime = new Date(approval.created_at).getTime();
  const messageTime = new Date(message.created_at).getTime();
  return (
    isProposalTool &&
    Number.isFinite(approvalTime) &&
    Number.isFinite(messageTime) &&
    approvalTime > messageTime
  );
}

export function toolCallDisplayState({
  message,
  messages,
  approvals,
  pendingMainAgentTurn,
  pendingIsStale,
  pendingTurnInterrupted,
}: {
  message: ConversationMessage;
  messages: ConversationMessage[];
  approvals: ApprovalRequest[];
  pendingMainAgentTurn: PendingAsyncTurn | null;
  pendingIsStale: boolean;
  pendingTurnInterrupted: boolean;
}) {
  if (messages.some((candidate) => toolResultMatchesCall(message, candidate))) {
    return {
      label: 'Completed',
      variant: 'successful' as const,
      detail: null,
      recoverable: false,
    };
  }

  if (approvals.some((approval) => approvalMatchesToolCall(message, approval))) {
    return {
      label: 'Approval requested',
      variant: 'secondary' as const,
      detail: 'The tool produced a human approval request. Review the approval panel above.',
      recoverable: false,
    };
  }

  const callTime = new Date(message.created_at).getTime();
  const callAgeMs = Number.isFinite(callTime) ? Date.now() - callTime : 0;
  const activePendingTurn =
    pendingMainAgentTurn?.conversationId === message.conversation_id &&
    messageComesAfterCursor(messages, message.id, pendingMainAgentTurn.originMessageId);
  const shouldShowNoResult =
    pendingTurnInterrupted ||
    (activePendingTurn && pendingIsStale) ||
    callAgeMs >= ASYNC_TURN_STALE_MS;

  if (shouldShowNoResult) {
    return {
      label: 'No result',
      variant: 'failed' as const,
      detail:
        'No tool result, approval, or assistant response has been saved for this call yet. Check the backend once, or end the turn and send a steering message.',
      recoverable: Boolean(activePendingTurn),
    };
  }

  return {
    label: 'Executing',
    variant: 'secondary' as const,
    detail: null,
    recoverable: false,
  };
}

export function executionPayloadFromMessage(message: ConversationMessage) {
  if (!isRecord(message.content)) {
    return null;
  }

  return {
    executionId:
      typeof message.content.execution_id === 'string'
        ? message.content.execution_id
        : message.execution_id || null,
    workflowId:
      typeof message.content.workflow_id === 'string' ? message.content.workflow_id : null,
    workflowName:
      typeof message.content.workflow_name === 'string' ? message.content.workflow_name : null,
    status: typeof message.content.status === 'string' ? message.content.status : null,
    summary: typeof message.content.summary === 'string' ? message.content.summary : null,
    finalOutput: message.content.final_output,
  };
}

export function timelineEventLabel(eventType: string) {
  return eventType.replace(/[._-]/g, ' ');
}

export function timelineEventSummary(event: ExecutionEventRecord) {
  const payload = isRecord(event.payload) ? event.payload : null;
  const parts: string[] = [];

  const append = (value: unknown) => {
    if (typeof value === 'string' && value.trim()) {
      parts.push(value.trim());
    }
  };

  append(payload?.summary);
  append(payload?.message);
  append(payload?.tool_name);
  append(payload?.task_id ?? event.task_id);
  append(payload?.agent_id ?? event.agent_id);

  return parts.length > 0 ? parts.slice(0, 3).join(' · ') : null;
}
