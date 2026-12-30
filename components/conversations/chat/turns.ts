import type {
  ConversationActivityStatus,
  ConversationActivityEvent,
  ConversationMessage,
  ConversationPostMessageResponse,
  ApprovalRequest,
} from '@/types/conversations';
import {
  sortMessages,
  hasTerminalAssistantTurnMessageAfterCursor,
  hasApprovalAfterCursor,
} from '@/lib/conversationTurnState';
import { assistantProviderLabel } from './context';

export const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'cancelled']);

export const ASYNC_TURN_SLOW_MS = 30_000;

export const ASYNC_TURN_STALE_MS = 120_000;

export const ASYNC_TURN_TICK_MS = 1_000;

export type PendingAsyncTurn = {
  conversationId: string;
  originMessageId: string;
  startedAt: number;
  providerLabel?: string;
};

export type ConversationTurnActivity = {
  turnId: string;
  conversationId: string;
  status: ConversationActivityStatus;
  events: ConversationActivityEvent[];
  draftText: string;
  finalMessageId?: string;
  startedAt?: string;
  completedAt?: string;
};

export function mergeMessage(current: ConversationMessage[], next: ConversationMessage) {
  const existing = current.find((item) => item.id === next.id);
  if (existing) {
    return current.map((item) => (item.id === next.id ? next : item));
  }
  return sortMessages([...current, next]);
}

export function mergeResponseMessages(
  current: ConversationMessage[],
  response: ConversationPostMessageResponse,
  optimisticMessageId?: string
) {
  // A stream may deliver any of these rows before the POST resolves. Drop only
  // the local placeholder and reconcile by server ID in either arrival order.
  let merged = optimisticMessageId
    ? current.filter((message) => message.id !== optimisticMessageId)
    : current;
  for (const row of [
    response.message,
    response.assistant_message,
    response.execution_result_message,
    response.tool_result_message,
  ]) {
    if (row) merged = mergeMessage(merged, row);
  }
  return merged;
}

export function hasAssistantTurnCompletionAfterCursor(
  messages: ConversationMessage[],
  approvals: ApprovalRequest[],
  cursorMessageId: string
) {
  return (
    hasTerminalAssistantTurnMessageAfterCursor(messages, cursorMessageId) ||
    hasApprovalAfterCursor(messages, approvals, cursorMessageId)
  );
}

export function approvalsById(approvalItems: ApprovalRequest[]) {
  return approvalItems.reduce<Record<string, ApprovalRequest>>((accumulator, approval) => {
    accumulator[approval.id] = approval;
    return accumulator;
  }, {});
}

export function pendingAsyncTurnsFromMessages(
  messages: ConversationMessage[],
  approvals: ApprovalRequest[] = []
): PendingAsyncTurn[] {
  const userMessages = messages.filter((message) => message.role === 'user');
  const latest = userMessages.at(-1);
  return userMessages
    .filter((message) => {
      // Older turns need a saved dispatch receipt. Keep the latest-message fallback for legacy chats.
      const status = message.metadata?.voice_dispatch_status;
      return (
        (message === latest ||
          (message.metadata?.input_modality === 'voice' &&
            (status === 'queued' || status === 'started'))) &&
        !hasAssistantTurnCompletionAfterCursor(messages, approvals, message.id)
      );
    })
    .map((message) => {
      const startedAt = new Date(message.created_at).getTime();
      return {
        conversationId: message.conversation_id,
        originMessageId: message.id,
        startedAt: Number.isFinite(startedAt) ? startedAt : Date.now(),
        providerLabel: assistantProviderLabel(message.metadata ?? {}),
      };
    });
}

export function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function formatElapsedDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

export function messageComesAfterCursor(
  messages: ConversationMessage[],
  targetMessageId: string,
  cursorMessageId: string
) {
  let seenCursor = false;
  for (const message of sortMessages(messages)) {
    if (message.id === targetMessageId) {
      return seenCursor;
    }
    if (message.id === cursorMessageId) {
      seenCursor = true;
    }
  }
  return false;
}

export function messageCreatedAfter(message: ConversationMessage, cursor: ConversationMessage) {
  return new Date(message.created_at).getTime() > new Date(cursor.created_at).getTime();
}
