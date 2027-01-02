import type { PersonaDefinition } from '@/types/personas';
import type { GoalOperatorSummary } from '@/types/goals';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { documentsApi } from '@/lib/api/backend/documents';
import type { ConversationMessage } from '@/types/conversations';
import { conversationsApi } from '@/lib/api/backend/conversations';
import type { ConversationState } from './useConversationState';
import type { ConversationActivity } from './useConversationActivity';
import type { VoiceSubmission } from './useVoiceSubmission';
import type { ConversationDocuments } from './useConversationDocuments';
import type { ConversationNavigation } from './useConversationNavigation';
import type { ConversationQueries } from './useConversationQueries';
import {
  replaceTrailingPersonaMention,
  replaceTrailingGoalMention,
  personaMentionsFromText,
  goalMentionsFromText,
} from './mentions';
import { conversationDocumentNote } from './conversationLabels';
import { mergeMessage } from './turns';

export function useConversationActions(
  sessionState: ConversationState,
  activity: ConversationActivity,
  voice: VoiceSubmission,
  documents: ConversationDocuments,
  navigation: ConversationNavigation,
  queries: ConversationQueries
) {
  const {
    setInput,
    messageInputRef,
    setSelectedGoalId,
    setSelectedGoalSummary,
    voiceSubmitting,
    voiceFile,
    setLiveRecordingError,
    input,
    selectedDocument,
    selectedDocumentMode,
    setError,
    selectedGoalSummary,
    desktop,
    queryClient,
    setVoiceTextOpen,
    startTransition,
    codingWorkspace,
    mainAgentId,
    setDocumentsDrawerOpen,
    optimisticMessageSequenceRef,
    setMessages,
    setConversation,
    setSelectedDocument,
    setSelectedDocumentMode,
  } = sessionState;
  const { pendingMainAgentTurn, preparePlayback, clearVoiceErrors } = activity;
  const { submitVoice, applyPostedMessage } = voice;
  const { clearSelectedDocument } = documents;
  const { ensureConversation } = navigation;
  const { currentContextMetadata, invokablePersonas, conversationsQuery } = queries;

  function selectPromptSuggestion(prompt: string) {
    setInput(prompt);
    window.setTimeout(() => messageInputRef.current?.focus(), 0);
  }

  function selectPersonaMention(persona: PersonaDefinition) {
    setInput((current) => {
      if (new RegExp(`(^|\\s)@${persona.slug}(\\s|$)`, 'i').test(current)) {
        return current;
      }
      return replaceTrailingPersonaMention(current, persona.slug);
    });
    window.setTimeout(() => messageInputRef.current?.focus(), 0);
  }

  function selectGoalMention(goal: GoalOperatorSummary | null) {
    setSelectedGoalId(goal?.goal.id ?? null);
    setSelectedGoalSummary(goal);
    if (goal) {
      setInput((current) => replaceTrailingGoalMention(current, goal));
      window.setTimeout(() => messageInputRef.current?.focus(), 0);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (voiceSubmitting) return;
    if (voiceFile) {
      if (!pendingMainAgentTurn) {
        setLiveRecordingError(null);
        preparePlayback();
        void submitVoice({ file: voiceFile });
      }
      return;
    }
    const trimmed = input.trim();
    const documentToUpload = selectedDocument;
    const documentUploadMode = selectedDocumentMode;
    if (!trimmed && !documentToUpload) {
      return;
    }

    clearVoiceErrors();
    setLiveRecordingError(null);
    setError(null);
    setInput('');
    clearSelectedDocument();

    if (
      !documentToUpload &&
      !selectedGoalSummary &&
      desktop.accept(
        trimmed,
        queryClient.getQueryData<Awaited<ReturnType<typeof workflowsApi.listWorkflows>>>(
          queryKeys.backendWorkflowList()
        )?.items
      )
    ) {
      setVoiceTextOpen(false);
      return;
    }

    startTransition(() => {
      void (async () => {
        let optimisticMessageId: string | null = null;
        try {
          const messageMetadata = currentContextMetadata();
          const targetConversation = await ensureConversation();
          if (codingWorkspace) messageMetadata.coding_mode = codingWorkspace.mode;
          const personaMentions = personaMentionsFromText(trimmed, invokablePersonas);
          if (personaMentions.length > 0) {
            messageMetadata.persona_mentions = personaMentions;
            messageMetadata.invoked_persona_slug = personaMentions[0].persona_slug;
          }
          if (selectedGoalSummary) {
            messageMetadata.goal_id = selectedGoalSummary.goal.id;
            messageMetadata.goal_objective = selectedGoalSummary.goal.objective;
            messageMetadata.goal_status = selectedGoalSummary.goal.status;
          }
          const goalMentions = goalMentionsFromText(trimmed, selectedGoalSummary);
          if (goalMentions.length > 0) {
            messageMetadata.goal_mentions = goalMentions;
            messageMetadata.invoked_goal_id = selectedGoalSummary?.goal.id;
          }
          if (/(^|\s)@goal(\s|$|:)/i.test(trimmed)) {
            messageMetadata.goal_intent = true;
          }
          let messageTextToSend = trimmed;
          if (documentToUpload) {
            const ingestion = await documentsApi.ingestDocument({
              file: documentToUpload,
              scope: 'conversation',
              conversationId: targetConversation.id,
              agentId: mainAgentId ?? undefined,
              tags: ['chat-upload', 'assistant', `conversation:${targetConversation.id}`],
              autoIntelligence: true,
              allowScopeSuggestion: false,
              allowAgentSuggestion: false,
              purpose: 'conversation',
              uploadMode: documentUploadMode,
            });
            if (documentUploadMode !== 'context') {
              await queryClient.invalidateQueries({ queryKey: queryKeys.backendMemories() });
              setDocumentsDrawerOpen(true);
            }
            if (ingestion.context_attachment_id) {
              messageMetadata.context_attachment_ids = [ingestion.context_attachment_id];
            }
            const documentNote = conversationDocumentNote(ingestion, documentUploadMode);
            messageTextToSend = messageTextToSend
              ? `${messageTextToSend}\n\n${documentNote}`
              : documentNote;
          }
          optimisticMessageSequenceRef.current += 1;
          optimisticMessageId = [
            'optimistic-user',
            targetConversation.id,
            Date.now(),
            optimisticMessageSequenceRef.current,
          ].join('-');
          const optimisticMessage: ConversationMessage = {
            id: optimisticMessageId,
            conversation_id: targetConversation.id,
            role: 'user',
            message_type: 'user_text',
            plain_text: messageTextToSend,
            content: { text: messageTextToSend },
            metadata: messageMetadata,
            created_at: new Date().toISOString(),
          };
          setMessages((current) => mergeMessage(current, optimisticMessage));

          const response = await conversationsApi.postMessage(targetConversation.id, {
            message: {
              role: 'user',
              message_type: 'user_text',
              plain_text: messageTextToSend,
              content: { text: messageTextToSend },
              metadata: messageMetadata,
            },
            response_mode: 'async',
          });

          const submittedOptimisticMessageId = optimisticMessageId;
          applyPostedMessage(
            targetConversation.id,
            response,
            submittedOptimisticMessageId,
            messageMetadata
          );
          optimisticMessageId = null;
          sessionState.clearSource?.();
          const refreshed = await conversationsApi.getConversation(targetConversation.id);
          setConversation(refreshed);
          void conversationsQuery.refetch();
        } catch (submitError) {
          console.error('Failed to send conversation message', submitError);
          if (optimisticMessageId) {
            setMessages((current) =>
              current.filter((message) => message.id !== optimisticMessageId)
            );
          }
          setError(submitError instanceof Error ? submitError.message : 'Failed to send message.');
          setInput(trimmed);
          setSelectedDocument(documentToUpload);
          setSelectedDocumentMode(documentUploadMode);
        }
      })();
    });
  }

  return {
    selectPromptSuggestion,
    handleApprovalDecision: voice.handleApprovalDecision,
    handleSubmit,
    selectGoalMention,
    selectPersonaMention,
  };
}

export type ConversationActions = ReturnType<typeof useConversationActions>;
