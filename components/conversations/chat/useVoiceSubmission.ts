import { confirmPageExit } from '@/lib/assistant/confirmPageExit';
import { useEffect, useRef } from 'react';
import type { ConversationPostMessageResponse, ConversationMessage, ReviewIntent } from '@/types/conversations';
import type { JsonObject } from '@/types/api';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { conversationsApi } from '@/lib/api/backend/conversations';
import { isApiError } from '@/lib/api/errors';
import type { ConversationState } from './useConversationState';
import type { ConversationThread } from './useConversationThread';
import type { ConversationActivity } from './useConversationActivity';
import type { ConversationNavigation } from './useConversationNavigation';
import type { ConversationQueries } from './useConversationQueries';
import { mergeResponseMessages } from './turns';
import { attachFinalMessageToLatestTurn } from './activity';
import { mergeApproval } from '../approvals/approvalDetails';
import { assistantProviderLabel } from './context';
import {
  type LiveRecording,
  type QueuedRecording,
  type VoiceUpload,
  canRetryVoiceUpload,
  MAX_QUEUED_LIVE_RECORDINGS,
} from './voiceUploads';
import { spokenSequence, voiceControlCommand } from '../voiceWindowState';
import { focusedReplay, seekFocusedReplay } from '@/lib/assistant/events';
import { spokenDestination, consoleRoutes } from '../VoiceConsole';
import { useApprovalDecision } from './useApprovalDecision';

type VoiceInput = { file: File } | { live: QueuedRecording } | { retry: VoiceUpload };

export function useVoiceSubmission(
  sessionState: ConversationState,
  thread: ConversationThread,
  activity: ConversationActivity,
  navigation: ConversationNavigation,
  queries: ConversationQueries
) {
  const {
    setMessages,
    setTurnActivities,
    setApprovals,
    acknowledgedStopsRef,
    setInterruptedPendingTurnKey,
    setPendingAsyncTurns,
    voiceUploadActiveRef,
    setError,
    voiceSubmissionTokenRef,
    liveVoiceTurnIdsRef,
    setVoiceSubmitting,
    activeConversationIdRef,
    queryClient,
    desktop,
    voiceFirst,
    companion,
    voiceActivation,
    setVoiceRetry,
    setVoiceFile,
    voiceRoutes,
    router,
    setVoiceOrigin,
    setLiveRecordingError,
    queuedLiveRecordingsRef,
    setLiveQueueFull,
    pageSnapshot,
    setLiveFollowupCount,
    liveQueueFull,
    voiceSubmitting,
    voiceRetry,
    setVisible,
    voiceSettings,
    visible,
    user,
    mainAgentId,
    mainAgentLookupError,
    mainAgentName,
    pronunciation,
    learnedWake,
    conversation,
    updateVoice,
    hasVoiceDrawer,
    setDrawerOpen,
    setVoiceTextOpen,
    setVoiceTranscriptOpen,
    messageInputRef,
    spokenVoiceItemsRef,
    playingVoiceProgressRef,
  } = sessionState;
  const {
    backfillAsyncConversationMessages,
    refreshConversationApprovals,
    clearQueuedLiveRecordings,
  } = thread;
  const { voiceTarget, stopPlayback, live, cancelVoice, toggleLive, playOnClick } = activity;
  const { ensureConversation } = navigation;
  const { conversationsQuery } = queries;
  const handleApprovalDecision = useApprovalDecision(sessionState, activity);

  function applyPostedMessage(
    conversationId: string,
    response: ConversationPostMessageResponse,
    optimisticMessageId?: string,
    metadata?: JsonObject
  ) {
    const {
      message,
      assistant_message: assistant,
      approval_request: approval,
    } = response;
    setMessages((current) => mergeResponseMessages(current, response, optimisticMessageId));
    if (assistant)
      setTurnActivities((current) => attachFinalMessageToLatestTurn(current, assistant));
    if (approval) setApprovals((current) => mergeApproval(current, approval));
    if (!assistant && response.stream_url && !acknowledgedStopsRef.current.has(message.id)) {
      setInterruptedPendingTurnKey(null);
      setPendingAsyncTurns((current) => [
        ...current.filter((turn) => turn.originMessageId !== message.id),
        {
          conversationId,
          originMessageId: message.id,
          startedAt: Date.now(),
          providerLabel: assistantProviderLabel(metadata ?? message.metadata ?? {}),
        },
      ]);
      void backfillAsyncConversationMessages(conversationId, message.id);
    }
  }

  async function submitVoice(input: VoiceInput) {
    if (voiceUploadActiveRef.current) {
      setError(
        'The last utterance is still being transcribed. Please repeat this one in a moment.'
      );
      return;
    }
    voiceUploadActiveRef.current = true;
    const token = ++voiceSubmissionTokenRef.current;
    const liveVoiceTurnIds = liveVoiceTurnIdsRef.current;
    const isCurrent = () => voiceSubmissionTokenRef.current === token;
    let upload: VoiceUpload | undefined;
    setError(null);
    stopPlayback();
    setVoiceSubmitting(true);
    try {
      if ('retry' in input) {
        upload = input.retry;
      } else {
        const clip = 'live' in input ? input.live : undefined;
        // Freeze context before conversation creation. A queued clip must never
        // borrow a later page snapshot, even when its original view was unavailable.
        const pageContext = clip ? clip.pageContext : pageSnapshot.current();
        const stopTarget = clip?.screenedTarget === undefined
          ? (clip ? voiceTarget : undefined)
          : clip.screenedTarget ?? undefined;
        const target = await ensureConversation(isCurrent);
        if (!isCurrent()) return;
        // Reuse the server's recognition of this exact clip across the queue and any retry.
        const recordingId =
          clip?.recordingId ??
          Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
            byte.toString(16).padStart(2, '0')
          ).join('');
        upload = {
          file: 'file' in input ? input.file : input.live.file,
          conversationId: target.id,
          recordingId,
          stopTarget,
          viaLive: Boolean(clip),
          pageContext,
          review: clip?.review,
          replay: clip?.replay,
        };
      }
      const {
        file,
        conversationId,
        recordingId,
        stopTarget: activeStopTarget,
        viaLive: liveUpload,
        pageContext: recordedPage,
      } = upload;
      if (activeConversationIdRef.current !== conversationId) return;
      const recording = upload;
      const routeTranscript = (text: string) => {
        if (
          document.hidden || !isCurrent() ||
          activeConversationIdRef.current !== conversationId ||
          liveVoiceTurnIdsRef.current !== liveVoiceTurnIds
        )
          throw new Error('Live voice ended.');
        // A lost dispatch response can retry the same recording. Never act twice.
        if (recording.clientDecision) {
          if (recording.clientDecision.text !== text)
            throw new Error('Transcript changed. Please repeat your request.');
          return recording.clientDecision.result;
        }
        const catalog = queryClient.getQueryData<
          Awaited<ReturnType<typeof workflowsApi.listWorkflows>>
        >(queryKeys.backendWorkflowList());
        // Route only a finalized, current live utterance, never a partial preview,
        // an assistant reply, an uploaded recording or a pending approval.
        const command = recording.review ? undefined : voiceControlCommand(text, mainAgentName);
        const sequence = !recording.review && spokenSequence(text, mainAgentName);
        let result;
        if (sequence) {
          if (!seekFocusedReplay(recording.replay, sequence)) {
            setLiveRecordingError('Open the recorded run and ask for an available event number.');
          }
          result = true;
        } else {
          result = command ? handleControl(command) : desktop.latest.current(text, catalog?.items);
        }
        recording.clientDecision = { text, result };
        return result;
      };
      const send = () =>
        conversationsApi.postAudioMessage(conversationId, file, {
          ...(liveUpload && voiceFirst && !companion ? { routeTranscript } : {}),
          ...(recordedPage ? { pageContext: recordedPage } : {}),
          ...(recording.review ? { reviewId: recording.review.id } : {}),
          recordingId,
          stopTarget: activeStopTarget,
          ...(activeStopTarget && liveUpload ? { allowFollowup: true } : {}),
        });
      let response: ConversationPostMessageResponse | ReviewIntent;
      try {
        response = await send();
      } catch (error) {
        if (!isCurrent() || !canRetryVoiceUpload(error)) throw error;
        response = await send();
      }
      if (!isCurrent() || activeConversationIdRef.current !== conversationId) return;
      setVoiceRetry(null);
      setVoiceFile(null);
      if (!('message' in response)) {
        // A review response is not a new user turn. Keep the original stream and Stop target.
        const prompt = recording.review;
        if (!prompt || prompt.id !== response.approval_request_id ||
            activeConversationIdRef.current !== conversationId ||
            liveVoiceTurnIdsRef.current !== liveVoiceTurnIds || !activity.canRespondToReview(prompt)) {
          setLiveRecordingError('That voice review is no longer current. No decision was sent.');
          return;
        }
        const intent = response.review_intent;
        if (intent === 'approve' || intent === 'reject') {
          // Let the live queue accept Stop while the approved operation runs.
          void handleApprovalDecision(prompt.id, intent);
        } else {
          void activity.play(conversationId, prompt.messageId, {
            reviewId: prompt.id, mode: intent === 'repeat' ? 'prompt' : intent,
          }, prompt.originId);
        }
        return;
      }
      if (upload.viaLive && liveVoiceTurnIdsRef.current === liveVoiceTurnIds) {
        liveVoiceTurnIds.add(`turn:${response.message.id}`);
        if (
          !upload.clientDecision &&
          voiceFirst &&
          !response.stopped_turn_id &&
          response.message.role === 'user'
        ) {
          const catalog = queryClient.getQueryData<
            Awaited<ReturnType<typeof workflowsApi.listWorkflows>>
          >(queryKeys.backendWorkflowList());
          const text = response.message.plain_text ?? '';
          if (companion) {
            const intent = spokenDestination(
              text,
              [...voiceRoutes, ...consoleRoutes(voiceRoutes)],
              catalog?.items
            );
            if (intent && confirmPageExit()) router.push(intent.route.path);
          } else {
            desktop.latest.current(text, catalog?.items);
          }
        }
      }
      setVoiceOrigin({
        conversationId,
        messageId: response.message.id,
        live: upload.viaLive,
        opening: typeof response.message.metadata?.voice_opening === 'string'
          ? response.message.metadata.voice_opening : undefined,
        acceptedAt: Date.now(),
      });
      if (response.stopped_turn_id) {
        const stoppedOrigin = response.stopped_turn_id.replace(/^turn:/, '');
        acknowledgedStopsRef.current.add(stoppedOrigin);
        setPendingAsyncTurns((current) =>
          current.filter((turn) => turn.originMessageId !== stoppedOrigin)
        );
        setInterruptedPendingTurnKey((key) =>
          key === `${conversationId}:${stoppedOrigin}` ? null : key
        );
        void refreshConversationApprovals(conversationId);
      }
      applyPostedMessage(conversationId, response);
      void conversationsQuery.refetch();
    } catch (error) {
      if (!isCurrent()) return;
      const transcriptionUnavailable =
        isApiError(error) && error.code === 'VOICE_TRANSCRIPTION_UNAVAILABLE';
      if (upload && (canRetryVoiceUpload(error) || transcriptionUnavailable)) {
        setVoiceRetry(upload);
        setVoiceFile(null);
        setError(
          transcriptionUnavailable
            ? `${error.message} Retry the recording or type your message.`
            : 'The connection was interrupted while sending your recording.'
        );
      } else {
        setVoiceRetry(null);
        const message = error instanceof Error ? error.message : 'Could not send the recording.';
        const rejectedRecording = upload && isApiError(error) && [413, 422].includes(error.status);
        const sameLiveSession = liveVoiceTurnIdsRef.current === liveVoiceTurnIds;
        if (rejectedRecording) {
          // An invalid attachment must not take over the next typed send.
          setVoiceFile(null);
          if (upload?.viaLive && sameLiveSession) {
            // These rejections occur before Agency saves a turn. Other clips in the queue can proceed.
            setLiveRecordingError(`${message} Repeat that request or type it.`);
            return;
          }
        }
        const clearFollowups = !upload?.viaLive || sameLiveSession;
        const discardedFollowups = clearFollowups && queuedLiveRecordingsRef.current.length > 0;
        if (clearFollowups) clearQueuedLiveRecordings();
        const guidance = rejectedRecording ? ' Try a new recording or type your message.' : '';
        const followupNotice = discardedFollowups
          ? ' Repeat your queued follow-ups after trying again.'
          : '';
        setError(message + guidance + followupNotice);
      }
    } finally {
      if (isCurrent()) {
        voiceUploadActiveRef.current = false;
        setVoiceSubmitting(false);
      }
    }
  }

  function queueLiveRecording(recording: LiveRecording) {
    const queue = queuedLiveRecordingsRef.current;
    if (queue.length >= MAX_QUEUED_LIVE_RECORDINGS) {
      setLiveQueueFull(true);
      return;
    }
    queue.push({ ...recording, pageContext: pageSnapshot.current(), replay: focusedReplay() });
    setLiveFollowupCount(queue.length);
    setLiveQueueFull(false);
    setLiveRecordingError(null);
  }

  useEffect(() => {
    const queue = queuedLiveRecordingsRef.current;
    if (live === 'off') {
      if (queue.length || liveQueueFull) clearQueuedLiveRecordings();
      return;
    }
    const next = queue[0];
    if (
      !next ||
      live !== 'listening' ||
      voiceUploadActiveRef.current ||
      voiceSubmitting ||
      voiceRetry
    )
      return;
    // Dispatch outside the commit that applied the preceding receipt. Claim the
    // exact recording once even if another render queued the same dispatch.
    queueMicrotask(() => {
      if (queuedLiveRecordingsRef.current[0] !== next || voiceUploadActiveRef.current) return;
      queue.shift();
      setLiveFollowupCount(queue.length);
      void submitVoice({ live: next });
    });
  });

  // Only restore microphone access after opt-in and while this page is visible.
  // A failed attempt waits for a gesture instead of retrying on every render.
  useEffect(() => {
    function visibility() {
      setVisible(!document.hidden);
    }
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [setVisible]);
  const { always, enabled, seconds, interrupt } = voiceSettings;
  // The shell decides whether this tab can resume a saved voice session.
  const canStartVoice = !voiceActivation?.manualOnly;
  const readyForVoice =
    voiceFirst && visible && Boolean(user?.id && mainAgentId && !mainAgentLookupError);
  const autoStart = useRef<() => void>(() => {});
  useEffect(() => {
    autoStart.current = () => {
      if (!document.hidden && !voiceRetry) startHandsFree();
    };
  });
  useEffect(() => {
    if (!readyForVoice || !enabled || !canStartVoice) return;
    autoStart.current();
    return cancelVoice;
  }, [
    readyForVoice,
    enabled,
    canStartVoice,
    user?.id,
    mainAgentId,
    mainAgentName,
    pronunciation,
    learnedWake,
    always,
    seconds,
    interrupt,
    voiceSettings.microphoneId,
    cancelVoice,
  ]);

  function startHandsFree() {
    liveVoiceTurnIdsRef.current = new Set();
    void toggleLive(queueLiveRecording, conversation?.id, {
      wakeName: always ? undefined : mainAgentName,
      pronunciation,
      learnedWake,
      seconds,
      interrupt,
    });
  }

  function endVoice() {
    liveVoiceTurnIdsRef.current = new Set();
    clearQueuedLiveRecordings();
    cancelVoice();
    updateVoice({ enabled: false });
  }

  function handleControl(command: NonNullable<ReturnType<typeof voiceControlCommand>>) {
    if (command === 'off' || command === 'standby') {
      // Continuous capture has no wake detector. Stop completely rather than
      // leaving a hot microphone after a request for standby.
      if (command === 'off' || !activity.enterStandby()) endVoice();
      else clearQueuedLiveRecordings();
      return true;
    }
    if (command !== 'hideTranscript') {
      desktop.dispatch({ type: 'hideAll' }, typeof command === 'object' ? command : undefined);
    }
    if (typeof command !== 'object') desktop.setPanel(command === 'activity' ? command : undefined);
    const open = command === 'transcript';
    if (hasVoiceDrawer) setDrawerOpen(open);
    else setVoiceTranscriptOpen(open);
    return true;
  }

  function handleLiveVoiceToggle() {
    if (!voiceFirst) return;
    setError(null);
    setLiveRecordingError(null);
    if (live !== 'off') endVoice();
    else if (voiceActivation?.manualOnly) {
      // The activation effect starts capture once, after this tab owns the session.
      voiceActivation.enableVoice?.();
      if (!enabled) updateVoice({ enabled: true });
    } else if (!enabled) updateVoice({ enabled: true });
    else startHandsFree();
  }

  function openVoiceText() {
    if (hasVoiceDrawer) setDrawerOpen(true);
    else {
      setVoiceTextOpen(true);
      setVoiceTranscriptOpen(true);
    }
    window.requestAnimationFrame(() => messageInputRef.current?.focus());
  }

  function playSavedVoiceMessage(message: ConversationMessage, mode?: 'spell') {
    spokenVoiceItemsRef.current.add(message.id);
    playingVoiceProgressRef.current = false;
    void playOnClick(message.conversation_id, message.id, mode);
  }
  return {
    submitVoice,
    applyPostedMessage,
    handleApprovalDecision,
    playSavedVoiceMessage,
    always,
    readyForVoice,
    handleLiveVoiceToggle,
    openVoiceText,
  };
}

export type VoiceSubmission = ReturnType<typeof useVoiceSubmission>;
