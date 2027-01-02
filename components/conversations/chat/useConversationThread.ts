import { readBrowserHint, writeBrowserHint } from '@/lib/browserStorage';
import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { conversationsApi } from '@/lib/api/backend/conversations';
import {
  sortMessages,
  hasTerminalAssistantTurnMessageAfterCursor,
} from '@/lib/conversationTurnState';
import type { ConversationStreamEvent } from '@/types/conversations';
import { isRecord } from '@/lib/utils';
import {
  type ConversationState,
  DRAFT_INPUT_STORAGE_KEY,
  isMissingConversationError,
} from './useConversationState';
import type { ConversationActivity } from './useConversationActivity';
import type { ConversationQueries } from './useConversationQueries';
import {
  pendingAsyncTurnsFromMessages,
  approvalsById,
  hasAssistantTurnCompletionAfterCursor,
  sleep,
  type PendingAsyncTurn,
  mergeMessage,
} from './turns';
import { workflowIdsFromApproval, mergeApproval } from '../approvals/approvalDetails';
import {
  attachFinalMessageToLatestTurn,
  isApprovalStreamEvent,
  isActivityEvent,
  mergeActivityEvent,
  activityEventTypes,
} from './activity';

const ASYNC_TURN_BACKFILL_DELAYS_MS = [2_000, 2_000, 3_000, 5_000, 10_000, 30_000];

const STREAM_RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

export function useConversationThread(
  sessionState: ConversationState,
  activity: ConversationActivity,
  queries: ConversationQueries
) {
  const {
    queuedLiveRecordingsRef,
    setLiveFollowupCount,
    setLiveQueueFull,
    voiceSubmissionTokenRef,
    voiceUploadActiveRef,
    spokenVoiceItemsRef,
    playingVoiceProgressRef,
    setVoiceSubmitting,
    setVoiceRetry,
    setLiveRecordingError,
    liveVoiceTurnIdsRef,
    setVoiceFile,
    setVoiceOrigin,
    setWorkflowReviews,
    setVoiceApprovalRun,
    codingProject,
    setConversation,
    activeConversationIdRef,
    setTurnActivities,
    setMessages,
    acknowledgedStopsRef,
    setPendingAsyncTurns,
    setInterruptedPendingTurnKey,
    setApprovals,
    setError,
    messagesRef,
    setCheckingPendingTurn,
    stoppingPendingTurn,
    setStoppingPendingTurn,
    messageInputRef,
    voiceButtonRef,
    setInput,
    initialConversationRestoreRef,
    activeConversationKey,
    conversation,
    reconnectAttemptRef,
    reconnectTimeoutRef,
    streamRef,
    latestMessageIdRef,
  } = sessionState;
  const {
    cancelVoice,
    pendingMainAgentTurn,
    managedTurn,
    pendingVoiceTranscript,
    isPopup,
    workflowVoiceOrigin,
  } = activity;
  const {
    currentWorkflowContextId,
    conversationsQuery,
    workflowMetadataConversation,
    conversationItems,
    setWorkflowApprovalConversationRef,
  } = queries;

  useEffect(() => {
    activeConversationIdRef.current = conversation?.id;
  }, [conversation?.id, activeConversationIdRef]);

  useEffect(() => {
    return () => {
      // Background backfill loops check this ref after each delay; clearing it prevents work from
      // surviving the conversation workspace and scheduling browser timers after unmount.
      activeConversationIdRef.current = undefined;
      voiceSubmissionTokenRef.current += 1;
      queuedLiveRecordingsRef.current = [];
    };
  }, [activeConversationIdRef, queuedLiveRecordingsRef, voiceSubmissionTokenRef]);

  const clearQueuedLiveRecordings = useCallback(() => {
    queuedLiveRecordingsRef.current = [];
    setLiveFollowupCount(0);
    setLiveQueueFull(false);
  }, [queuedLiveRecordingsRef, setLiveFollowupCount, setLiveQueueFull]);

  const resetVoiceTurn = useCallback(() => {
    voiceSubmissionTokenRef.current += 1;
    voiceUploadActiveRef.current = false;
    spokenVoiceItemsRef.current.clear();
    playingVoiceProgressRef.current = false;
    setVoiceSubmitting(false);
    setVoiceRetry(null);
    clearQueuedLiveRecordings();
    setLiveRecordingError(null);
    liveVoiceTurnIdsRef.current = new Set();
    setVoiceFile(null);
    setVoiceOrigin(null);
    setWorkflowReviews(null);
    setVoiceApprovalRun(null);
    cancelVoice();
  }, [
    cancelVoice,
    clearQueuedLiveRecordings,
    liveVoiceTurnIdsRef,
    playingVoiceProgressRef,
    setLiveRecordingError,
    setVoiceApprovalRun,
    setVoiceFile,
    setVoiceOrigin,
    setVoiceRetry,
    setVoiceSubmitting,
    setWorkflowReviews,
    spokenVoiceItemsRef,
    voiceSubmissionTokenRef,
    voiceUploadActiveRef,
  ]);

  const loadConversationThread = useCallback(
    async (conversationId: string) => {
      resetVoiceTurn();
      // Resolve the parent first so a stale persisted ID does not trigger dependent requests for a
      // resource that no longer exists.
      const storedConversation = await conversationsApi.getConversation(conversationId);
      if (codingProject && storedConversation.metadata?.coding_workspace !== codingProject) {
        throw new Error('This session belongs to a different coding project.');
      }
      const [storedMessages, storedApprovals] = await Promise.all([
        conversationsApi.listMessages(conversationId),
        conversationsApi.listApprovalRequests(conversationId),
      ]);

      setConversation(storedConversation);
      activeConversationIdRef.current = storedConversation.id;
      setTurnActivities({});
      const sortedMessages = sortMessages(storedMessages.items);
      const storedApprovalItems = storedApprovals.items;
      setMessages(sortedMessages);
      acknowledgedStopsRef.current.clear();
      setPendingAsyncTurns(pendingAsyncTurnsFromMessages(sortedMessages, storedApprovalItems));
      setInterruptedPendingTurnKey(null);
      setApprovals(approvalsById(storedApprovalItems));
      setError(null);
    },
    [
      codingProject,
      resetVoiceTurn,
      acknowledgedStopsRef,
      activeConversationIdRef,
      setApprovals,
      setConversation,
      setError,
      setInterruptedPendingTurnKey,
      setMessages,
      setPendingAsyncTurns,
      setTurnActivities,
    ]
  );

  const refreshConversationApprovals = useCallback(
    async (conversationId: string) => {
      try {
        const storedApprovals = await conversationsApi.listApprovalRequests(conversationId);
        if (activeConversationIdRef.current !== conversationId) {
          return;
        }
        setApprovals(approvalsById(storedApprovals.items));
      } catch (refreshError) {
        console.error('Failed to refresh conversation approvals', refreshError);
      }
    },
    [activeConversationIdRef, setApprovals]
  );

  async function refreshConversationMessages(conversationId: string) {
    const [storedMessages, storedApprovals] = await Promise.all([
      conversationsApi.listMessages(conversationId, {
        timeoutMs: 120000,
      }),
      conversationsApi.listApprovalRequests(conversationId),
    ]);
    if (activeConversationIdRef.current !== conversationId) {
      return { messages: storedMessages.items, approvals: storedApprovals.items };
    }
    const sortedMessages = sortMessages(storedMessages.items);
    const restoredTurns = pendingAsyncTurnsFromMessages(sortedMessages, storedApprovals.items);
    // A history response can arrive after a newer stream event or upload receipt.
    // Keep those rows, including Stop markers, while filling in the snapshot's gaps.
    setMessages((current) => {
      const merged = new Map(sortedMessages.map((message) => [message.id, message]));
      current.forEach((message) => {
        if (!merged.has(message.id)) merged.set(message.id, message);
      });
      return sortMessages([...merged.values()]);
    });
    setApprovals(approvalsById(storedApprovals.items));
    setPendingAsyncTurns((current) => [
      ...new Map(
        [...restoredTurns, ...current]
          .filter(
            (turn) =>
              turn.conversationId === conversationId &&
              !acknowledgedStopsRef.current.has(turn.originMessageId) &&
              !hasAssistantTurnCompletionAfterCursor(
                sortedMessages,
                storedApprovals.items,
                turn.originMessageId
              )
          )
          .map((turn) => [turn.originMessageId, turn])
      ).values(),
    ]);
    return { messages: storedMessages.items, approvals: storedApprovals.items };
  }

  async function backfillAsyncConversationMessages(
    conversationId: string,
    originMessageId: string
  ) {
    for (const delayMs of ASYNC_TURN_BACKFILL_DELAYS_MS) {
      await sleep(delayMs);
      if (activeConversationIdRef.current !== conversationId) {
        return;
      }
      if (hasTerminalAssistantTurnMessageAfterCursor(messagesRef.current, originMessageId)) {
        return;
      }
      try {
        const snapshot = await refreshConversationMessages(conversationId);
        if (
          hasAssistantTurnCompletionAfterCursor(
            snapshot.messages,
            snapshot.approvals,
            originMessageId
          )
        ) {
          return;
        }
      } catch {
        // The main-agent response may still be occupying the local dev backend. Keep retrying quietly.
      }
    }
  }

  async function checkPendingAsyncTurnNow() {
    if (!pendingMainAgentTurn) {
      return;
    }
    setError(null);
    setCheckingPendingTurn(true);
    try {
      const snapshot = await refreshConversationMessages(pendingMainAgentTurn.conversationId);
      if (
        !hasAssistantTurnCompletionAfterCursor(
          snapshot.messages,
          snapshot.approvals,
          pendingMainAgentTurn.originMessageId
        )
      ) {
        // Missing completion is an unknown outcome, not proof that the worker
        // stopped. Keep Stop available and never recommend automatic replay.
        setInterruptedPendingTurnKey(
          `${pendingMainAgentTurn.conversationId}:${pendingMainAgentTurn.originMessageId}`
        );
      }
    } catch (refreshError) {
      console.error('Failed to check pending assistant turn', refreshError);
      setError(
        refreshError instanceof Error
          ? refreshError.message
          : 'Could not check the pending assistant turn.'
      );
    } finally {
      setCheckingPendingTurn(false);
    }
  }

  async function stopPendingTurn(turn: PendingAsyncTurn | null) {
    if (!turn || stoppingPendingTurn) return false;
    setStoppingPendingTurn(true);
    try {
      // Keep the waiting state until the server persists the specific turn's
      // Stop fence. A failed request must not silently hide running work.
      await conversationsApi.stopTurn(turn.conversationId, turn.originMessageId);
      if (activeConversationIdRef.current !== turn.conversationId) return true;
      acknowledgedStopsRef.current.add(turn.originMessageId);
      setVoiceOrigin((current) => (current?.messageId === turn.originMessageId ? null : current));
      setPendingAsyncTurns((current) =>
        current.filter((item) => item.originMessageId !== turn.originMessageId)
      );
      setInterruptedPendingTurnKey((key) =>
        key === `${turn.conversationId}:${turn.originMessageId}` ? null : key
      );
      toast.success('Stop requested. Completed actions are retained.');
      const returnFocus = messageInputRef.current ?? voiceButtonRef.current;
      returnFocus?.focus();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not stop this turn.');
      return false;
    } finally {
      setStoppingPendingTurn(false);
    }
  }

  function handleEndPendingTurn() {
    return stopPendingTurn(managedTurn);
  }

  async function editPendingVoiceTranscript() {
    const conversationId = pendingMainAgentTurn?.conversationId;
    const voiceSubmissionToken = voiceSubmissionTokenRef.current;
    if (!conversationId || !pendingVoiceTranscript || !(await handleEndPendingTurn())) return;
    if (
      activeConversationIdRef.current !== conversationId ||
      voiceSubmissionTokenRef.current !== voiceSubmissionToken
    )
      return;
    resetVoiceTurn();
    // Restore a draft only after the old turn is fenced. Sending the draft
    // is a separate user action with the normal model and review flow.
    setInput((current) => (current.trim() ? current : pendingVoiceTranscript));
  }

  useEffect(() => {
    if (initialConversationRestoreRef.current) {
      return;
    }
    if (typeof window === 'undefined') {
      return;
    }
    initialConversationRestoreRef.current = true;

    if (!codingProject) writeBrowserHint(DRAFT_INPUT_STORAGE_KEY, null);

    // Workflow popup chats should resolve from workflow metadata instead of inheriting the
    // globally active assistant thread from another surface.
    if (isPopup && currentWorkflowContextId) {
      return;
    }

    const conversationId = readBrowserHint(activeConversationKey);
    if (!conversationId) {
      return;
    }

    void (async () => {
      try {
        await loadConversationThread(conversationId);
      } catch (loadError) {
        if (!isMissingConversationError(loadError)) {
          console.error('Failed to restore active conversation', loadError);
        }
        writeBrowserHint(activeConversationKey, null);
      }
    })();
  }, [
    activeConversationKey,
    codingProject,
    currentWorkflowContextId,
    isPopup,
    loadConversationThread,
    initialConversationRestoreRef,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    if (!conversation?.id) {
      writeBrowserHint(activeConversationKey, null);
      return;
    }

    writeBrowserHint(activeConversationKey, conversation.id);
  }, [activeConversationKey, conversation?.id]);

  useEffect(() => {
    if (
      !isPopup ||
      !currentWorkflowContextId ||
      conversationsQuery.isLoading ||
      conversationsQuery.isError ||
      workflowMetadataConversation
    ) {
      return;
    }

    let cancelled = false;
    reconnectAttemptRef.current = 0;
    const orderedConversations = [...conversationItems].sort(
      (left, right) => new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime()
    );

    void (async () => {
      for (const candidate of orderedConversations) {
        try {
          const approvals = await conversationsApi.listApprovalRequests(candidate.id);
          if (cancelled) {
            return;
          }

          if (
            approvals.items.some(
              (approval) =>
                approval.status === 'pending' &&
                workflowIdsFromApproval(approval).has(currentWorkflowContextId)
            )
          ) {
            setWorkflowApprovalConversationRef({
              workflowId: currentWorkflowContextId,
              conversationId: candidate.id,
            });
            return;
          }
        } catch (approvalLookupError) {
          console.error('Failed to inspect conversation approvals', approvalLookupError);
        }
      }

      if (!cancelled) {
        setWorkflowApprovalConversationRef(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    conversationItems,
    conversationsQuery.isError,
    conversationsQuery.isLoading,
    currentWorkflowContextId,
    isPopup,
    workflowMetadataConversation,
    reconnectAttemptRef,
    setWorkflowApprovalConversationRef,
  ]);

  const applyStreamEvent = useCallback(
    (payload: ConversationStreamEvent) => {
      if (payload.event_type === 'message.created') {
        setMessages((current) => mergeMessage(current, payload.message));
        setTurnActivities((current) => attachFinalMessageToLatestTurn(current, payload.message));
        if (payload.message.approval_request_id) {
          void refreshConversationApprovals(payload.conversation_id);
        }
        return;
      }
      if (isApprovalStreamEvent(payload)) {
        setApprovals((current) => mergeApproval(current, payload.approval));
        return;
      }
      if (isActivityEvent(payload)) {
        setTurnActivities((current) => mergeActivityEvent(current, payload));
      }
    },
    [refreshConversationApprovals, setApprovals, setMessages, setTurnActivities]
  );

  useEffect(() => {
    if (!conversation?.id) {
      return undefined;
    }

    let cancelled = false;

    const clearReconnectTimeout = () => {
      if (reconnectTimeoutRef.current !== null) {
        window.clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
    };

    const attachStreamListeners = (stream: EventSource) => {
      if (workflowVoiceOrigin) {
        stream.addEventListener('voice.workflow_reviews', (event) => {
          if (cancelled || streamRef.current !== stream) return;
          try {
            const review = JSON.parse((event as MessageEvent<string>).data);
            if (
              review?.origin_message_id === workflowVoiceOrigin &&
              Array.isArray(review.approval_ids) &&
              review.approval_ids.every((id: unknown) => typeof id === 'string' && id.length > 0)
            ) {
              setWorkflowReviews({
                origin: workflowVoiceOrigin,
                ids: review.approval_ids,
                runs: isRecord(review.review_runs) ? review.review_runs : {},
              });
            }
          } catch {
            // An incomplete frame gives no evidence of a pending review.
          }
        });
      }
      stream.onmessage = (event) => {
        try {
          const payload = conversationsApi.parseStreamEvent(event.data);
          applyStreamEvent(payload);
        } catch (streamError) {
          console.error('Failed to parse conversation stream event', streamError);
        }
      };

      stream.addEventListener('message.created', (event) => {
        try {
          const payload = conversationsApi.parseStreamEvent((event as MessageEvent<string>).data);
          applyStreamEvent(payload);
        } catch (streamError) {
          console.error('Failed to parse message.created event', streamError);
        }
      });

      stream.addEventListener('approval.requested', (event) => {
        try {
          const payload = conversationsApi.parseStreamEvent((event as MessageEvent<string>).data);
          applyStreamEvent(payload);
        } catch (streamError) {
          console.error('Failed to parse approval.requested event', streamError);
        }
      });

      stream.addEventListener('approval.resolved', (event) => {
        try {
          const payload = conversationsApi.parseStreamEvent((event as MessageEvent<string>).data);
          applyStreamEvent(payload);
        } catch (streamError) {
          console.error('Failed to parse approval.resolved event', streamError);
        }
      });

      activityEventTypes.forEach((eventType) => {
        if (eventType === 'approval.requested' || eventType === 'approval.resolved') {
          return;
        }
        stream.addEventListener(eventType, (event) => {
          try {
            const payload = conversationsApi.parseStreamEvent((event as MessageEvent<string>).data);
            applyStreamEvent(payload);
          } catch (streamError) {
            console.error(`Failed to parse ${eventType} event`, streamError);
          }
        });
      });
    };

    const connectStream = () => {
      if (cancelled) {
        return;
      }

      const stream = new EventSource(
        conversationsApi.getStreamUrl(
          conversation.id,
          latestMessageIdRef.current,
          workflowVoiceOrigin
        )
      );
      streamRef.current = stream;
      attachStreamListeners(stream);

      stream.onopen = () => {
        clearReconnectTimeout();
        reconnectAttemptRef.current = 0;
        void refreshConversationApprovals(conversation.id);
      };

      stream.onerror = () => {
        if (cancelled) {
          return;
        }
        stream.close();
        if (streamRef.current === stream) {
          streamRef.current = null;
        }
        clearReconnectTimeout();
        const reconnectDelay =
          STREAM_RECONNECT_DELAYS_MS[
            Math.min(reconnectAttemptRef.current, STREAM_RECONNECT_DELAYS_MS.length - 1)
          ];
        reconnectAttemptRef.current += 1;
        reconnectTimeoutRef.current = setTimeout(() => {
          connectStream();
        }, reconnectDelay);
      };
    };

    connectStream();

    return () => {
      cancelled = true;
      clearReconnectTimeout();
      streamRef.current?.close();
      streamRef.current = null;
    };
  }, [
    applyStreamEvent,
    conversation?.id,
    refreshConversationApprovals,
    workflowVoiceOrigin,
    latestMessageIdRef,
    reconnectAttemptRef,
    reconnectTimeoutRef,
    setWorkflowReviews,
    streamRef,
  ]);
  return {
    resetVoiceTurn,
    loadConversationThread,
    backfillAsyncConversationMessages,
    refreshConversationApprovals,
    clearQueuedLiveRecordings,
    stopPendingTurn,
    checkPendingAsyncTurnNow,
    handleEndPendingTurn,
    editPendingVoiceTranscript,
  };
}

export type ConversationThread = ReturnType<typeof useConversationThread>;
