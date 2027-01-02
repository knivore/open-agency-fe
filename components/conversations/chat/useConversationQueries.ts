import { useQuery, useMutation } from '@tanstack/react-query';
import { assistantProviderMetadata } from '@/lib/assistant/providerManifest';
import { useMemo, useState, useEffect } from 'react';
import { toast } from 'sonner';
import type { ConversationMessage, Conversation } from '@/types/conversations';
import { conversationsApi } from '@/lib/api/backend/conversations';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { personasApi } from '@/lib/api/backend/personas';
import type { JsonObject } from '@/types/api';
import type { ConversationState } from './useConversationState';
import type { ConversationActivity } from './useConversationActivity';
import {
  assistantPageTarget,
  assistantContextPromptSuggestions,
  codingPromptSuggestions,
  defaultAssistantPromptSuggestions,
  workflowIdFromAssistantMetadata,
  workflowIdsFromConversation,
} from './context';
import { conversationDisplayTitle } from './conversationLabels';
import { channelTargetPromptForConversation, providerTargetComplete } from './channelTargets';
import { isInvokablePersona, trailingPersonaMentionQuery } from './mentions';
import { ASYNC_TURN_TICK_MS } from './turns';

// Approval messages always form their own group and remain outside collapsed tool activity.
function groupTranscriptMessages(messages: readonly ConversationMessage[]) {
  const groups: {
    id: string;
    tools: boolean;
    rows: { message: ConversationMessage; index: number }[];
  }[] = [];
  messages.forEach((message, index) => {
    const tools = message.message_type === 'tool_call' || message.message_type === 'tool_result';
    const last = groups[groups.length - 1];
    if (tools && last?.tools) last.rows.push({ message, index });
    else groups.push({ id: message.id, tools, rows: [{ message, index }] });
  });
  return groups;
}

export function useConversationQueries(
  sessionState: ConversationState,
  activity: ConversationActivity
) {
  const {
    conversation,
    contextMetadata,
    codingProject,
    historySearch,
    messages,
    turnActivities,
    dismissedChannelTargetPromptKey,
    setConversation,
    queryClient,
    setDismissedChannelTargetPromptKey,
    input,
    voiceFirst,
    bottomRef,
    companion,
    historyOpen,
    messageInputRef,
    transcriptRef,
    transcriptVisible,
    setPendingTurnNow,
    lastContextUsageAlertRef,
    messagesRef,
    latestMessageIdRef,
  } = sessionState;
  const { isPopup, managedTurn } = activity;

  const conversationsQuery = useQuery({
    queryKey: ['backendConversations'],
    queryFn: () => conversationsApi.listConversations(),
  });
  // A closed voice companion has no visible history inspector. Keep its
  // metadata requests off the audio path and fetch when the user opens it.
  const showInspector = !companion || companion.expanded;
  const compactPacksQuery = useQuery({
    queryKey: ['conversationCompactPacks', conversation?.id],
    queryFn: () =>
      conversation
        ? conversationsApi.listCompactPacks(conversation.id, { limit: 20 })
        : Promise.resolve({ items: [] }),
    enabled: Boolean(conversation?.id) && showInspector,
  });
  const contextUsageQuery = useQuery({
    queryKey: ['conversationContextUsage', conversation?.id, activity.latestConversationMessageId],
    queryFn: () =>
      conversation ? conversationsApi.getContextUsage(conversation.id) : Promise.resolve(null),
    enabled: Boolean(conversation?.id) && (showInspector || (!isPopup && !sessionState.voiceSubmitting &&
      !managedTurn && activity.playback === 'idle')),
  });
  const personasQuery = useQuery({
    queryKey: queryKeys.backendPersonas(),
    queryFn: () => personasApi.listPersonas(),
    staleTime: 60 * 1000,
    retry: 1,
  });

  function currentContextMetadata(): JsonObject {
    // A typed question about a pinned record must not inherit another page's actions.
    const source = sessionState.chatSource;
    if (source) return { page_context: source, ...assistantProviderMetadata(source) };
    const metadata = contextMetadata?.() ?? {};
    const page = metadata.page_context;
    if (page && typeof page === 'object' && !Array.isArray(page)) {
      const view = sessionState.pageSnapshot.current()?.view;
      if (view) return { ...metadata, page_context: { ...page, view } };
    } else if (sessionState.desktop.current) {
      return { ...metadata, page_context: sessionState.pageSnapshot.current() };
    }
    return metadata;
  }

  const currentContext = contextMetadata?.() ?? {};
  const currentAssistantPageTarget = assistantPageTarget(currentContext);
  const contextualPromptSuggestions = assistantContextPromptSuggestions(currentContext);
  const visiblePromptSuggestions = codingProject
    ? codingPromptSuggestions
    : contextualPromptSuggestions.length > 0
      ? contextualPromptSuggestions
      : defaultAssistantPromptSuggestions;
  // Normalize to a primitive before using this ID in mutable context-suppression sets.
  const currentWorkflowContextId =
    String(workflowIdFromAssistantMetadata(currentContext) || '') || null;
  const conversationItems = useMemo(
    () =>
      (conversationsQuery.data?.items ?? [])
        .filter((item) =>
          codingProject
            ? item.metadata?.coding_workspace === codingProject
            : !item.metadata?.coding_workspace
        )
        .sort(
          (left, right) =>
            new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime()
        ),
    [codingProject, conversationsQuery.data?.items]
  );
  const visibleConversationItems = conversationItems.filter((item) =>
    (conversationDisplayTitle(item) + ' ' + item.id + ' ' + item.channel_type)
      .toLowerCase()
      .includes(historySearch.trim().toLowerCase())
  );
  const transcriptGroups = useMemo(() => groupTranscriptMessages(messages), [messages]);
  const channelTargetPrompt = useMemo(
    () => channelTargetPromptForConversation(conversation?.id, messages, turnActivities),
    [conversation?.id, messages, turnActivities]
  );
  const showChannelTargetPanel = Boolean(
    conversation &&
    channelTargetPrompt &&
    !providerTargetComplete(
      conversation,
      channelTargetPrompt.provider ?? conversation.channel_type
    ) &&
    dismissedChannelTargetPromptKey !== channelTargetPrompt.key &&
    // Workflow-scoped popup chats still need the delivery-target modal so operators can
    // finish the integration handoff without leaving the workflow surface.
    (!isPopup || Boolean(currentWorkflowContextId))
  );
  const channelTargetMutation = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      if (!conversation) {
        throw new Error('Open a conversation before saving a channel target.');
      }
      return conversationsApi.updateConversation(conversation.id, patch);
    },
    onSuccess: (updated) => {
      setConversation(updated);
      queryClient.setQueryData(['backendConversation', updated.id], updated);
      queryClient.setQueryData(
        ['backendConversations'],
        (current: { items?: Conversation[] } | undefined) => ({
          ...(current ?? {}),
          items: (current?.items ?? []).map((item) => (item.id === updated.id ? updated : item)),
        })
      );
      toast.success('Conversation channel target saved.', { position: 'top-right' });
      if (channelTargetPrompt) {
        setDismissedChannelTargetPromptKey(channelTargetPrompt.key);
      }
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to save channel target.', {
        position: 'top-right',
      });
    },
  });
  const invokablePersonas = useMemo(
    () =>
      (personasQuery.data?.items ?? [])
        .filter(isInvokablePersona)
        .sort((left, right) => left.slug.localeCompare(right.slug)),
    [personasQuery.data?.items]
  );
  const personaMentionQuery = trailingPersonaMentionQuery(input);
  const personaAutocompleteOptions = useMemo(() => {
    if (personaMentionQuery === null) {
      return [];
    }
    return invokablePersonas
      .filter((persona) => persona.slug.toLowerCase().startsWith(personaMentionQuery))
      .slice(0, 6);
  }, [invokablePersonas, personaMentionQuery]);
  const [workflowApprovalConversationRef, setWorkflowApprovalConversationRef] = useState<{
    workflowId: string;
    conversationId: string;
  } | null>(null);
  const workflowMetadataConversation = currentWorkflowContextId
    ? (conversationItems.find((item) =>
        workflowIdsFromConversation(item).has(currentWorkflowContextId)
      ) ?? null)
    : null;
  const workflowApprovalConversation =
    currentWorkflowContextId &&
    workflowApprovalConversationRef?.workflowId === currentWorkflowContextId
      ? (conversationItems.find(
          (item) => item.id === workflowApprovalConversationRef.conversationId
        ) ?? null)
      : null;
  const workflowRelatedConversation = workflowMetadataConversation ?? workflowApprovalConversation;

  useEffect(() => {
    if (!voiceFirst) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activity.pendingMainAgentTurn, turnActivities, voiceFirst, bottomRef]);

  const latestMessageId = messages.at(-1)?.id;
  useEffect(() => {
    // Touch users should be able to read the chat before opening the keyboard.
    if (companion?.expanded && !historyOpen && window.matchMedia?.('(pointer: fine)').matches) {
      messageInputRef.current?.focus({ preventScroll: true });
    }
  }, [companion?.expanded, historyOpen, messageInputRef]);
  useEffect(() => {
    // Scroll only the transcript. Moving the entire page would hide the ring.
    const log = transcriptRef.current;
    if (voiceFirst && transcriptVisible && log) log.scrollTop = log.scrollHeight;
  }, [transcriptVisible, latestMessageId, voiceFirst, transcriptRef]);

  useEffect(() => {
    if (!managedTurn) {
      return undefined;
    }
    const interval = window.setInterval(() => {
      setPendingTurnNow(Date.now());
    }, ASYNC_TURN_TICK_MS);
    return () => window.clearInterval(interval);
  }, [managedTurn, setPendingTurnNow]);

  useEffect(() => {
    const usage = contextUsageQuery.data;
    if (
      isPopup ||
      !conversation?.id ||
      !usage?.compact_recommended ||
      usage.usage_percent == null
    ) {
      return;
    }
    const alertKey = `${conversation.id}:${usage.status}:${Math.floor(usage.estimated_context_tokens / 1000)}`;
    if (lastContextUsageAlertRef.current === alertKey) {
      return;
    }
    lastContextUsageAlertRef.current = alertKey;
    const message = `Conversation context is ${usage.usage_percent.toFixed(1)}% full for ${
      usage.model_profile?.model ?? 'the selected model'
    }. If you need more room, use Compact to summarize older messages.`;
    if (usage.status === 'critical' || usage.status === 'overflow') {
      toast.error(message);
    } else {
      toast.warning(message);
    }
  }, [conversation?.id, contextUsageQuery.data, isPopup, lastContextUsageAlertRef]);

  useEffect(() => {
    messagesRef.current = messages;
    latestMessageIdRef.current = messages[messages.length - 1]?.id;
  }, [messages, latestMessageIdRef, messagesRef]);

  return {
    currentWorkflowContextId,
    conversationsQuery,
    workflowMetadataConversation,
    conversationItems,
    setWorkflowApprovalConversationRef,
    currentContext,
    workflowRelatedConversation,
    compactPacksQuery,
    contextUsageQuery,
    currentContextMetadata,
    invokablePersonas,
    visibleConversationItems,
    currentAssistantPageTarget,
    showChannelTargetPanel,
    channelTargetPrompt,
    channelTargetMutation,
    visiblePromptSuggestions,
    transcriptGroups,
    contextualPromptSuggestions,
    personaAutocompleteOptions,
    personasQuery,
  };
}

export type ConversationQueries = ReturnType<typeof useConversationQueries>;
