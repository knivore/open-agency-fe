'use client';

import { MessageSquare } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { safeRecordId, timelineHref } from '@/lib/executionLinks';
import { requestChatSource, type ChatSelection } from '@/lib/assistant/events';
import type { AssistantPageContextSnapshot } from './AssistantPageContext';

// Rebuild the canonical link on receipt. An embedded page cannot supply arbitrary
// destinations, private labels, payloads or approval targets to the main chat.
export function chatSource(input: unknown): AssistantPageContextSnapshot | undefined {
  if (!input || typeof input !== 'object') return;
  const { runId, eventId, workflowId, taskId } = input as Record<string, unknown>;
  const updatedAt = new Date().toISOString();
  if (safeRecordId(runId) && safeRecordId(eventId)) {
    const route = timelineHref(runId, eventId);
    return {
      surface: 'runs.detail',
      title: `Event ${eventId} · Run ${runId}`,
      route,
      pathname: route.split('?')[0],
      selection: { runId, eventId },
      updatedAt,
    };
  }
  if (safeRecordId(workflowId) && safeRecordId(taskId)) {
    const pathname = '/workflows/' + encodeURIComponent(workflowId);
    return {
      surface: 'workflow.detail',
      title: `Task ${taskId} · ${workflowId}`,
      pathname,
      route: pathname + '?' + new URLSearchParams({ task: taskId }),
      selection: { workflowId, taskId },
      updatedAt,
    };
  }
}

export function ContinueInChat({ selection }: { selection: ChatSelection }) {
  if (!chatSource(selection)) return null;
  return (
    <Button
      data-assistant-ui
      type="button"
      size="sm"
      variant="outline"
      onClick={() => {
        if (document.fullscreenElement) void document.exitFullscreen();
        requestChatSource(selection);
      }}
    >
      <MessageSquare aria-hidden /> Continue in Chat
    </Button>
  );
}
