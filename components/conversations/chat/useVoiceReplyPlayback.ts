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
    pendingReviewIds,
    live,
    muted,
    activeVoiceOriginId,
    voiceReply,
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
    stopClosedReview(pendingReviewIds ?? []);
  }, [pendingReviewIds, stopClosedReview]);

  useEffect(() => {
    if (live === 'speaking' || voiceSubmitting || liveFollowupCount > 0) return;
    const canPlay =
      voiceOrigin && !muted && (!voiceOrigin.live || live === 'listening' || live === 'standby');
    // A saved reply is available on demand after reopening. Only a turn
    // recorded by this session can start automatic playback.
    if (activeVoiceOriginId && voiceReply && !spokenVoiceItemsRef.current.has(voiceReply.id)) {
      // A review, queue receipt, or result takes over immediately from a pending status prompt.
      spokenVoiceItemsRef.current.add(voiceReply.id);
      if (canPlay) {
        playingVoiceProgressRef.current = false;
        void play(voiceReply.conversation_id, voiceReply.id, undefined, activeVoiceOriginId);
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
        void play(voiceOrigin.conversationId, workflowVoiceOrigin, { workflowApprovalId: id });
        return;
      }
    }
    // Completed runs from earlier live turns wait for a gap in playback.
    // A reopened chat exposes the outcome on demand from the saved message.
    if ((live === 'listening' || live === 'standby') && playback === 'idle' && !muted) {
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
      followUp || voiceApprovalTurn ? (runningVoiceTool ? 'tool' : 'waiting') : 'received';
    spokenVoiceItemsRef.current.add(key);
    playingVoiceProgressRef.current = true;
    void play(voiceOrigin.conversationId, voiceOrigin.messageId, progress);
  }, [
    activeVoiceOriginId,
    live,
    liveFollowupCount,
    muted,
    pendingTurnInterrupted,
    play,
    playback,
    runningVoiceTool,
    spokenWorkflowOutcomes,
    stopPlayback,
    workflowVoiceOrigin,
    pendingReviewIds,
    voiceApprovalTurn,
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
