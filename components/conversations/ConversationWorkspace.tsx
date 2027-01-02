'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { X, ChevronRight } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { AssistantMarkdown } from '@/components/conversations/AssistantMarkdown';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/library/shadcn/tooltip';
import CodingEvidencePanel from '@/components/conversations/CodingEvidencePanel';
import { type ConversationWorkspaceProps, useConversationState } from './chat/useConversationState';
import { useConversationActivity } from './chat/useConversationActivity';
import { useConversationQueries } from './chat/useConversationQueries';
import { useVoiceReplyPlayback } from './chat/useVoiceReplyPlayback';
import { useConversationThread } from './chat/useConversationThread';
import { useConversationNavigation } from './chat/useConversationNavigation';
import { useConversationDocuments } from './chat/useConversationDocuments';
import { useVoiceSubmission } from './chat/useVoiceSubmission';
import { useConversationActions } from './chat/useConversationActions';
import { ConversationHistory } from './chat/ConversationHistory';
import { buildVoicePresentation } from './chat/VoicePresentation';
import { ConversationHeader } from './chat/ConversationHeader';
import { ConversationTranscript } from './chat/ConversationTranscript';
import { ConversationComposer } from './chat/ConversationComposer';
import { PendingApprovalsPanel } from './approvals/PendingApprovalsPanel';
import { messageComesAfterCursor } from './chat/turns';
import voiceStyles from './voice.module.css';
import { VoiceCompanion } from './VoiceCompanion';
import { ConversationPageContextRegistrar } from './chat/ConversationPageContext';
import { VoiceWindows } from './VoiceWindows';
import { voiceDestination } from './voiceWindowState';
import { ConversationDocumentsDrawer } from './chat/ConversationDocumentsDrawer';

export default function ConversationWorkspace(props: ConversationWorkspaceProps) {
  const sessionState = useConversationState(props);
  const activity = useConversationActivity(sessionState);
  const queries = useConversationQueries(sessionState, activity);
  useVoiceReplyPlayback(sessionState, activity);
  const thread = useConversationThread(sessionState, activity, queries);
  const navigation = useConversationNavigation(sessionState, activity, queries, thread);
  const documents = useConversationDocuments(sessionState, queries, navigation, activity);
  const voice = useVoiceSubmission(sessionState, thread, activity, navigation, queries);
  const actions = useConversationActions(
    sessionState,
    activity,
    voice,
    documents,
    navigation,
    queries
  );
  const historyPanel = (
    <ConversationHistory sessionState={sessionState} navigation={navigation} queries={queries} />
  );
  const voiceView = buildVoicePresentation(activity, sessionState, voice);
  const conversationHeader = (
    <ConversationHeader
      sessionState={sessionState}
      voice={voice}
      activity={activity}
      voiceView={voiceView}
      queries={queries}
      navigation={navigation}
      historyPanel={historyPanel}
      documents={documents}
    />
  );
  const transcript = (
    <ConversationTranscript
      sessionState={sessionState}
      activity={activity}
      queries={queries}
      actions={actions}
      thread={thread}
      voice={voice}
    />
  );
  const { chatSource: source, clearSource } = props;
  const openedSource = useRef<typeof source>(undefined);
  const { dispatch, routes } = sessionState.desktop;
  const { setHistoryOpen: showHistory, setDrawerOpen: showDrawer, messageInputRef } = sessionState;
  useEffect(() => {
    if (!source || openedSource.current === source) return;
    openedSource.current = source;
    showHistory(false);
    if (!props.companion) {
      // Hide, never close, the source window and any unsaved work alongside it.
      dispatch({ type: 'hideAll' });
      showDrawer(true);
    }
  }, [source, props.companion, dispatch, showHistory, showDrawer]);
  useEffect(() => {
    if (!source) return;
    const frame = requestAnimationFrame(() => messageInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [source, messageInputRef]);
  const composer = (
    <>
      {source && (
        <div
          data-assistant-ui
          className="mx-auto flex w-full max-w-lg shrink-0 items-center gap-2 px-4 py-1 text-xs"
        >
          <span className="text-muted-foreground">Source</span>
          <a
            className="min-w-0 truncate font-medium text-primary underline underline-offset-4"
            title={source.title ?? undefined}
            href={source.route}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              const parent = voiceDestination(routes, source.route);
              if (
                props.companion ||
                !parent ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              dispatch({
                type: 'open',
                routes: [{ ...parent, path: source.route, name: source.title || parent.name }],
              });
            }}
          >
            {source.title}
          </a>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Remove reference"
            onClick={clearSource}
          >
            <X aria-hidden />
          </Button>
        </div>
      )}
      <ConversationComposer
        actions={actions}
        sessionState={sessionState}
        activity={activity}
        queries={queries}
        thread={thread}
        voice={voice}
        documents={documents}
        voiceView={voiceView}
      />
    </>
  );

  const {
    approvalItems,
    isPopup,
    latestUserTurn,
    pendingReviewIds,
    reviewHref,
    captureError,
    playbackError,
    transcriptPreview,
    live,
    meters,
    listenNow,
    generatedFiles,
  } = activity;
  const {
    mainAgentName,
    isPending,
    voiceFirst,
    transcriptVisible,
    messages,
    desktop,
    hasVoiceDrawer,
    drawerOpen,
    setDrawerOpen,
    companion,
    liveRecordingError,
    error,
    voiceRetry,
    historyOpen,
    setHistoryOpen,
    conversation,
    mainAgentId,
    mainAgentLookupError,
    codingProject,
    desktopHistoryOpen,
    setDesktopHistoryOpen,
    documentsDrawerOpen,
    setDocumentsDrawerOpen,
  } = sessionState;
  const { handleApprovalDecision } = actions;
  const { captionReply, voicePhase, closeVoiceOptions, voiceInput } = voiceView;
  const { always, readyForVoice, handleLiveVoiceToggle } = voice;
  const { currentAssistantPageTarget } = queries;

  const approvalPanel = (
    <PendingApprovalsPanel
      approvals={approvalItems}
      mainAgentName={mainAgentName}
      isPending={isPending}
      isPopup={isPopup}
      voiceFirst={voiceFirst}
      onDecision={handleApprovalDecision}
    />
  );
  const latestApprovalResult =
    voiceFirst && !transcriptVisible
      ? messages.findLast(
          (message) =>
            message.message_type === 'approval_result' &&
            (!latestUserTurn || messageComesAfterCursor(messages, message.id, latestUserTurn.id))
        )
      : undefined;
  const approvalResultText =
    latestApprovalResult?.plain_text?.trim() ||
    [latestApprovalResult?.content?.summary, latestApprovalResult?.content?.reason]
      .filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
      .join(' — ');

  const conversationShell = voiceFirst ? (
    <>
      <div
        className={voiceStyles.main}
        ref={(node) => {
          node?.toggleAttribute('inert', !!desktop.current);
        }}
      >
        {conversationHeader}
        {!(hasVoiceDrawer && drawerOpen) && composer}
        <div id="voice-approvals">{approvalPanel}</div>
        <div aria-live="polite" className="mx-auto w-full max-w-3xl px-4 sm:px-6">
          {pendingReviewIds?.length ? (
            <section
              aria-label="Workflow review"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm text-card-foreground"
            >
              <p className="font-semibold">Workflow step needs approval</p>
              <Button asChild size="sm">
                <Link href={reviewHref} target="_blank" rel="noopener noreferrer">
                  Review workflow step
                </Link>
              </Button>
            </section>
          ) : approvalResultText && captionReply?.message_type !== 'execution_completed' ? (
            <section
              aria-label="Approval result"
              className="mt-4 rounded-xl border bg-card px-4 py-3 text-sm text-card-foreground"
            >
              <p className="mb-1 font-semibold">Approval result</p>
              <AssistantMarkdown>{approvalResultText}</AssistantMarkdown>
            </section>
          ) : null}
        </div>
        {!drawerOpen && transcript}
      </div>
      {hasVoiceDrawer && drawerOpen && (
        <aside
          className={voiceStyles.drawer}
          aria-label="Transcript"
          ref={(node) => {
            node?.toggleAttribute('inert', !!desktop.current);
          }}
        >
          <h2>
            Transcript
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close transcript"
              onClick={() => setDrawerOpen(false)}
            >
              <X />
            </Button>
          </h2>
          {transcript}
          {!messages.length && (
            <p className="flex-1 px-6 py-5 text-muted-foreground">
              Your conversation will appear here.
            </p>
          )}
          {composer}
        </aside>
      )}
    </>
  ) : (
    <>
      {conversationHeader}
      {approvalPanel}
      {transcript}
      {composer}
    </>
  );

  if (companion) {
    const problem = captureError || liveRecordingError || playbackError || error;
    const miniCaption =
      problem ||
      (voiceRetry
        ? 'Recording awaiting retry'
        : transcriptPreview ||
          (voicePhase === 'standby'
            ? 'Hey ' + mainAgentName
            : voicePhase === 'speaking'
              ? captionReply?.plain_text
              : live !== 'off' && always
                ? 'Always listening'
                : null));
    return (
      <VoiceCompanion
        controls={companion}
        agent={mainAgentName}
        phase={voicePhase}
        caption={miniCaption || undefined}
        meters={meters}
        active={live !== 'off'}
        historyOpen={historyOpen}
        onToggleHistory={() => setHistoryOpen((open) => !open)}
        disabled={!readyForVoice || (live === 'off' && Boolean(voiceRetry))}
        context={currentAssistantPageTarget?.label}
        onToggle={handleLiveVoiceToggle}
        onListenNow={listenNow}
      >
        {(live !== 'off' || captureError) && (
          <details
            className="text-sm text-foreground"
            onToggle={(event) => {
              if (!event.currentTarget.open) closeVoiceOptions();
            }}
          >
            <summary className="cursor-pointer">Voice options</summary>
            {voiceInput}
          </details>
        )}
        {historyOpen ? (
          <div className="min-h-0 flex-1">{historyPanel}</div>
        ) : (
          <>
            {transcript}
            {approvalPanel}
            {composer}
          </>
        )}
      </VoiceCompanion>
    );
  }

  if (isPopup) {
    return <div className="flex h-full min-h-0 flex-col bg-card">{conversationShell}</div>;
  }

  return (
    <>
      <ConversationPageContextRegistrar
        conversation={conversation}
        messages={messages}
        approvals={approvalItems}
        mainAgentId={mainAgentId}
        mainAgentName={mainAgentName}
        mainAgentLookupError={mainAgentLookupError}
      />
      {voiceFirst ? (
        <div className={voiceStyles.workspace}>
          {conversationShell}
          <VoiceWindows
            desktop={desktop}
            agent={mainAgentName}
            phase={voicePhase}
            meters={meters}
            disabled={!readyForVoice || (live === 'off' && Boolean(voiceRetry))}
            toggle={handleLiveVoiceToggle}
            listen={listenNow}
            replies={
              sessionState.voiceSettings.spoken
                ? {
                    muted: activity.muted,
                    toggle: activity.toggleMute,
                  }
                : undefined
            }
          />
        </div>
      ) : (
        <div
          className={`flex min-h-0 overflow-hidden bg-background ${
            codingProject ? 'h-[max(28rem,calc(100dvh-14rem))]' : 'h-full'
          }`}
        >
          <aside
            className={`relative hidden shrink-0 overflow-visible border-r border-border bg-card transition-[width,border-color] duration-300 ease-out md:block ${
              desktopHistoryOpen ? 'w-64' : 'w-0 border-r-transparent'
            }`}
            aria-hidden={!desktopHistoryOpen}
          >
            <div
              className={`h-full transition-transform duration-300 ease-out ${
                desktopHistoryOpen ? 'translate-x-0' : '-translate-x-6'
              }`}
            >
              {historyPanel}
            </div>
          </aside>
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={`hidden self-center rounded-r-full border border-border bg-card px-1.5 py-3 text-muted-foreground shadow-sm shadow-primary/5 transition-all duration-300 hover:text-primary-900 dark:shadow-none md:block ${
                    desktopHistoryOpen
                      ? 'pointer-events-none -ml-6 opacity-0'
                      : 'pointer-events-auto ml-0 opacity-100'
                  }`}
                  onClick={() => setDesktopHistoryOpen(true)}
                  aria-label="Open history sidebar"
                  title="Open history sidebar"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent>Open history sidebar</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <div className="flex min-w-0 flex-1 flex-col">
            {codingProject && (
              <details className="shrink-0 border-b border-border xl:hidden">
                <summary className="cursor-pointer px-4 py-2 text-sm font-medium">
                  Run evidence
                </summary>
                <CodingEvidencePanel messages={messages} compact />
              </details>
            )}
            {conversationShell}
          </div>
          {codingProject && (
            <aside className="hidden w-80 shrink-0 overflow-hidden border-l border-border xl:block 2xl:w-96">
              <CodingEvidencePanel messages={messages} />
            </aside>
          )}
          <aside
            id="conversation-files-drawer"
            className={`relative hidden shrink-0 overflow-hidden border-l border-border bg-card transition-[width,border-color] duration-300 ease-out md:block ${
              documentsDrawerOpen ? 'w-96' : 'w-0 border-l-transparent'
            }`}
            aria-hidden={!documentsDrawerOpen}
          >
            <div
              className={`h-full w-96 transition-transform duration-300 ease-out ${
                documentsDrawerOpen ? 'translate-x-0' : 'translate-x-6'
              }`}
            >
              <ConversationDocumentsDrawer
                conversation={conversation}
                generatedFiles={generatedFiles}
                onClose={() => setDocumentsDrawerOpen(false)}
              />
            </div>
          </aside>
          {documentsDrawerOpen ? (
            <div className="fixed inset-0 z-50 bg-slate-950/30 md:hidden">
              <button
                type="button"
                className="absolute inset-0 h-full w-full cursor-default"
                aria-label="Close conversation files"
                onClick={() => setDocumentsDrawerOpen(false)}
              />
              <aside className="absolute right-0 top-0 h-full w-[min(92vw,24rem)] shadow-2xl">
                <ConversationDocumentsDrawer
                  conversation={conversation}
                  generatedFiles={generatedFiles}
                  onClose={() => setDocumentsDrawerOpen(false)}
                />
              </aside>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
