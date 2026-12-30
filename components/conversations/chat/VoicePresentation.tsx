import type { VoiceControlPhase, VoiceLink } from '@/components/conversations/VoiceHome';
import { Button } from '@/components/library/shadcn/button';
import { isRecord } from '@/lib/utils';
import type { ConversationActivity } from './useConversationActivity';
import type { ConversationState } from './useConversationState';
import type { VoiceSubmission } from './useVoiceSubmission';
import { executionPayloadFromMessage, toolPayloadFromMessage } from './toolCalls';
import { VoiceInput, LearnWakePhrase, WakePronunciation } from '../VoiceInput';

export function buildVoicePresentation(
  activity: ConversationActivity,
  sessionState: ConversationState,
  voice: VoiceSubmission
) {
  const {
    live,
    playback,
    managedTurn,
    pendingMainAgentTurns,
    voiceReviewOriginId,
    voiceReply,
    latestUserTurn,
    approvalItems,
    wakeTraining,
    cancelWakeTest,
    cancelWakeTraining,
    meters,
    startWakeTraining,
    wakeTest,
    startWakeTest,
  } = activity;
  const {
    liveFollowupCount,
    voiceRetry,
    voiceSubmitting,
    voiceFirst,
    messages,
    voiceSettings,
    updateVoice,
    mainAgentId,
    mainAgentName,
    learnedWake,
    user,
    pronunciation,
  } = sessionState;
  const { playSavedVoiceMessage, always } = voice;

  const voiceStatus =
    live === 'opening'
      ? 'Starting live voice…'
      : live === 'speaking'
        ? 'Hearing you…'
        : liveFollowupCount > 0 && (voiceRetry || voiceSubmitting)
          ? `${liveFollowupCount === 1 ? 'Follow-up queued.' : `${liveFollowupCount} follow-ups queued.`}${
              voiceRetry ? ' Retry the previous recording to continue.' : ''
            }`
          : voiceSubmitting
            ? 'Transcribing recording…'
            : playback === 'loading'
              ? 'Preparing speech…'
              : playback === 'playing'
                ? 'Speaking…'
                : voiceRetry
                  ? 'Recording awaiting retry.'
                  : managedTurn
                    ? live === 'listening'
                      ? pendingMainAgentTurns.length > 1
                        ? 'Several requests are in progress. Say “stop” to stop the newest.'
                        : 'Working. Say “stop” to stop the turn.'
                      : 'Working on your request…'
                    : voiceReviewOriginId
                      ? live === 'listening'
                        ? 'Review pending. Say “stop” to cancel it.'
                        : 'Review pending.'
                      : live === 'standby'
                        ? 'Standby'
                        : live === 'listening'
                          ? 'Listening…'
                          : '';
  // Live capture and reply playback report independently. Hearing the user
  // takes precedence if they speak while an assistant reply is playing.
  const voicePhase: VoiceControlPhase =
    live === 'opening'
      ? 'opening'
      : live === 'speaking'
        ? 'hearing'
        : playback === 'playing'
          ? 'speaking'
          : voiceSubmitting || playback === 'loading' || (managedTurn && !voiceRetry)
            ? 'working'
            : live === 'standby'
              ? 'standby'
              : live === 'listening'
                ? 'listening'
                : 'idle';

  // Match the short word limit enforced on the saved message by the speech endpoint.
  const replyText = voiceReply?.plain_text?.trim() ?? '';
  const spellButton =
    voiceReply?.message_type === 'assistant_text' &&
    playback === 'idle' &&
    replyText.length <= 24 &&
    /^[a-z]+(?: [a-z]+)*[.!?]?$/i.test(replyText) &&
    replyText.replace(/[.!?]$/, '').length >= 2 ? (
      <Button
        type="button"
        variant="ghost"
        size={voiceFirst ? 'default' : 'sm'}
        onClick={() => playSavedVoiceMessage(voiceReply, 'spell')}
      >
        Spell reply
      </Button>
    ) : null;
  // Link only resources named by structured results in this turn. A sentence
  // in a transcript isn't evidence of a run or permission to perform an action.
  const voiceLinks: VoiceLink[] = [];
  const currentTurn =
    voiceFirst && latestUserTurn
      ? messages
          .slice(messages.lastIndexOf(latestUserTurn) + 1)
          .filter(
            (message) =>
              !message.metadata?.turn_id || message.metadata.turn_id === `turn:${latestUserTurn.id}`
          )
      : [];
  const captionReply = currentTurn.findLast(
    (message) =>
      message.message_type === 'assistant_text' || message.message_type === 'execution_completed'
  );
  for (const message of [...currentTurn].reverse()) {
    const execution = executionPayloadFromMessage(message);
    const tool =
      message.message_type === 'tool_result'
        ? toolPayloadFromMessage(message)?.rawResultPayload
        : null;
    const result = isRecord(tool) ? tool : {};
    const run = execution?.executionId || message.execution_id || result.execution_id;
    const workflow = execution?.workflowId || result.workflow_id;
    if (typeof workflow === 'string' && workflow)
      voiceLinks.push({
        label: 'Workflow',
        title: execution?.workflowName || 'View workflow',
        href: '/workflows/' + encodeURIComponent(workflow),
      });
    if (typeof run === 'string' && run)
      voiceLinks.push({
        label: 'Activity',
        title: 'View run',
        href: '/runs/' + encodeURIComponent(run),
      });
    if (voiceLinks.length) break;
  }
  if (approvalItems.some((item) => item.status === 'pending')) {
    voiceLinks.unshift({ label: 'Review', title: 'Approvals', href: '#voice-approvals' });
  }
  const voiceInputDisabled = !['idle', 'standby', 'listening'].includes(voicePhase);
  const trainingActive = wakeTraining !== null && wakeTraining !== 'timedOut';
  function closeVoiceOptions() {
    cancelWakeTest();
    cancelWakeTraining();
  }
  const voiceInput = (
    <>
      <VoiceInput
        value={voiceSettings.microphoneId}
        onChange={(microphoneId) => updateVoice({ microphoneId })}
        active={live !== 'off' && live !== 'opening'}
        meters={meters}
        disabled={voiceInputDisabled || trainingActive}
      />
      {!always && mainAgentId && (
        <LearnWakePhrase
          name={mainAgentName}
          learned={Boolean(learnedWake)}
          available={live === 'standby' && !voiceInputDisabled}
          training={wakeTraining}
          onStart={() =>
            startWakeTraining((profile) =>
              updateVoice({ learnedWake: { agentId: mainAgentId, name: mainAgentName, profile } })
            )
          }
          onCancel={cancelWakeTraining}
          onForget={() => updateVoice({ learnedWake: undefined })}
        />
      )}
      {!always && mainAgentId && !trainingActive && (
        <WakePronunciation
          key={JSON.stringify([user?.id, mainAgentId, mainAgentName, pronunciation])}
          name={mainAgentName}
          value={pronunciation ?? ''}
          disabled={voiceInputDisabled}
          test={live === 'standby' ? wakeTest : undefined}
          onTest={startWakeTest}
          onCancelTest={cancelWakeTest}
          onSave={(spelling) =>
            updateVoice({
              pronunciation: spelling
                ? { agentId: mainAgentId, name: mainAgentName, spelling }
                : undefined,
            })
          }
        />
      )}
    </>
  );
  return {
    voiceLinks,
    captionReply,
    voicePhase,
    voiceStatus,
    closeVoiceOptions,
    voiceInput,
    spellButton,
  };
}

export type VoicePresentation = ReturnType<typeof buildVoicePresentation>;
