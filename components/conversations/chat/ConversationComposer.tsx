import {
  Sparkles,
  RefreshCw,
  X,
  FileText,
  Mic,
  SendHorizontal,
  Paperclip,
  MessageSquareText,
} from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { Badge } from '@/components/library/shadcn/badge';
import { goalMentionHandle } from '@/types/goals';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/library/shadcn/tooltip';
import { Input } from '@/components/library/shadcn/input';
import AssistantContextMenu from '@/components/conversations/AssistantContextMenu';
import type { ConversationActions } from './useConversationActions';
import type { ConversationState } from './useConversationState';
import type { ConversationActivity } from './useConversationActivity';
import type { ConversationQueries } from './useConversationQueries';
import type { ConversationThread } from './useConversationThread';
import type { VoiceSubmission } from './useVoiceSubmission';
import type { ConversationDocuments } from './useConversationDocuments';
import type { VoicePresentation } from './VoicePresentation';
import { formatFileSize } from './conversationLabels';
import { conversationUploadModes } from './voiceUploads';
import { DOCUMENT_UPLOAD_ACCEPT } from './documents';
import { renderMentionHighlights } from './mentions';

export function ConversationComposer({
  actions,
  sessionState,
  activity,
  queries,
  thread,
  voice,
  documents,
  voiceView,
}: {
  actions: ConversationActions;
  sessionState: ConversationState;
  activity: ConversationActivity;
  queries: ConversationQueries;
  thread: ConversationThread;
  voice: VoiceSubmission;
  documents: ConversationDocuments;
  voiceView: VoicePresentation;
}) {
  const { handleSubmit, selectPromptSuggestion, selectGoalMention, selectPersonaMention } = actions;
  const {
    voiceFirst,
    messages,
    error,
    mainAgentLookupError,
    liveRecordingError,
    checkingPendingTurn,
    stoppingPendingTurn,
    voiceSubmitting,
    input,
    voiceRetry,
    voiceFile,
    selectedDocument,
    selectedGoalSummary,
    selectedDocumentMode,
    setSelectedDocumentMode,
    setVoiceFile,
    setVoiceRetry,
    setError,
    liveFollowupCount,
    voiceOrigin,
    liveQueueFull,
    companion,
    hasVoiceDrawer,
    drawerOpen,
    voiceTextOpen,
    messageInputRef,
    mainAgentName,
    setInput,
    isPending,
    documentInputRef,
    selectedGoalId,
  } = sessionState;
  const {
    isPopup,
    captureError,
    playbackError,
    pendingIsStale,
    pendingTurnInterrupted,
    pendingVoiceTranscript,
    preparePlayback,
    voiceReply,
    playback,
    muted,
    stopPlayback,
    toggleMute,
    managedTurn,
    pendingMainAgentTurn,
    live,
  } = activity;
  const {
    contextualPromptSuggestions,
    personaAutocompleteOptions,
    invokablePersonas,
    personasQuery,
  } = queries;
  const {
    checkPendingAsyncTurnNow,
    handleEndPendingTurn,
    editPendingVoiceTranscript,
    clearQueuedLiveRecordings,
  } = thread;
  const { openVoiceText, submitVoice, playSavedVoiceMessage } = voice;
  const { clearSelectedDocument, handleDocumentSelected } = documents;
  const { voiceStatus, spellButton } = voiceView;
  return (
    <form
      onSubmit={handleSubmit}
      className={
        voiceFirst
          ? 'mx-auto w-full max-w-3xl px-4 pt-3 sm:px-6'
          : isPopup
            ? 'border-t border-border bg-card px-4 py-3'
            : 'border-t border-border bg-card px-4 py-3 shadow-sm shadow-primary/5 backdrop-blur dark:shadow-none'
      }
    >
      <div className="mx-auto max-w-4xl">
        {isPopup && messages.length > 0 && contextualPromptSuggestions.length > 0 ? (
          <div
            className="mb-3 flex flex-col gap-2 rounded-xl border border-border bg-accent px-3 py-2.5 sm:flex-row sm:items-center"
            aria-label="Context suggestions"
          >
            <div className="flex shrink-0 items-center gap-2 text-xs font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Suggested here
            </div>
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {contextualPromptSuggestions.map((suggestion) => (
                <button
                  key={suggestion.id}
                  type="button"
                  className="rounded-full border border-sky-200 bg-card px-2.5 py-1 text-xs font-medium text-primary transition hover:border-sky-300 hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:hover:bg-cyan-300/10"
                  onClick={() => selectPromptSuggestion(suggestion.prompt)}
                  aria-label={`Use suggestion: ${suggestion.label}`}
                  title={suggestion.prompt}
                >
                  {suggestion.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="mb-3 text-sm text-red-600">
            {error}
          </p>
        ) : null}
        {voiceFirst && mainAgentLookupError ? (
          <p className="mb-3 text-center text-sm text-muted-foreground">
            Couldn’t load the assistant’s profile.
          </p>
        ) : null}
        {captureError ? (
          <p role="alert" className="mb-3 text-sm text-red-600">
            {captureError}
          </p>
        ) : null}
        {liveRecordingError ? (
          <p role="alert" className="mb-3 text-sm text-red-600">
            {liveRecordingError}
          </p>
        ) : null}
        {playbackError ? (
          <p role="alert" className="mb-3 text-sm text-red-600">
            {playbackError}
          </p>
        ) : null}
        {pendingIsStale ? (
          <div className="mb-3 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <span>
              {pendingTurnInterrupted
                ? 'No completed assistant response was found for the last turn.'
                : 'The assistant turn is still pending. End it to send a steering message now.'}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2 border-amber-300 bg-card text-amber-900 hover:bg-amber-100"
                disabled={checkingPendingTurn}
                onClick={() => void checkPendingAsyncTurnNow()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checkingPendingTurn ? 'animate-spin' : ''}`} />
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
                className="border-amber-300 bg-card text-amber-900 hover:bg-amber-100"
                onClick={handleEndPendingTurn}
              >
                Stop turn
              </Button>
              {pendingVoiceTranscript ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-amber-300 bg-card text-amber-900 hover:bg-amber-100"
                  disabled={
                    stoppingPendingTurn ||
                    voiceSubmitting ||
                    Boolean(input.trim() || voiceRetry || voiceFile || selectedDocument)
                  }
                  onClick={() => {
                    if (voiceFirst) openVoiceText();
                    void editPendingVoiceTranscript();
                  }}
                >
                  Stop and edit transcript
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        {selectedGoalSummary ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <Badge variant="outline" className="border-emerald-300 bg-card/80 text-emerald-700">
              Goal
            </Badge>
            <span className="min-w-0 max-w-full truncate font-medium">
              {selectedGoalSummary.goal.objective}
            </span>
            <Badge variant="outline" className="border-emerald-200 bg-card/70 text-emerald-700">
              {selectedGoalSummary.autonomy}
            </Badge>
            <span className="shrink-0 text-emerald-600">
              @goal:{goalMentionHandle(selectedGoalSummary)}
            </span>
            <TooltipProvider delayDuration={150}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="ml-auto rounded-full p-1 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-950"
                    onClick={() => selectGoalMention(null)}
                    aria-label="Clear selected goal"
                    title="Clear selected goal"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Clear selected goal</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        ) : null}
        {!voiceFirst && personaAutocompleteOptions.length > 0 ? (
          <div className="mb-3 rounded-xl border border-border bg-card p-2 shadow-sm shadow-primary/5 dark:shadow-none">
            <div className="mb-1 px-1 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Match persona
            </div>
            <div className="flex flex-wrap gap-2">
              {personaAutocompleteOptions.map((persona) => (
                <button
                  key={persona.id}
                  type="button"
                  className="rounded-lg border border-border bg-primary-50 px-3 py-1.5 text-sm font-medium text-primary-900 transition hover:border-primary-300 hover:bg-primary-100"
                  onClick={() => selectPersonaMention(persona)}
                >
                  Use @{persona.slug}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {selectedDocument ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted px-3 py-2 text-sm text-foreground">
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate font-medium text-foreground">
              {selectedDocument.name}
            </span>
            <span className="shrink-0 text-muted-foreground">
              {formatFileSize(selectedDocument.size)}
            </span>
            <div className="flex flex-wrap gap-1">
              {conversationUploadModes.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  className={`rounded-full border px-2 py-0.5 text-xs font-medium transition ${
                    selectedDocumentMode === mode.value
                      ? 'border-border bg-accent text-accent-foreground'
                      : 'border-border bg-card text-muted-foreground hover:border-primary-200'
                  }`}
                  onClick={() => setSelectedDocumentMode(mode.value)}
                  title={mode.label}
                  aria-pressed={selectedDocumentMode === mode.value}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <TooltipProvider delayDuration={150}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="ml-auto rounded-full p-1 text-muted-foreground hover:bg-slate-200 hover:text-foreground"
                    onClick={clearSelectedDocument}
                    aria-label="Remove selected document"
                    title="Remove document"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Remove document</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        ) : null}
        {voiceFile ? (
          <div className="mb-2 flex items-center gap-2 text-sm">
            <Mic className="h-4 w-4 shrink-0" />
            <span className="truncate">{voiceFile.name}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={voiceSubmitting}
              onClick={() => setVoiceFile(null)}
              aria-label="Remove audio attachment"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
        {voiceRetry ? (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={voiceSubmitting}
              onClick={() => {
                preparePlayback();
                void submitVoice(voiceRetry.file, voiceRetry.viaLive, voiceRetry);
              }}
            >
              Retry recording
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={voiceSubmitting}
              onClick={() => {
                setVoiceRetry(null);
                clearQueuedLiveRecordings();
                setError(null);
              }}
            >
              {liveFollowupCount ? 'Dismiss recording and follow-ups' : 'Dismiss recording'}
            </Button>
          </div>
        ) : null}
        {!voiceFirst &&
        (voiceSubmitting || voiceOrigin || voiceReply || playback !== 'idle' || muted) ? (
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span role="status">{voiceStatus}</span>
            {voiceReply || playback !== 'idle' ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={
                  playback === 'idle' && voiceReply
                    ? () => playSavedVoiceMessage(voiceReply)
                    : stopPlayback
                }
              >
                {playback === 'idle' ? 'Play reply' : 'Stop playback'}
              </Button>
            ) : null}
            {spellButton}
            <Button type="button" variant="ghost" size="sm" onClick={toggleMute}>
              {muted ? 'Unmute voice replies' : 'Mute voice replies'}
            </Button>
          </div>
        ) : null}
        {voiceFirst && liveQueueFull && (
          <span role="alert">
            The voice queue was full. Repeat your last recording when a slot is available.
          </span>
        )}
        {managedTurn ? (
          <div className={`mb-2 flex ${voiceFirst ? 'justify-center' : 'justify-end'}`}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleEndPendingTurn}
              disabled={stoppingPendingTurn}
              aria-label="Stop assistant turn"
              className={voiceFirst ? 'min-h-11' : undefined}
            >
              {stoppingPendingTurn ? 'Requesting Stop…' : 'Stop assistant turn'}
            </Button>
          </div>
        ) : null}
        {voiceFirst && (companion || (hasVoiceDrawer ? drawerOpen : voiceTextOpen)) ? (
          <div className="mx-auto flex max-w-lg items-center gap-2">
            <Input
              ref={messageInputRef}
              className="min-h-11 min-w-0"
              value={input}
              placeholder={`Message ${mainAgentName}`}
              aria-label={`Message ${mainAgentName}`}
              onChange={(event) => setInput(event.target.value)}
            />
            <Button
              type="submit"
              className="min-h-11 shrink-0"
              disabled={
                isPending ||
                voiceSubmitting ||
                (voiceFile ? Boolean(pendingMainAgentTurn) : !input.trim() && !selectedDocument)
              }
            >
              <SendHorizontal className="size-4" aria-hidden="true" /> Send
            </Button>
          </div>
        ) : null}
        {!voiceFirst ? (
          <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-2 py-2 shadow-sm shadow-primary/5 focus-within:border-primary-300 focus-within:ring-2 focus-within:ring-primary/10 dark:shadow-none">
            <Input
              ref={documentInputRef}
              type="file"
              accept={`${DOCUMENT_UPLOAD_ACCEPT},audio/*,.webm,.m4a,.mp4,.opus`}
              className="hidden"
              onChange={handleDocumentSelected}
            />
            <AssistantContextMenu
              selectedGoalId={selectedGoalId}
              selectedGoalSummary={selectedGoalSummary}
              personas={invokablePersonas}
              personasLoading={personasQuery.isLoading}
              personasError={personasQuery.isError}
              disabled={isPending}
              onGoalSelect={selectGoalMention}
              onPersonaSelect={selectPersonaMention}
            />
            <TooltipProvider delayDuration={150}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 w-10 shrink-0 rounded-xl p-0"
                    disabled={isPending || live !== 'off' || voiceSubmitting || Boolean(voiceRetry)}
                    onClick={() => documentInputRef.current?.click()}
                    aria-label="Attach document or audio"
                    title="Attach document or audio"
                  >
                    <Paperclip className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Attach document or audio</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
              <MessageSquareText className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
              <div className="relative min-w-0 flex-1">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-1 top-1/2 z-0 min-w-0 -translate-y-1/2 overflow-hidden whitespace-pre text-base text-foreground"
                >
                  {renderMentionHighlights(input, invokablePersonas, selectedGoalSummary)}
                </div>
                <Input
                  ref={messageInputRef}
                  className="relative z-10 min-w-0 w-full border-0 bg-transparent px-1 py-2 text-base text-transparent caret-foreground outline-none placeholder:text-muted-foreground selection:bg-primary/20 dark:bg-transparent! dark:text-transparent!"
                  value={input}
                  placeholder={`Message ${mainAgentName}`}
                  aria-label={`Message ${mainAgentName}`}
                  onChange={(event) => setInput(event.target.value)}
                />
              </div>
            </div>
            <Button
              type="submit"
              aria-label={isPending ? (selectedDocument ? 'Uploading' : 'Sending') : 'Send'}
              className="h-10 shrink-0 rounded-xl px-3 sm:px-4"
              disabled={
                isPending ||
                voiceSubmitting ||
                (voiceFile
                  ? Boolean(pendingMainAgentTurn)
                  : input.trim().length === 0 && !selectedDocument)
              }
            >
              <SendHorizontal className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">
                {isPending ? (selectedDocument ? 'Uploading' : 'Sending') : 'Send'}
              </span>
            </Button>
          </div>
        ) : null}
      </div>
    </form>
  );
}
