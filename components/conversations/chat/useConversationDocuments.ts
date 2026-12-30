import { toast } from 'sonner';
import { conversationsApi } from '@/lib/api/backend/conversations';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { MemoryRecord } from '@/types/memory';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { workflowFromCompactPack } from '@/lib/workflows/compactPackWorkflow';
import type { ConversationState } from './useConversationState';
import type { ConversationQueries } from './useConversationQueries';
import type { ConversationNavigation } from './useConversationNavigation';
import type { ConversationActivity } from './useConversationActivity';
import {
  type CompactFormState,
  compactTokenBudget,
  splitCompactList,
  compactPackTitle,
  compactPackMode,
} from './compactContext';
import { CHAT_AUDIO_EXTENSIONS } from './voiceUploads';

export function useConversationDocuments(
  sessionState: ConversationState,
  queries: ConversationQueries,
  navigation: ConversationNavigation,
  activity: ConversationActivity
) {
  const {
    setCompactForm,
    setCompactError,
    compactForm,
    conversation,
    setCompactWorking,
    setCompactResult,
    queryClient,
    setInput,
    setCompactPanelOpen,
    router,
    setSelectedDocument,
    setSelectedDocumentMode,
    documentInputRef,
    setError,
    setVoiceFile,
  } = sessionState;
  const { compactPacksQuery, contextUsageQuery } = queries;
  const { handleNewConversation } = navigation;
  const { clearVoiceErrors } = activity;

  function updateCompactForm(patch: Partial<CompactFormState>) {
    setCompactForm((current) => ({ ...current, ...patch }));
    setCompactError(null);
  }

  function compactPayload(persist: boolean) {
    const tokenBudget = compactTokenBudget(compactForm);
    if (tokenBudget < 100 || tokenBudget > 8000) {
      throw new Error('Token budget must be between 100 and 8000.');
    }
    const recentMessageLimit = Number.parseInt(compactForm.recentMessageLimit, 10);
    if (
      !Number.isFinite(recentMessageLimit) ||
      recentMessageLimit < 0 ||
      recentMessageLimit > 200
    ) {
      throw new Error('Recent raw turns must be between 0 and 200.');
    }
    if (
      compactForm.sourceRange === 'selected' &&
      (!compactForm.sourceMessageStartId || !compactForm.sourceMessageEndId)
    ) {
      throw new Error('Select a start and end message for selected range compaction.');
    }

    return {
      mode: compactForm.mode,
      token_budget: tokenBudget,
      format: 'markdown' as const,
      source_range: compactForm.sourceRange,
      source_message_start_id:
        compactForm.sourceRange === 'selected' ? compactForm.sourceMessageStartId : null,
      source_message_end_id:
        compactForm.sourceRange === 'selected' ? compactForm.sourceMessageEndId : null,
      recent_message_limit: recentMessageLimit,
      scope: 'conversation' as const,
      persist,
      confirmed: compactForm.confirmed,
      supersede_previous: true,
      strategy: compactForm.strategy,
      custom_keep: compactForm.mode === 'custom' ? splitCompactList(compactForm.customKeep) : null,
      custom_drop: compactForm.mode === 'custom' ? splitCompactList(compactForm.customDrop) : null,
    };
  }

  async function runCompactConversation(persist: boolean) {
    if (!conversation?.id) {
      setCompactError('Open or create a conversation before compacting.');
      return;
    }
    setCompactWorking(true);
    setCompactError(null);
    try {
      const result = await conversationsApi.compactConversation(
        conversation.id,
        compactPayload(persist)
      );
      setCompactResult(result);
      if (result.status === 'created' || result.status === 'existing') {
        await compactPacksQuery.refetch();
        await contextUsageQuery.refetch();
        await queryClient.invalidateQueries({ queryKey: queryKeys.backendMemories() });
      }
      toast.success(result.status === 'created' ? 'Compact pack saved.' : 'Compact preview ready.');
    } catch (compactRunError) {
      console.error('Failed to compact conversation', compactRunError);
      setCompactError(
        compactRunError instanceof Error
          ? compactRunError.message
          : 'Failed to compact conversation.'
      );
    } finally {
      setCompactWorking(false);
    }
  }

  async function copyCompactContent(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      toast.success('Compact content copied.');
    } catch (copyError) {
      console.error('Failed to copy compact content', copyError);
      setCompactError('Compact content could not be copied.');
    }
  }

  function useCompactContentInNewChat(content: string) {
    handleNewConversation();
    setInput(`Continue from this compact context pack:\n\n${content}`);
    setCompactPanelOpen(false);
  }

  function copyCompactPack(pack: MemoryRecord) {
    void copyCompactContent(pack.content);
  }

  function useCompactPackInNewChat(pack: MemoryRecord) {
    useCompactContentInNewChat(pack.content);
  }

  async function createWorkflowFromCompactPack(pack: MemoryRecord) {
    setCompactWorking(true);
    setCompactError(null);
    try {
      const workflow = await workflowsApi.createWorkflow(
        workflowFromCompactPack(pack, {
          title: compactPackTitle(pack),
          mode: compactPackMode(pack),
          generatedBy: 'conversation-compact-ui',
        })
      );
      if (!workflow?.id) {
        throw new Error('Workflow create response did not include an ID.');
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() });
      toast.success('Workflow draft created from compact pack.');
      router.push(`/workflows/${workflow.id}`);
    } catch (workflowError) {
      console.error('Failed to create workflow from compact pack', workflowError);
      setCompactError(
        workflowError instanceof Error
          ? workflowError.message
          : 'Failed to create workflow from compact pack.'
      );
    } finally {
      setCompactWorking(false);
    }
  }

  function clearSelectedDocument() {
    setSelectedDocument(null);
    setSelectedDocumentMode('context');
    if (documentInputRef.current) {
      documentInputRef.current.value = '';
    }
  }

  function handleDocumentSelected(event: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;
    if (file.type.startsWith('audio/') || CHAT_AUDIO_EXTENSIONS.test(file.name)) {
      clearVoiceErrors();
      clearSelectedDocument();
      setVoiceFile(file);
      return;
    }
    setVoiceFile(null);
    setSelectedDocument(file);
  }
  return {
    clearSelectedDocument,
    updateCompactForm,
    runCompactConversation,
    copyCompactContent,
    useCompactContentInNewChat,
    copyCompactPack,
    useCompactPackInNewChat,
    createWorkflowFromCompactPack,
    handleDocumentSelected,
  };
}

export type ConversationDocuments = ReturnType<typeof useConversationDocuments>;
