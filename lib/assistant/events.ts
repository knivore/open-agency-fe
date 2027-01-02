export const assistantOpenEvent = 'agency:assistant:open';

export type ChatSelection =
  | { runId: string; eventId: string }
  | { workflowId: string; taskId: string };

export function requestAssistantOpen() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(assistantOpenEvent));
}

export function requestChatSource(selection: ChatSelection) {
  // Only the focused Voice frame may hand a selection to its same-origin shell.
  if (
    window !== window.parent &&
    !window.frameElement?.matches('iframe[data-voice-page][data-assistant-focused=true]')
  )
    return;
  window.parent.dispatchEvent(new CustomEvent(assistantOpenEvent, { detail: selection }));
}
