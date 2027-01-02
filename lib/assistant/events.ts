export const assistantOpenEvent = 'agency:assistant:open';
export const voiceSeekEvent = 'agency:voice:seek';

// A workflow replay has its own query cache inside the Voice iframe. Keep
// selection in that player, without navigating the frame or loading another run.
export function focusedReplay() {
  const frame = document.querySelector<HTMLIFrameElement>(
    'iframe[data-voice-page][data-assistant-focused=true]'
  );
  const strips = frame?.contentDocument?.querySelectorAll<HTMLElement>(
    '[data-voice-replay]'
  );
  const strip = strips?.length === 1 ? strips[0] : undefined;
  const runId = strip?.dataset.voiceReplay;
  if (!strip || !runId || !strip.getClientRects().length) return;
  return { strip, runId };
}

export function seekFocusedReplay(
  target: ReturnType<typeof focusedReplay>,
  sequence: number
) {
  const current = focusedReplay();
  if (
    !target ||
    target.strip !== current?.strip ||
    target.runId !== current.runId
  )
    return false;
  return !current.strip.dispatchEvent(
    new CustomEvent(voiceSeekEvent, {
      cancelable: true,
      detail: { runId: current.runId, sequence },
    })
  );
}

export type ChatSelection =
  | { runId: string; eventId: string }
  | { workflowId: string; taskId: string };

export function requestAssistantOpen() {
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event(assistantOpenEvent));
}

export function requestChatSource(selection: ChatSelection) {
  // Only the focused Voice frame may hand a selection to its same-origin shell.
  if (
    window !== window.parent &&
    !window.frameElement?.matches(
      'iframe[data-voice-page][data-assistant-focused=true]'
    )
  )
    return;
  window.parent.dispatchEvent(
    new CustomEvent(assistantOpenEvent, { detail: selection })
  );
}
