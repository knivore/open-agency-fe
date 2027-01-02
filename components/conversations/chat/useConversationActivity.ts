import { useMemo, useEffect } from 'react';
import { useConversationVoice } from '@/components/conversations/useConversationVoice';
import type { ConversationState } from './useConversationState';
import { generatedFilesFromMessages } from './documents';
import {
  hasAssistantTurnCompletionAfterCursor,
  ASYNC_TURN_SLOW_MS,
  ASYNC_TURN_STALE_MS,
} from './turns';
import { latestRunningActivity } from './activity';

export function useConversationActivity(sessionState: ConversationState) {
  const {
    user,
    mode,
    approvals,
    messages,
    voiceOrigin,
    conversation,
    workflowReviews,
    pendingAsyncTurns,
    turnActivities,
    voiceApprovalRun,
    voiceSettings,
    voiceFirst,
    companion,
    pendingTurnNow,
    interruptedPendingTurnKey,
  } = sessionState;

  const actorUserId = user?.id || user?.email || 'web-user';
  const isPopup = mode === 'popup';
  const approvalItems = useMemo(() => Object.values(approvals), [approvals]);
  const generatedFiles = generatedFilesFromMessages(messages);
  const latestConversationMessageId = messages[messages.length - 1]?.id ?? null;
  const latestUserTurn = useMemo(
    () => [...messages].reverse().find((message) => message.role === 'user'),
    [messages]
  );
  const activeVoiceOriginId =
    voiceOrigin?.conversationId === conversation?.id ? voiceOrigin?.messageId : undefined;
  const savedVoiceOriginId =
    latestUserTurn?.conversation_id === conversation?.id &&
    latestUserTurn?.metadata?.input_modality === 'voice'
      ? latestUserTurn.id
      : undefined;
  const voiceReplyOriginId = activeVoiceOriginId ?? savedVoiceOriginId;
  const spokenTurnIds = useMemo(
    () =>
      new Set(
        messages
          .filter(
            (message) =>
              message.conversation_id === conversation?.id &&
              message.role === 'user' &&
              message.message_type === 'user_text' &&
              message.metadata?.input_modality === 'voice'
          )
          .map((message) => `turn:${message.id}`)
      ),
    [conversation?.id, messages]
  );
  const spokenWorkflowOutcomes = useMemo(
    () =>
      new Map(
        messages
          .filter(
            (message) =>
              message.conversation_id === conversation?.id &&
              message.role === 'system' &&
              message.message_type === 'execution_completed' &&
              message.execution_id &&
              message.plain_text?.trim() &&
              typeof message.metadata?.turn_id === 'string' &&
              spokenTurnIds.has(message.metadata.turn_id)
          )
          .map((message) => [message.id, message])
      ),
    [conversation?.id, messages, spokenTurnIds]
  );
  const voiceTurnMessages = useMemo(
    () =>
      voiceReplyOriginId
        ? messages.filter(
            (message) =>
              message.conversation_id === conversation?.id &&
              message.metadata?.turn_id === `turn:${voiceReplyOriginId}`
          )
        : [],
    [conversation?.id, messages, voiceReplyOriginId]
  );
  const pendingVoiceReview = voiceTurnMessages.find(
    (message) =>
      message.role === 'assistant' &&
      ['approval_request', 'workflow_proposal', 'workflow_update_proposal'].includes(message.message_type) &&
      message.approval_request_id &&
      approvals[message.approval_request_id]?.status === 'pending'
  );
  // Only monitor a workflow started by the current voice session. A new
  // request must never inherit a pending Stop target from an earlier run.
  const workflowVoiceOrigin =
    activeVoiceOriginId &&
    activeVoiceOriginId === latestUserTurn?.id &&
    voiceTurnMessages.some(
      (message) =>
        message.message_type === 'execution_started' &&
        message.execution_id &&
        !voiceTurnMessages.some(
          (done) =>
            done.message_type === 'execution_completed' &&
            done.execution_id === message.execution_id
        )
    ) &&
    !voiceTurnMessages.some((message) => message.id.startsWith('turn-stop:'))
      ? activeVoiceOriginId
      : undefined;
  const pendingReviewIds =
    workflowReviews && workflowReviews.origin === workflowVoiceOrigin ? workflowReviews.ids : null;
  const reviewRunId = pendingReviewIds?.length ? workflowReviews?.runs[pendingReviewIds[0]] : null;
  const reviewHref =
    typeof reviewRunId === 'string' && /^[\w-]+$/.test(reviewRunId)
      ? `/runs/${encodeURIComponent(reviewRunId)}`
      : '/runs';
  const voiceReviewOriginId =
    (pendingVoiceReview || pendingReviewIds?.length) && voiceReplyOriginId === latestUserTurn?.id
      ? voiceReplyOriginId
      : undefined;
  const reviewId = voiceReviewOriginId && !pendingReviewIds?.length &&
    approvalItems.filter(a => a.status === 'pending').length === 1
    ? pendingVoiceReview?.approval_request_id ?? undefined : undefined;
  const voiceReply =
    voiceTurnMessages.find(
      (message) =>
        message.role === 'system' &&
        message.message_type === 'execution_completed' &&
        message.plain_text?.trim()
    ) ??
    voiceTurnMessages.find(
      (message) =>
        message.role === 'assistant' &&
        message.message_type === 'assistant_text' &&
        message.plain_text?.trim()
    ) ??
    (pendingVoiceReview?.plain_text?.trim() ? pendingVoiceReview : undefined) ??
    voiceTurnMessages.find((message) =>
      message.message_type === 'approval_result' && message.content?.status === 'rejected'
    ) ??
    voiceTurnMessages.find(
      (message) =>
        message.role === 'system' &&
        message.message_type === 'execution_started' &&
        message.content?.status === 'queued' &&
        message.plain_text?.trim()
    );
  const pendingMainAgentTurns = useMemo(() => {
    const tracked = new Map(
      pendingAsyncTurns
        .filter((turn) => turn.conversationId === conversation?.id)
        .map((turn) => [turn.originMessageId, turn])
    );
    return messages.flatMap((message) => {
      const turn = tracked.get(message.id);
      return turn && !hasAssistantTurnCompletionAfterCursor(messages, approvalItems, message.id)
        ? [turn]
        : [];
    });
  }, [approvalItems, conversation?.id, messages, pendingAsyncTurns]);
  const pendingMainAgentTurn = pendingMainAgentTurns.at(-1) ?? null;
  const pendingVoiceTranscript =
    pendingMainAgentTurn?.originMessageId === latestUserTurn?.id &&
    latestUserTurn?.metadata?.input_modality === 'voice'
      ? latestUserTurn.plain_text?.trim()
      : undefined;
  const pendingActivity =
    pendingMainAgentTurn && conversation
      ? latestRunningActivity(
          conversation.id,
          turnActivities,
          `turn:${pendingMainAgentTurn.originMessageId}`
        )
      : null;
  const voiceApprovalTurn =
    voiceApprovalRun &&
    voiceApprovalRun.conversationId === conversation?.id &&
    voiceApprovalRun.originMessageId === voiceOrigin?.messageId &&
    (!voiceReply || voiceReply.approval_request_id === voiceApprovalRun.approvalId) &&
    !voiceTurnMessages.some(
      (message) => message.id.startsWith('turn-stop:') && message.role === 'system'
    )
      ? voiceApprovalRun
      : null;
  const managedTurn = pendingMainAgentTurn ?? voiceApprovalTurn;
  // Screen against the same turn that would receive a spoken Stop.
  const voiceTarget = managedTurn?.originMessageId ?? voiceReviewOriginId;
  const {
    live,
    meters,
    listenNow,
    enterStandby,
    wakeTest,
    startWakeTest,
    cancelWakeTest,
    wakeTraining,
    startWakeTraining,
    cancelWakeTraining,
    transcriptPreview,
    toggleLive,
    playback,
    playing,
    muted: sessionMuted,
    captureError,
    playbackError,
    cancelVoice,
    clearVoiceErrors,
    preparePlayback,
    prepareContinuation,
    play,
    playOnClick,
    stopPlayback,
    stopClosedReview,
    canRespondToReview,
    toggleMute,
  } = useConversationVoice(
    voiceSettings.microphoneId,
    voiceSettings.spoken,
    voiceTarget && conversation
      ? { conversationId: conversation.id, messageId: voiceTarget, reviewId }
      : undefined
  );
  const muted = sessionMuted || (voiceFirst && !voiceSettings.spoken);
  const companionCollapsed = companion?.expanded === false;
  useEffect(() => {
    if (companionCollapsed) cancelWakeTraining();
  }, [companionCollapsed, cancelWakeTraining]);
  const voiceProgressSince =
    voiceApprovalTurn?.startedAt ??
    (pendingMainAgentTurn &&
    voiceOrigin &&
    pendingMainAgentTurn.originMessageId === voiceOrigin.messageId
      ? voiceOrigin.acceptedAt
      : null);
  const voiceProgressAge = voiceProgressSince === null ? 0 : pendingTurnNow - voiceProgressSince;
  const runningVoiceTool = useMemo(() => {
    const results = new Set(
      voiceTurnMessages
        .filter((message) => message.message_type === 'tool_result')
        .map((message) => message.tool_call_id)
    );
    return voiceTurnMessages.some(
      (message) =>
        message.message_type === 'tool_call' &&
        message.tool_call_id &&
        !results.has(message.tool_call_id)
    );
  }, [voiceTurnMessages]);
  const pendingElapsedMs = pendingMainAgentTurn
    ? Math.max(0, pendingTurnNow - pendingMainAgentTurn.startedAt)
    : 0;
  const pendingIsSlow = Boolean(pendingMainAgentTurn) && pendingElapsedMs >= ASYNC_TURN_SLOW_MS;
  const pendingIsStale = Boolean(pendingMainAgentTurn) && pendingElapsedMs >= ASYNC_TURN_STALE_MS;
  const pendingTurnKey = pendingMainAgentTurn
    ? `${pendingMainAgentTurn.conversationId}:${pendingMainAgentTurn.originMessageId}`
    : null;
  const pendingTurnInterrupted =
    Boolean(pendingTurnKey) && interruptedPendingTurnKey === pendingTurnKey;
  return {
    latestConversationMessageId,
    isPopup,
    pendingMainAgentTurn,
    managedTurn,
    stopClosedReview,
    canRespondToReview,
    reviewId,
    pendingReviewIds,
    live,
    muted,
    activeVoiceOriginId,
    voiceReply,
    prepareContinuation,
    play,
    workflowVoiceOrigin,
    playback,
    playing,
    spokenWorkflowOutcomes,
    voiceProgressSince,
    pendingTurnInterrupted,
    stopPlayback,
    voiceProgressAge,
    voiceApprovalTurn,
    runningVoiceTool,
    cancelVoice,
    pendingVoiceTranscript,
    actorUserId,
    clearVoiceErrors,
    voiceTarget,
    toggleLive,
    playOnClick,
    preparePlayback,
    pendingMainAgentTurns,
    voiceReviewOriginId,
    latestUserTurn,
    approvalItems,
    wakeTraining,
    cancelWakeTest,
    cancelWakeTraining,
    meters,
    startWakeTraining,
    wakeTest,
    startWakeTest,
    transcriptPreview,
    listenNow,
    enterStandby,
    toggleMute,
    spokenTurnIds,
    pendingIsStale,
    pendingElapsedMs,
    pendingIsSlow,
    pendingActivity,
    captureError,
    playbackError,
    reviewHref,
    generatedFiles,
  };
}

export type ConversationActivity = ReturnType<typeof useConversationActivity>;
