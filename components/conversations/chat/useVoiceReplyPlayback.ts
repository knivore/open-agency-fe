import { useEffect } from 'react';
import type { ConversationVoiceProgress } from '@/types/conversations';
import type { ConversationState } from './useConversationState';
import type { ConversationActivity } from './useConversationActivity';
import { ASYNC_TURN_STALE_MS } from './turns';
const VOICE_ACKNOWLEDGMENT_MS = 4_000;

const VOICE_FOLLOW_UP_MS = 20_000;

export function useVoiceReplyPlayback(
  sessionState: ConversationState,
  activity: ConversationActivity
) {
  const {
    voiceSubmitting,
    liveFollowupCount,
    voiceOrigin,
    spokenVoiceItemsRef,
    playingVoiceProgressRef,
    liveVoiceTurnIdsRef,
  } = sessionState;
  const {
    stopClosedReview,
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
    spokenWorkflowOutcomes,
    voiceProgressSince,
    pendingTurnInterrupted,
    stopPlayback,
    voiceProgressAge,
    voiceApprovalTurn,
    runningVoiceTool,
  } = activity;
  useEffect(() => {
    stopClosedReview(pendingReviewIds ?? [], reviewId);
  }, [pendingReviewIds, reviewId, stopClosedReview]);

  useEffect(() => {
    if (live === 'speaking' || voiceSubmitting || liveFollowupCount > 0) return;
    const canPlay =
      voiceOrigin &&
      !muted &&
      (!voiceOrigin.live || live === 'listening' || live === 'standby');
    // Only the authenticated server can offer an opening. A draft model
    // delta can still be revised, rejected or replaced by an approval.
    const opening = voiceOrigin?.opening;
    const openingKey = `opening:${activeVoiceOriginId}`;
    const heardKey = `heard:${activeVoiceOriginId}`;
    if (canPlay && voiceOrigin.live && activeVoiceOriginId && opening && !voiceReply &&
        !pendingTurnInterrupted && !voiceApprovalTurn && playback === 'idle' &&
        !spokenVoiceItemsRef.current.has(openingKey)) {
      const spoken = spokenVoiceItemsRef.current;
      spoken.add(openingKey);
      spoken.add(`${activeVoiceOriginId}:initial:ack`);
      void play(voiceOrigin.conversationId, activeVoiceOriginId, 'opening', activeVoiceOriginId,
        () => spoken.add(heardKey));
      return;
    }
    // Let this sentence finish. A failed or interrupted opening must never
    // cause the listener to lose the first sentence of the complete answer.
    const splitReply = opening && voiceReply?.message_type === 'assistant_text' &&
      voiceReply.metadata?.voice_opening === opening && spokenVoiceItemsRef.current.has(openingKey);
    const hasRemainder = splitReply && voiceReply.plain_text?.startsWith(opening + ' ');
    if (splitReply && playback !== 'idle') {
      if (hasRemainder && canPlay && activeVoiceOriginId && !spokenVoiceItemsRef.current.has(voiceReply.id))
        prepareContinuation(voiceReply.conversation_id, voiceReply.id, activeVoiceOriginId);
      return;
    }
    // A saved reply is available on demand after reopening. Only a turn
    // recorded by this session can start automatic playback.
    if (
      activeVoiceOriginId &&
      voiceReply &&
      !spokenVoiceItemsRef.current.has(voiceReply.id)
    ) {
      // A review, queue receipt, or result takes over immediately from a pending status prompt.
      spokenVoiceItemsRef.current.add(voiceReply.id);
      const heardOpening = splitReply && spokenVoiceItemsRef.current.has(heardKey);
      if (heardOpening && voiceReply.plain_text === opening) return;
      if (canPlay) {
        playingVoiceProgressRef.current = false;
        const review =
          voiceOrigin.live &&
          reviewId &&
          voiceReply.approval_request_id === reviewId
            ? { reviewId, mode: 'prompt' as const }
            : undefined;
        void play(
          voiceReply.conversation_id,
          voiceReply.id,
          hasRemainder && heardOpening ? 'continuation' : review,
          activeVoiceOriginId
        );
        return;
      }
    }
    // Child reviews share one voice origin. Use each review's own ID for
    // deduplication, including when the stream reconnects during playback.
    if (workflowVoiceOrigin && canPlay && playback === 'idle') {
      const id = pendingReviewIds?.find(
        (item) => !spokenVoiceItemsRef.current.has(`review:${item}`)
      );
      if (id) {
        spokenVoiceItemsRef.current.add(`review:${id}`);
        playingVoiceProgressRef.current = false;
        void play(voiceOrigin.conversationId, workflowVoiceOrigin, {
          workflowApprovalId: id,
        });
        return;
      }
    }
    // Completed runs from earlier live turns wait for a gap in playback.
    // A reopened chat exposes the outcome on demand from the saved message.
    if (
      (live === 'listening' || live === 'standby') &&
      playback === 'idle' &&
      !muted
    ) {
      const outcome = [...spokenWorkflowOutcomes.values()].find(
        (message) =>
          liveVoiceTurnIdsRef.current.has(String(message.metadata?.turn_id)) &&
          !spokenVoiceItemsRef.current.has(message.id)
      );
      if (outcome) {
        spokenVoiceItemsRef.current.add(outcome.id);
        playingVoiceProgressRef.current = false;
        void play(outcome.conversation_id, outcome.id);
        return;
      }
    }
    if (!canPlay || voiceProgressSince === null || pendingTurnInterrupted) {
      if (playingVoiceProgressRef.current) {
        playingVoiceProgressRef.current = false;
        stopPlayback();
      }
      return;
    }
    if (
      playback !== 'idle' ||
      voiceProgressAge < VOICE_ACKNOWLEDGMENT_MS ||
      voiceProgressAge >= ASYNC_TURN_STALE_MS
    )
      return;
    const followUp = voiceProgressAge >= VOICE_FOLLOW_UP_MS;
    const phase = `${voiceOrigin.messageId}:${voiceApprovalTurn?.approvalId ?? 'initial'}`;
    const key = `${phase}:${followUp ? 'follow-up' : 'ack'}`;
    if (spokenVoiceItemsRef.current.has(key)) return;
    // After returning from a suspended tab, one current update is enough.
    if (followUp) spokenVoiceItemsRef.current.add(`${phase}:ack`);
    const progress: ConversationVoiceProgress =
      followUp || voiceApprovalTurn
        ? runningVoiceTool
          ? 'tool'
          : 'waiting'
        : 'received';
    spokenVoiceItemsRef.current.add(key);
    playingVoiceProgressRef.current = true;
    void play(voiceOrigin.conversationId, voiceOrigin.messageId, progress);
  }, [
    activeVoiceOriginId,
    live,
    liveFollowupCount,
    muted,
    pendingTurnInterrupted,
    prepareContinuation,
    play,
    playback,
    runningVoiceTool,
    spokenWorkflowOutcomes,
    stopPlayback,
    workflowVoiceOrigin,
    pendingReviewIds,
    voiceApprovalTurn,
    reviewId,
    voiceOrigin,
    voiceProgressAge,
    voiceProgressSince,
    voiceReply,
    voiceSubmitting,
    liveVoiceTurnIdsRef,
    playingVoiceProgressRef,
    spokenVoiceItemsRef,
  ]);
}
