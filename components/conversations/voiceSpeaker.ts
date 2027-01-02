import type {
  ConversationMessage,
  ConversationSpeechMode,
} from '@/types/conversations';
import { safeRecordId } from '@/lib/executionLinks';

export type PlayingMessage = {
  conversationId: string;
  messageId: string;
  mode?: ConversationSpeechMode;
};

export type VoiceSpeaker = {
  id: string;
  name?: string;
  runId?: string;
  workflowId?: string;
};

function label(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

// A role, a mention, and the agent currently running a task are all distinct
// from authorship. Only the saved assistant reply can identify its speaker.
export function replyAgent(
  message?: ConversationMessage,
  mainId?: string | null
): VoiceSpeaker | undefined {
  if (
    message?.role !== 'assistant' ||
    message.message_type !== 'assistant_text'
  )
    return;
  const data = message.metadata;
  if (!data) return;
  const id = data.speaker_agent_id ?? data.agent_id;
  if (
    !safeRecordId(id) ||
    id === mainId ||
    (data.agent_id != null && data.agent_id !== id)
  )
    return;
  return {
    id,
    name: label(data.agent_name) ?? label(data.persona_slug),
    runId: message.execution_id ?? undefined,
    workflowId: label(data.workflow_id),
  };
}

export function identifySpeaker(
  playing: PlayingMessage | undefined,
  messages: ConversationMessage[],
  conversationId?: string,
  mainId?: string | null
) {
  if (!playing || playing.conversationId !== conversationId) return;
  const { mode, messageId } = playing;
  // Review prompts and progress cues can reuse a message ID.
  if (mode && mode !== 'spell' && mode !== 'continuation') return;
  const message = messages.find(
    (item) => item.id === messageId && item.conversation_id === conversationId
  );
  if (message) return { message, speaker: replyAgent(message, mainId) };
}
