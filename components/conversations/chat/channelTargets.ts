import {
  type LucideIcon,
  Globe2,
  Braces,
  SendHorizontal,
  Hash,
  Smartphone,
  Cable,
} from 'lucide-react';
import type {
  Conversation,
  ConversationActivityEvent,
  ConversationMessage,
} from '@/types/conversations';
import type { JsonObject } from '@/types/api';
import { isRecord } from '@/lib/utils';
import type { ConversationTurnActivity } from './turns';

type ChannelTargetPrompt = {
  key: string;
  reason: string;
  provider?: Conversation['channel_type'];
};

const channelTargetPromptMetadataKeys = [
  'channel_target_prompt',
  'requires_channel_target',
  'delivery_target_required',
  'integration_target_required',
  'needs_delivery_target',
];

const channelTargetPromptPattern =
  /\b(channel target|delivery target|delivery destination|discord channel|discord destination|telegram chat|whatsapp recipient)\b/i;

function channelProviderFromValue(value: unknown): Conversation['channel_type'] | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized.includes('discord')) {
    return 'discord';
  }
  if (normalized.includes('telegram')) {
    return 'telegram';
  }
  if (normalized.includes('whatsapp') || normalized.includes('wa_id')) {
    return 'whatsapp';
  }
  if (normalized === 'web' || normalized === 'api' || normalized === 'other') {
    return normalized;
  }
  return undefined;
}

function channelProviderFromMetadata(metadata: JsonObject | null | undefined) {
  if (!metadata) {
    return undefined;
  }
  const channelTarget = isRecord(metadata.channel_target) ? metadata.channel_target : null;
  return (
    channelProviderFromValue(channelTarget?.provider) ??
    channelProviderFromValue(channelTarget?.channel_type) ??
    channelProviderFromValue(metadata.provider) ??
    channelProviderFromValue(metadata.channel_type) ??
    channelProviderFromValue(metadata.delivery_provider)
  );
}

function channelProviderFromText(text: string) {
  return channelProviderFromValue(text);
}

function activityPromptText(event: ConversationActivityEvent) {
  return [event.title, event.detail, event.text_delta].filter(Boolean).join(' ');
}

function metadataRequestsChannelTarget(metadata: JsonObject | null | undefined) {
  if (!metadata) {
    return false;
  }
  if (
    channelTargetPromptMetadataKeys.some((key) => {
      const value = metadata[key];
      return (
        value === true || (typeof value === 'string' && value.trim().toLowerCase() !== 'false')
      );
    })
  ) {
    return true;
  }
  const channelTarget = isRecord(metadata.channel_target) ? metadata.channel_target : null;
  return channelTarget?.prompt === true || channelTarget?.required === true;
}

function messagePlainText(message: ConversationMessage) {
  if (message.plain_text) {
    return message.plain_text;
  }
  return isRecord(message.content) && typeof message.content.text === 'string'
    ? message.content.text
    : '';
}

function channelTargetPromptFromMessage(message: ConversationMessage): ChannelTargetPrompt | null {
  if (message.role === 'user') {
    return null;
  }
  const metadata = isRecord(message.metadata) ? message.metadata : null;
  if (
    metadataRequestsChannelTarget(metadata) ||
    channelTargetPromptPattern.test(messagePlainText(message))
  ) {
    return {
      key: `message:${message.id}`,
      reason: 'Requested by the agent for integration delivery.',
      provider:
        channelProviderFromMetadata(metadata) ?? channelProviderFromText(messagePlainText(message)),
    };
  }
  return null;
}

export function channelTargetPromptForConversation(
  conversationId: string | null | undefined,
  messages: ConversationMessage[],
  activities: Record<string, ConversationTurnActivity>
): ChannelTargetPrompt | null {
  if (!conversationId) {
    return null;
  }

  const activityPrompt = Object.values(activities)
    .filter((activity) => activity.conversationId === conversationId)
    .flatMap((activity) => activity.events)
    .reverse()
    .find((event) => {
      const metadata = isRecord(event.metadata) ? event.metadata : null;
      return (
        metadataRequestsChannelTarget(metadata) ||
        channelTargetPromptPattern.test(activityPromptText(event))
      );
    });

  if (activityPrompt) {
    const metadata = isRecord(activityPrompt.metadata) ? activityPrompt.metadata : null;
    const eventText = activityPromptText(activityPrompt);
    return {
      key: `activity:${activityPrompt.id}`,
      reason: 'Requested by the agent while updating an integration.',
      provider: channelProviderFromMetadata(metadata) ?? channelProviderFromText(eventText),
    };
  }

  // Channel-target requests can be persisted as tool/system messages before a final assistant reply.
  const latestPromptMessage = [...messages].reverse().find((message) => {
    if (message.conversation_id !== conversationId) {
      return false;
    }
    return Boolean(channelTargetPromptFromMessage(message));
  });
  if (!latestPromptMessage) {
    return null;
  }

  const prompt = channelTargetPromptFromMessage(latestPromptMessage);
  if (!prompt?.provider) {
    const latestUserMessage = [...messages]
      .reverse()
      .find((message) => message.conversation_id === conversationId && message.role === 'user');
    const provider = latestUserMessage
      ? channelProviderFromText(messagePlainText(latestUserMessage))
      : undefined;
    return prompt && provider ? { ...prompt, provider } : prompt;
  }

  return prompt;
}

export type ChannelProvider = Conversation['channel_type'];

export const channelProviderOptions: Array<{
  value: ChannelProvider;
  label: string;
  Icon: LucideIcon;
}> = [
  { value: 'web', label: 'Web', Icon: Globe2 },
  { value: 'api', label: 'API', Icon: Braces },
  { value: 'telegram', label: 'Telegram', Icon: SendHorizontal },
  { value: 'discord', label: 'Discord', Icon: Hash },
  { value: 'whatsapp', label: 'WhatsApp', Icon: Smartphone },
  { value: 'other', label: 'Other', Icon: Cable },
];

export function providerTargetComplete(
  conversation: Conversation | null | undefined,
  provider: ChannelProvider | undefined
) {
  if (!conversation || !provider || conversation.channel_type !== provider) {
    return false;
  }
  if (provider === 'discord' || provider === 'telegram') {
    return Boolean(conversation.channel_thread_id?.trim());
  }
  if (provider === 'whatsapp') {
    return Boolean(conversation.channel_user_id?.trim());
  }
  return Boolean(conversation.channel_thread_id?.trim() || conversation.channel_user_id?.trim());
}
