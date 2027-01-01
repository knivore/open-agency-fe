import {
  Sparkles,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { Badge } from '@/components/library/shadcn/badge';
import { AssistantMarkdown } from '@/components/conversations/AssistantMarkdown';
import type { AssistantPromptSuggestion } from './context';
import type { ConversationState } from './useConversationState';
import type { ConversationActivity } from './useConversationActivity';
import type { ConversationQueries } from './useConversationQueries';
import type { ConversationActions } from './useConversationActions';
import type { ConversationThread } from './useConversationThread';
import type { VoiceSubmission } from './useVoiceSubmission';
import voiceStyles from '../voice.module.css';
import { activityForMessage } from './activity';
import { personaAttributionLabel } from './mentions';
import { ConversationActivityPanel } from './ConversationActivityPanel';
import {
  transcriptWidthClasses,
  messageShellClasses,
  metadataToneClasses,
  messageTypeLabel,
  formatTimestamp,
  messageText,
} from './conversationLabels';
import { WorkflowProposalCard, GenericApprovalCard } from '../approvals/ApprovalCards';
import { ExecutionStatusCard } from './ExecutionStatus';
import { ToolCallCard, ToolResultCard } from './ToolCards';
import { toolCallDisplayState, toolPayloadFromMessage } from './toolCalls';
import { formatElapsedDuration } from './turns';

function AssistantEmptyState({
  mainAgentName,
  coding,
  contextLabel,
  suggestions,
  onSelectPrompt,
}: {
  mainAgentName: string;
  coding?: boolean;
  contextLabel?: string;
  suggestions: AssistantPromptSuggestion[];
  onSelectPrompt: (prompt: string) => void;
}) {
  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-start px-4 py-8 text-center md:justify-center md:py-10">
      <h2 className="agency-display text-[1.85rem] text-foreground sm:text-[2.125rem]">
        {coding
          ? 'What should we work on in this repo?'
          : contextLabel
            ? `What should we do with ${contextLabel}?`
            : 'What should we work on?'}
      </h2>
      <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
        {coding
          ? `${mainAgentName} can inspect the repo, make a focused change, and verify it. Commands go through review.`
          : contextLabel
            ? `${mainAgentName} can use the current page context. Suggestions only fill the composer so you can review them before sending.`
            : `${mainAgentName} is your main agent. It can help set up workflows, review runs, and decide what to do next.`}
      </p>
      <div className="mt-6 grid w-full gap-2">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion.id}
            type="button"
            className="group flex min-h-16 items-center gap-3 rounded-(--agency-radius-control) border border-border bg-card px-4 py-3 text-left text-sm font-medium leading-5 text-foreground transition hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onSelectPrompt(suggestion.prompt)}
            aria-label={`Use suggestion: ${suggestion.label}`}
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-foreground">{suggestion.label}</span>
              {suggestion.prompt !== suggestion.label ? (
                <span className="mt-0.5 block text-xs font-normal leading-5 text-muted-foreground">
                  {suggestion.prompt}
                </span>
              ) : null}
            </span>
            <ChevronRight
              className="size-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-primary-600"
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </div>
  );
}

export function ConversationTranscript({
  sessionState,
  activity,
  queries,
  actions,
  thread,
  voice,
}: {
  sessionState: ConversationState;
  activity: ConversationActivity;
  queries: ConversationQueries;
  actions: ConversationActions;
  thread: ConversationThread;
  voice: VoiceSubmission;
}) {
  const {
    transcriptRef,
    voiceFirst,
    transcriptVisible,
    companion,
    messages,
    mainAgentName,
    codingProject,
    approvals,
    turnActivities,
    hasVoiceDrawer,
    stoppingPendingTurn,
    conversation,
    isPending,
    checkingPendingTurn,
    bottomRef,
  } = sessionState;
  const {
    isPopup,
    pendingMainAgentTurns,
    latestUserTurn,
    voiceReply,
    spokenTurnIds,
    spokenWorkflowOutcomes,
    approvalItems,
    pendingMainAgentTurn,
    pendingIsStale,
    pendingTurnInterrupted,
    pendingElapsedMs,
    pendingIsSlow,
    pendingActivity,
  } = activity;
  const { visiblePromptSuggestions, currentAssistantPageTarget, transcriptGroups } = queries;
  const { selectPromptSuggestion, handleApprovalDecision } = actions;
  const { stopPendingTurn, checkPendingAsyncTurnNow, handleEndPendingTurn } = thread;
  const { playSavedVoiceMessage } = voice;
  // Only resolve server links against user text already visible in this conversation.
  const requests = new Map(
    messages
      .filter(
        (item) =>
          item.conversation_id === conversation?.id &&
          item.role === 'user' &&
          item.message_type === 'user_text'
      )
      .map((item) => [item.id, item.plain_text])
  );
  const loadingModel =
    pendingActivity?.status === 'running' &&
    pendingActivity.events.at(-1)?.metadata?.phase === 'model_loading';
  return (
    <div
      ref={transcriptRef}
      hidden={voiceFirst && (!transcriptVisible || (!companion && messages.length === 0))}
      role={voiceFirst ? 'region' : undefined}
      aria-label={voiceFirst ? 'Conversation transcript' : undefined}
      className={
        voiceFirst
          ? voiceStyles.log + ' mx-auto w-full max-w-3xl px-4 py-5 sm:px-6'
          : isPopup
            ? 'min-h-0 flex-1 overflow-y-auto bg-card px-4 py-6'
            : 'flex-1 overflow-y-auto bg-background px-4 py-6'
      }
    >
      {messages.length === 0 && companion ? (
        <div className="grid h-full content-center gap-3">
          <h2 className="agency-display text-xl">How can I help?</h2>
          {visiblePromptSuggestions.slice(0, 3).map((suggestion) => (
            <Button
              key={suggestion.id}
              variant="outline"
              className="h-auto min-h-11 justify-start whitespace-normal text-left"
              onClick={() => selectPromptSuggestion(suggestion.prompt)}
            >
              {suggestion.label}
            </Button>
          ))}
        </div>
      ) : messages.length === 0 ? (
        <AssistantEmptyState
          mainAgentName={mainAgentName}
          coding={Boolean(codingProject)}
          contextLabel={isPopup ? currentAssistantPageTarget?.label : undefined}
          suggestions={visiblePromptSuggestions}
          onSelectPrompt={selectPromptSuggestion}
        />
      ) : (
        <div className="mx-auto max-w-4xl space-y-3">
          {transcriptGroups.map((group) => {
            const rows = group.rows.map(({ message }) => {
              const approval = message.approval_request_id
                ? approvals[message.approval_request_id]
                : undefined;
              const messageActivity = activityForMessage(message, turnActivities);
              const requestId = message.metadata?.clarification_request_id;
              const originalRequest =
                message.role === 'assistant' &&
                message.conversation_id === conversation?.id &&
                typeof requestId === 'string'
                  ? requests.get(requestId)
                  : undefined;
              const personaAttribution = personaAttributionLabel(message);
              const otherPendingTurn =
                pendingMainAgentTurns.length > 1 || message.id !== latestUserTurn?.id
                  ? pendingMainAgentTurns.find((turn) => turn.originMessageId === message.id)
                  : undefined;
              return (
                <div key={message.id} className="space-y-1.5">
                  {messageActivity ? (
                    <ConversationActivityPanel
                      activity={messageActivity}
                      mainAgentName={mainAgentName}
                    />
                  ) : null}
                  {!group.tools ? (
                    <div
                      className={
                        hasVoiceDrawer || companion
                          ? voiceStyles.line
                          : `flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`
                      }
                    >
                      <div
                        className={[
                          'min-w-0 rounded-2xl px-4 py-2.5',
                          transcriptWidthClasses(message),
                          messageShellClasses(message),
                          message.role === 'user' ? 'w-fit' : 'w-full',
                        ].join(' ')}
                      >
                        <div
                          className={`mb-1.5 flex items-center justify-between gap-3 text-xs font-semibold ${metadataToneClasses(message)}`}
                        >
                          <span>{messageTypeLabel(message, mainAgentName)}</span>
                          <span>{formatTimestamp(message.created_at)}</span>
                        </div>
                        {originalRequest ? (
                          <details className="mb-2 text-sm text-muted-foreground">
                            <summary className="cursor-pointer text-xs">Original request</summary>
                            <p className="mt-1 max-h-32 overflow-auto wrap-break-word whitespace-pre-wrap">
                              {originalRequest}
                            </p>
                          </details>
                        ) : null}
                        {personaAttribution ? (
                          <Badge
                            variant="outline"
                            className="mb-2 border-border bg-accent text-accent-foreground"
                          >
                            {personaAttribution}
                          </Badge>
                        ) : null}
                        <div
                          data-testid="message-body"
                          className={[
                            'max-w-none wrap-break-word whitespace-pre-wrap',
                            'text-base leading-relaxed text-inherit',
                          ].join(' ')}
                          style={{ tabSize: 8 }}
                        >
                          <AssistantMarkdown>{messageText(message)}</AssistantMarkdown>
                        </div>
                        {otherPendingTurn ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="mt-2"
                            disabled={stoppingPendingTurn}
                            onClick={() => void stopPendingTurn(otherPendingTurn)}
                          >
                            Stop this turn
                          </Button>
                        ) : null}
                        {message.id !== voiceReply?.id &&
                        message.conversation_id === conversation?.id &&
                        message.role === 'assistant' &&
                        message.message_type === 'assistant_text' &&
                        message.plain_text?.trim() &&
                        typeof message.metadata?.turn_id === 'string' &&
                        spokenTurnIds.has(message.metadata.turn_id) ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="mt-2"
                            onClick={() => playSavedVoiceMessage(message)}
                          >
                            Play reply
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                  {message.message_type === 'workflow_proposal' ||
                  message.message_type === 'workflow_update_proposal' ? (
                    <WorkflowProposalCard
                      message={message}
                      approval={approval}
                      isPending={isPending}
                      onDecision={handleApprovalDecision}
                    />
                  ) : null}
                  {approval &&
                  message.message_type !== 'workflow_proposal' &&
                  message.message_type !== 'workflow_update_proposal' ? (
                    <GenericApprovalCard
                      approval={approval}
                      alignRight={message.role === 'user'}
                      isPending={isPending}
                      onDecision={handleApprovalDecision}
                    />
                  ) : null}
                  {message.message_type === 'execution_started' ||
                  message.message_type === 'execution_completed' ? (
                    <ExecutionStatusCard
                      message={message}
                      onPlayOutcome={
                        spokenWorkflowOutcomes.has(message.id)
                          ? () => playSavedVoiceMessage(message)
                          : undefined
                      }
                    />
                  ) : null}
                  {message.message_type === 'tool_call' ? (
                    <ToolCallCard
                      message={message}
                      messages={messages}
                      approvals={approvalItems}
                      pendingMainAgentTurn={pendingMainAgentTurn}
                      pendingIsStale={pendingIsStale}
                      pendingTurnInterrupted={pendingTurnInterrupted}
                      checkingPendingTurn={checkingPendingTurn}
                      onCheckPendingTurn={() => void checkPendingAsyncTurnNow()}
                      onEndPendingTurn={handleEndPendingTurn}
                    />
                  ) : null}
                  {message.message_type === 'tool_result' ? (
                    <ToolResultCard message={message} />
                  ) : null}
                </div>
              );
            });
            if (!group.tools) return <div key={group.id}>{rows}</div>;
            const calls = group.rows.filter((row) => row.message.message_type === 'tool_call');
            const recoverable = calls.some(
              ({ message }) =>
                toolCallDisplayState({
                  message,
                  messages,
                  approvals: approvalItems,
                  pendingMainAgentTurn,
                  pendingIsStale,
                  pendingTurnInterrupted,
                }).recoverable
            );
            const live = Boolean(
              pendingMainAgentTurn && group.rows.at(-1)?.index === messages.length - 1
            );
            const names = [
              ...new Set(
                calls
                  .map(({ message }) => toolPayloadFromMessage(message)?.toolName)
                  .filter(Boolean)
              ),
            ];
            return (
              <details
                key={group.id}
                open={live || recoverable}
                className="group/tool-activity rounded-xl border bg-card"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="min-w-0">
                    <span className="font-medium">Tool activity</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {calls.length} calls · {group.rows.length - calls.length} results
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {names.slice(0, 2).join(' · ')}
                      {names.length > 2 ? ` · +${names.length - 2} more` : ''}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {live ? (
                      <Badge variant="outline">In progress</Badge>
                    ) : recoverable ? (
                      <Badge variant="outline">Needs attention</Badge>
                    ) : null}
                    <ChevronDown
                      className="size-4 transition-transform group-open/tool-activity:rotate-180"
                      aria-hidden="true"
                    />
                  </span>
                </summary>
                <div className="flex flex-col gap-3 border-t p-3">{rows}</div>
              </details>
            );
          })}
          {pendingMainAgentTurn ? (
            <div className="flex justify-start">
              <div
                className={[
                  'w-full max-w-[min(82%,48rem)] rounded-2xl px-4 py-3 text-sm shadow-sm',
                  pendingTurnInterrupted || pendingIsStale
                    ? 'border border-amber-200 bg-amber-50 text-amber-950'
                    : 'border border-border bg-accent text-primary',
                ].join(' ')}
              >
                <div className="flex items-start gap-3">
                  {pendingTurnInterrupted || pendingIsStale ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" />
                  ) : (
                    <LoaderCircle className="mt-0.5 h-4 w-4 animate-spin text-primary" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {pendingTurnInterrupted
                          ? `${mainAgentName} response unverified`
                          : loadingModel
                            ? 'Loading the local model'
                            : `Waiting for ${mainAgentName}`}
                      </span>
                      <Badge variant="outline">{formatElapsedDuration(pendingElapsedMs)}</Badge>
                    </div>
                    <div
                      className={[
                        'mt-1 text-xs leading-5',
                        pendingTurnInterrupted || pendingIsStale
                          ? 'text-amber-800'
                          : 'text-primary',
                      ].join(' ')}
                    >
                      {pendingMainAgentTurn.providerLabel ? (
                        <span>Using {pendingMainAgentTurn.providerLabel}. </span>
                      ) : null}
                      {pendingTurnInterrupted
                        ? 'No completed response was found. This does not confirm the work has stopped. Check again or use Stop turn before sending a new request; completed actions are retained.'
                        : loadingModel
                          ? 'This can take a few minutes. Your message will be sent automatically when the model is ready.'
                          : pendingIsStale
                            ? 'This turn is taking longer than expected. The app is still checking for the result in the background.'
                            : pendingIsSlow
                              ? 'Still waiting on the model or tool provider; long agent turns can take several minutes.'
                              : 'Waiting on the model or tool provider; the response will appear here when it is ready.'}
                    </div>
                    {pendingIsStale ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="relative z-10 gap-2"
                          disabled={checkingPendingTurn}
                          onClick={() => void checkPendingAsyncTurnNow()}
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${checkingPendingTurn ? 'animate-spin' : ''}`}
                          />
                          {checkingPendingTurn
                            ? 'Checking...'
                            : pendingTurnInterrupted
                              ? 'Check again'
                              : 'Check now'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="relative z-10 border-amber-300 bg-card text-amber-900 hover:bg-amber-100"
                          onClick={handleEndPendingTurn}
                        >
                          Stop turn
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          ) : null}
          {pendingActivity ? (
            <ConversationActivityPanel
              activity={pendingActivity}
              mainAgentName={mainAgentName}
              live
            />
          ) : null}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
}
