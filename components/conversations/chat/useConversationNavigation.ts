import { writeBrowserHint } from '@/lib/browserStorage';
import { useCallback, useEffect } from 'react';
import { conversationsApi } from '@/lib/api/backend/conversations';
import type { ConversationState } from './useConversationState';
import type { ConversationActivity } from './useConversationActivity';
import type { ConversationQueries } from './useConversationQueries';
import type { ConversationThread } from './useConversationThread';
import { workflowIdsFromConversation } from './context';

export function useConversationNavigation(
  sessionState: ConversationState,
  activity: ConversationActivity,
  queries: ConversationQueries,
  thread: ConversationThread
) {
  const {
    conversation,
    clearSource,
    user,
    codingProject,
    contextScopedConversationIdsRef,
    suppressedWorkflowAutoOpenRef,
    setConversation,
    activeConversationIdRef,
    acknowledgedStopsRef,
    setPendingAsyncTurns,
    setInterruptedPendingTurnKey,
    setTurnActivities,
    setMessages,
    setApprovals,
    setError,
    setCompactResult,
    setCompactError,
    setHistoryOpen,
    activeConversationKey,
  } = sessionState;
  const { actorUserId, isPopup } = activity;
  const {
    currentContext,
    currentWorkflowContextId,
    conversationsQuery,
    workflowRelatedConversation,
  } = queries;
  const { resetVoiceTurn, loadConversationThread } = thread;

  async function ensureConversation(isCurrent?: () => boolean) {
    if (conversation) {
      return conversation;
    }
    const created = await conversationsApi.createConversation({
      created_by_user_id: actorUserId,
      channel_type: 'web',
      channel_user_id: actorUserId,
      channel_display_name: user?.name || user?.email || 'Web User',
      metadata: {
        surface: 'assistant',
        ...currentContext,
        ...(codingProject ? { coding_workspace: codingProject } : {}),
        ...(currentWorkflowContextId ? { workflow_id: currentWorkflowContextId } : {}),
      },
    });
    if (isCurrent && !isCurrent()) return created;
    if (currentWorkflowContextId) {
      contextScopedConversationIdsRef.current.add(created.id);
      suppressedWorkflowAutoOpenRef.current.delete(currentWorkflowContextId);
    }
    setConversation(created);
    activeConversationIdRef.current = created.id;
    // A live upload refreshes history after the message is accepted.
    if (!sessionState.companion || sessionState.companion.expanded) void conversationsQuery.refetch();
    return created;
  }

  const handleNewConversation = useCallback(() => {
    clearSource?.();
    resetVoiceTurn();
    if (currentWorkflowContextId) {
      suppressedWorkflowAutoOpenRef.current.add(currentWorkflowContextId);
    }
    setConversation(null);
    activeConversationIdRef.current = undefined;
    acknowledgedStopsRef.current.clear();
    setPendingAsyncTurns([]);
    setInterruptedPendingTurnKey(null);
    setTurnActivities({});
    setMessages([]);
    setApprovals({});
    setError(null);
    setCompactResult(null);
    setCompactError(null);
    setHistoryOpen(false);
    if (typeof window !== 'undefined') {
      writeBrowserHint(activeConversationKey, null);
    }
  }, [
    activeConversationKey,
    clearSource,
    currentWorkflowContextId,
    resetVoiceTurn,
    acknowledgedStopsRef,
    activeConversationIdRef,
    setApprovals,
    setCompactError,
    setCompactResult,
    setConversation,
    setError,
    setHistoryOpen,
    setInterruptedPendingTurnKey,
    setMessages,
    setPendingAsyncTurns,
    setTurnActivities,
    suppressedWorkflowAutoOpenRef,
  ]);

  useEffect(() => {
    if (
      !isPopup ||
      !currentWorkflowContextId ||
      conversationsQuery.isLoading ||
      conversationsQuery.isError
    ) {
      return;
    }

    if (!conversation && suppressedWorkflowAutoOpenRef.current.has(currentWorkflowContextId)) {
      return;
    }

    if (
      conversation?.id &&
      (workflowIdsFromConversation(conversation).has(currentWorkflowContextId) ||
        contextScopedConversationIdsRef.current.has(conversation.id))
    ) {
      return;
    }

    if (!workflowRelatedConversation) {
      if (conversation) {
        queueMicrotask(handleNewConversation);
      }
      return;
    }

    queueMicrotask(() => {
      void loadConversationThread(workflowRelatedConversation.id);
    });
  }, [
    conversation,
    conversationsQuery.isError,
    conversationsQuery.isLoading,
    currentWorkflowContextId,
    handleNewConversation,
    isPopup,
    loadConversationThread,
    workflowRelatedConversation,
    contextScopedConversationIdsRef,
    suppressedWorkflowAutoOpenRef,
  ]);

  async function handleOpenConversation(conversationId: string) {
    setError(null);
    try {
      await loadConversationThread(conversationId);
      if (conversationId !== conversation?.id) clearSource?.();
      setCompactResult(null);
      setCompactError(null);
      setHistoryOpen(false);
    } catch (loadError) {
      console.error('Failed to load conversation from history', loadError);
      setError(loadError instanceof Error ? loadError.message : 'Failed to load conversation.');
    }
  }
  return { handleNewConversation, ensureConversation, handleOpenConversation };
}

export type ConversationNavigation = ReturnType<typeof useConversationNavigation>;
