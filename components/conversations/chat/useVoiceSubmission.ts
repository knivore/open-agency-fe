import { useEffect, useRef } from 'react';
import type { ConversationPostMessageResponse, ConversationMessage } from '@/types/conversations';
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
import { replaceOptimisticMessage, mergeMessage } from './turns';
import { attachFinalMessageToLatestTurn } from './activity';
import { mergeApproval } from '../approvals/approvalDetails';
import { assistantProviderLabel } from './context';
import { type VoiceUpload, canRetryVoiceUpload, MAX_QUEUED_LIVE_RECORDINGS } from './voiceUploads';
import { spokenDestination, consoleRoutes } from '../VoiceConsole';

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
    setVoiceRetry,
    setVoiceFile,
    interfaceMode,
    voiceRoutes,
    advancedVoice,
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

  function applyPostedMessage(
    conversationId: string,
    response: ConversationPostMessageResponse,
    optimisticMessageId?: string,
    metadata?: JsonObject
  ) {
    const {
      message,
      assistant_message: assistant,
      execution_result_message: result,
      approval_request: approval,
    } = response;
    setMessages((current) => {
      const submitted = optimisticMessageId
        ? replaceOptimisticMessage(current, optimisticMessageId, message)
        : mergeMessage(current, message);
      const withReply = assistant ? mergeMessage(submitted, assistant) : submitted;
      return result ? mergeMessage(withReply, result) : withReply;
    });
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

  async function submitVoice(
    file: File,
    viaLive = false,
    retry?: VoiceUpload,
    pageContext?: JsonObject,
    screenedTarget?: string | null,
    previewId?: string
  ) {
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
    // A review ends the reply stream, but the spoken request still owns that pending action.
    // A screened request keeps its original target through the queue. A null
    // target means the speaker was answering a completed turn with no active job.
    const stopTarget =
      screenedTarget !== undefined
        ? (screenedTarget ?? undefined)
        : viaLive
          ? voiceTarget
          : undefined;
    let upload = retry;
    setError(null);
    stopPlayback();
    setVoiceSubmitting(true);
    try {
      if (!upload) {
        const target = await ensureConversation(isCurrent);
        if (!isCurrent()) return;
        // Reuse the server's recognition of this exact clip across the queue and any upload retry.
        const recordingId =
          previewId ??
          Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
            byte.toString(16).padStart(2, '0')
          ).join('');
        upload = { file, conversationId: target.id, recordingId, stopTarget, viaLive, pageContext };
      }
      const {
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
          !isCurrent() ||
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
        const result = desktop.latest.current(text, catalog?.items);
        recording.clientDecision = { text, result };
        return result;
      };
      const send = () =>
        conversationsApi.postAudioMessage(conversationId, file, {
          ...(liveUpload && voiceFirst && !companion ? { routeTranscript } : {}),
          ...(recordedPage ? { pageContext: recordedPage } : {}),
          recordingId,
          stopTarget: activeStopTarget,
          ...(activeStopTarget && liveUpload ? { allowFollowup: true } : {}),
        });
      let response: ConversationPostMessageResponse;
      try {
        response = await send();
      } catch (error) {
        if (!isCurrent() || !canRetryVoiceUpload(error)) throw error;
        response = await send();
      }
      if (!isCurrent() || activeConversationIdRef.current !== conversationId) return;
      setVoiceRetry(null);
      setVoiceFile(null);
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
          if (companion && interfaceMode !== 'basic') {
            const intent = spokenDestination(
              text,
              consoleRoutes(voiceRoutes, advancedVoice),
              catalog?.items
            );
            if (intent) router.push(intent.route.path);
          } else {
            desktop.latest.current(text, catalog?.items);
          }
        }
      }
      setVoiceOrigin({
        conversationId,
        messageId: response.message.id,
        live: upload.viaLive,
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

  function queueLiveRecording(file: File, screenedTarget?: string | null, recordingId?: string) {
    const queue = queuedLiveRecordingsRef.current;
    if (queue.length >= MAX_QUEUED_LIVE_RECORDINGS) {
      setLiveQueueFull(true);
      return;
    }
    queue.push({ file, pageContext: pageSnapshot.current, screenedTarget, recordingId });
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
      void submitVoice(
        next.file,
        true,
        undefined,
        next.pageContext,
        next.screenedTarget,
        next.recordingId
      );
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
  const canStartVoice = !companion?.manualOnly;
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

  function handleLiveVoiceToggle() {
    if (!voiceFirst) return;
    setError(null);
    setLiveRecordingError(null);
    if (live !== 'off') clearQueuedLiveRecordings();
    if (live !== 'off') updateVoice({ enabled: false });
    else if (companion?.manualOnly) {
      // The activation effect starts capture once, after this tab owns the session.
      companion.enableVoice?.();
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
    playSavedVoiceMessage,
    always,
    readyForVoice,
    handleLiveVoiceToggle,
    openVoiceText,
  };
}

export type VoiceSubmission = ReturnType<typeof useVoiceSubmission>;
