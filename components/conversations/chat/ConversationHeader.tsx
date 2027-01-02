import { AlertTriangle, Gauge, Bot, Sparkles, FileText } from 'lucide-react';
import type { ConversationContextUsage } from '@/types/conversations';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/library/shadcn/tooltip';
import { VoiceHome } from '@/components/conversations/VoiceHome';
import { ApprovalReceiptsDialog } from '@/components/conversations/ApprovalReceiptsDialog';
import { Button } from '@/components/library/shadcn/button';
import { Badge } from '@/components/library/shadcn/badge';
import RunBrowserPanel from '@/components/runs/components/RunBrowserPanel';
import { contextUsageTone, formatTokenCount, conversationDisplayTitle, voiceAnswer } from './conversationLabels';
import type { ConversationState } from './useConversationState';
import type { VoiceSubmission } from './useVoiceSubmission';
import type { ConversationActivity } from './useConversationActivity';
import type { VoicePresentation } from './VoicePresentation';
import type { ConversationQueries } from './useConversationQueries';
import type { ConversationNavigation } from './useConversationNavigation';
import type { ConversationDocuments } from './useConversationDocuments';
import { PagePicker } from '../VoiceWindows';
import { ConversationCompactPanel } from './ConversationCompactPanel';
import { ChannelTargetDialog } from './ChannelTargetDialog';

function ConversationContextUsageMeter({
  usage,
  loading,
  onCompact,
}: {
  usage: ConversationContextUsage | null | undefined;
  loading: boolean;
  onCompact: () => void;
}) {
  if (!usage && !loading) {
    return null;
  }

  const tone = contextUsageTone(usage);
  const usagePercent = usage?.usage_percent ?? null;
  const clampedPercent =
    usagePercent == null ? 0 : Math.min(Math.max(Number(usagePercent), 0), 100);
  const modelLabel = usage?.model_profile?.model ?? usage?.model_profile?.name ?? 'selected model';
  const contextWindow = usage?.context_window;
  const hasWindow = typeof contextWindow === 'number' && contextWindow > 0;
  const shouldPrompt = Boolean(usage?.compact_recommended);
  const summarized = usage?.summarized_message_count ?? 0;
  const estimate = hasWindow
    ? `${tone.label} for ${modelLabel}. ${formatTokenCount(usage?.estimated_context_tokens)} of ${formatTokenCount(
        contextWindow
      )} context tokens are currently estimated in the next prompt.`
    : `Set a context window on ${modelLabel} to enable threshold alerts.`;
  const tooltipMessage = summarized
    ? `${estimate} ${summarized} earlier ${summarized === 1 ? 'message is' : 'messages are'} summarized. Your full chat is saved.`
    : estimate;

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            className={`relative flex h-9 w-44 items-center justify-between gap-2 overflow-hidden rounded-md border px-3 text-xs shadow-sm ${tone.border} ${tone.background} ${tone.text} ${
              shouldPrompt ? 'cursor-pointer' : ''
            }`}
            role={shouldPrompt ? 'button' : undefined}
            tabIndex={shouldPrompt ? 0 : undefined}
            onClick={shouldPrompt ? onCompact : undefined}
            onKeyDown={(event) => {
              if (!shouldPrompt || (event.key !== 'Enter' && event.key !== ' ')) {
                return;
              }
              event.preventDefault();
              onCompact();
            }}
            aria-label={tooltipMessage}
          >
            <div className="flex min-w-0 items-center gap-2">
              {shouldPrompt ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <Gauge className="h-4 w-4 shrink-0" />
              )}
              <span className="min-w-0 truncate font-medium">
                {loading && !usage
                  ? 'Measuring...'
                  : `${formatTokenCount(usage?.estimated_context_tokens)} tokens`}
              </span>
            </div>
            {hasWindow ? (
              <span className="shrink-0 font-medium">{usagePercent?.toFixed(0)}%</span>
            ) : null}
            <div className="absolute inset-x-3 bottom-1 h-1 overflow-hidden rounded-full bg-white/80">
              <div
                className={`h-full rounded-full ${tone.bar}`}
                style={{ width: `${hasWindow ? Math.max(clampedPercent, 2) : 0}%` }}
              />
            </div>
          </div>
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-80 max-w-xs text-xs leading-5"
        >
          <div className="font-medium text-slate-900">{tooltipMessage}</div>
          <div className="mt-1 text-slate-600">
            {usage
              ? `${usage.prompt_message_count} prompt messages from ${usage.message_count} conversation messages.`
              : 'Waiting for the active conversation context estimate.'}
          </div>
          {shouldPrompt ? (
            <div className="mt-1 text-slate-600">Click the meter to open compact controls.</div>
          ) : null}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function ConversationHeader({
  sessionState,
  voice,
  activity,
  voiceView,
  queries,
  navigation,
  historyPanel,
  documents,
}: {
  sessionState: ConversationState;
  voice: VoiceSubmission;
  activity: ConversationActivity;
  voiceView: VoicePresentation;
  queries: ConversationQueries;
  navigation: ConversationNavigation;
  historyPanel: React.ReactNode;
  documents: ConversationDocuments;
}) {
  const {
    voiceFirst,
    mainAgentName,
    voiceRoutes,
    desktop,
    voiceRetry,
    messages,
    transcriptVisible,
    voiceButtonRef,
    hasVoiceDrawer,
    setDrawerOpen,
    setVoiceTranscriptOpen,
    user,
    conversation,
    voiceSettings,
    mainAgentRole,
    mainAgentLookupError,
    setHistoryOpen,
    historyOpen,
    setCompactPanelOpen,
    compactPanelOpen,
    setDocumentsDrawerOpen,
    documentsDrawerOpen,
    onOpenFullPage,
    compactForm,
    compactResult,
    compactError,
    compactWorking,
    setDismissedChannelTargetPromptKey,
    browserPanelOpen,
    setBrowserPanelOpen,
  } = sessionState;
  const { always, readyForVoice, handleLiveVoiceToggle, openVoiceText, playSavedVoiceMessage } =
    voice;
  const {
    meters,
    approvalItems,
    latestUserTurn,
    live,
    transcriptPreview,
    listenNow,
    voiceReply,
    playback,
    stopPlayback,
    toggleMute,
    muted,
    isPopup,
  } = activity;
  const {
    voiceLinks,
    captionReply,
    voicePhase,
    voiceStatus,
    closeVoiceOptions,
    voiceInput,
    spellButton,
  } = voiceView;
  const {
    currentAssistantPageTarget,
    contextUsageQuery,
    compactPacksQuery,
    showChannelTargetPanel,
    channelTargetPrompt,
    channelTargetMutation,
  } = queries;
  const { handleNewConversation } = navigation;
  const {
    updateCompactForm,
    runCompactConversation,
    copyCompactContent,
    useCompactContentInNewChat,
    copyCompactPack,
    useCompactPackInNewChat,
    createWorkflowFromCompactPack,
  } = documents;
  return (
    <>
      {voiceFirst ? (
        <VoiceHome
          agent={mainAgentName}
          speaker={voiceView.speaker}
          result={voiceAnswer(voiceView.latestReply)}
          always={always}
          meters={meters}
          links={voiceLinks}
          panel={desktop.panel}
          setPanel={desktop.setPanel}
          interrupt={voiceSettings.interrupt}
          followupSeconds={voiceSettings.seconds}
          routes={voiceRoutes}
          onOpenPage={(route) => desktop.dispatch({ type: 'open', routes: [route] })}
          approvals={approvalItems.filter((item) => item.status === 'pending').length}
          question={latestUserTurn?.plain_text?.trim()}
          turnId={latestUserTurn?.id}
          answer={voiceAnswer(captionReply)}
          active={live !== 'off'}
          disabled={!readyForVoice || (live === 'off' && Boolean(voiceRetry))}
          phase={voicePhase}
          status={voiceStatus || 'Microphone off'}
          transcriptPreview={transcriptPreview}
          textOpen={transcriptVisible}
          transcriptOpen={transcriptVisible}
          voiceButtonRef={voiceButtonRef}
          onToggleVoice={handleLiveVoiceToggle}
          onListenNow={listenNow}
          onCloseOptions={closeVoiceOptions}
          onToggleText={() => (transcriptVisible ? setDrawerOpen(false) : openVoiceText())}
          onToggleTranscript={() =>
            hasVoiceDrawer
              ? setDrawerOpen((open) => !open)
              : setVoiceTranscriptOpen((open) => !open)
          }
        >
          <PagePicker desktop={desktop} />
          {voiceInput}
          {user?.id ? (
            <ApprovalReceiptsDialog
              ownerId={user.id}
              conversation={conversation}
              messages={messages}
            />
          ) : null}
          {(voiceReply || playback !== 'idle') && (
            <Button
              variant="ghost"
              onClick={
                playback === 'idle' && voiceReply
                  ? () => playSavedVoiceMessage(voiceReply)
                  : stopPlayback
              }
            >
              {playback === 'idle' ? 'Play reply' : 'Stop playback'}
            </Button>
          )}
          {spellButton}
          {voiceSettings.spoken && (
            <Button variant="ghost" onClick={toggleMute}>
              {muted ? 'Unmute voice replies' : 'Mute voice replies'}
            </Button>
          )}
        </VoiceHome>
      ) : (
        <div
          className={
            isPopup
              ? 'border-b border-border bg-card px-5 py-4'
              : 'border-b border-border bg-card px-5 py-4 shadow-sm shadow-primary/5 backdrop-blur dark:shadow-none'
          }
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                <Bot className="h-6 w-6" />
                <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="agency-display truncate text-2xl text-foreground">
                    {mainAgentName} Chat
                  </h1>
                  <Badge
                    variant="outline"
                    className="border-(--agency-success-border) bg-(--agency-success-bg) text-(--agency-success-text)"
                  >
                    Online
                  </Badge>
                </div>
                <p className="sr-only">Chat with {mainAgentName}.</p>
                <div className="mt-1 hidden flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground sm:flex">
                  <span className="max-w-xs truncate">
                    {mainAgentRole || 'Conversational orchestrator'}
                  </span>
                  <span className="hidden text-muted-foreground sm:inline">/</span>
                  <span className="max-w-88 truncate">
                    {conversation ? conversationDisplayTitle(conversation) : 'New conversation'}
                  </span>
                  {!conversation ? (
                    <span className="sr-only">Conversation will be created on first message</span>
                  ) : null}
                </div>
                {isPopup && currentAssistantPageTarget ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="border-border bg-accent text-primary">
                      Context: {currentAssistantPageTarget.label}
                    </Badge>
                  </div>
                ) : null}
                {mainAgentLookupError ? (
                  <p className="mt-2 text-sm text-amber-700">{mainAgentLookupError}</p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-col gap-3 lg:shrink-0 lg:items-end">
              <div className="flex flex-wrap gap-2 sm:flex-nowrap lg:justify-end">
                {!isPopup ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="md:hidden"
                      onClick={() => setHistoryOpen((current) => !current)}
                    >
                      {historyOpen ? 'Hide history' : 'View history'}
                    </Button>
                    {conversation ? (
                      <ConversationContextUsageMeter
                        usage={contextUsageQuery.data}
                        loading={contextUsageQuery.isLoading || contextUsageQuery.isFetching}
                        onCompact={() => setCompactPanelOpen(true)}
                      />
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setCompactPanelOpen((current) => !current)}
                      aria-expanded={compactPanelOpen}
                    >
                      <Sparkles className="mr-2 h-4 w-4" />
                      Compact
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDocumentsDrawerOpen((current) => !current)}
                      aria-expanded={documentsDrawerOpen}
                      aria-controls="conversation-files-drawer"
                    >
                      <FileText className="mr-2 h-4 w-4" />
                      Files
                    </Button>
                  </>
                ) : null}
                {isPopup ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="New conversation"
                      onClick={handleNewConversation}
                    >
                      New Chat
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={onOpenFullPage}>
                      Open full page
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          </div>
          {!isPopup && historyOpen ? (
            <div className="mt-4 h-[38dvh] border-t border-border pt-4 md:hidden">
              {historyPanel}
            </div>
          ) : null}
        </div>
      )}

      {!voiceFirst && !isPopup && compactPanelOpen ? (
        <ConversationCompactPanel
          conversation={conversation}
          messages={messages}
          compactPacks={compactPacksQuery.data?.items ?? []}
          compactPacksLoading={compactPacksQuery.isLoading}
          form={compactForm}
          compactResult={compactResult}
          compactError={compactError}
          compactWorking={compactWorking}
          onFormChange={updateCompactForm}
          onPreview={() => void runCompactConversation(false)}
          onSave={() => void runCompactConversation(true)}
          onCopyContent={(content) => void copyCompactContent(content)}
          onUseContentInNewChat={useCompactContentInNewChat}
          onCopyPack={copyCompactPack}
          onUsePackInNewChat={useCompactPackInNewChat}
          onCreateWorkflowFromPack={(pack) => void createWorkflowFromCompactPack(pack)}
          onRefreshPacks={() => void compactPacksQuery.refetch()}
          onClose={() => setCompactPanelOpen(false)}
        />
      ) : null}

      {showChannelTargetPanel && channelTargetPrompt ? (
        <ChannelTargetDialog
          key={`${conversation?.id ?? 'none'}:${conversation?.updated_at ?? ''}:${conversation?.channel_type ?? ''}`}
          conversation={conversation}
          isSaving={channelTargetMutation.isPending}
          promptReason={channelTargetPrompt.reason}
          requestedProvider={channelTargetPrompt.provider}
          onDismiss={() => setDismissedChannelTargetPromptKey(channelTargetPrompt.key)}
          onSave={(patch) => channelTargetMutation.mutate(patch)}
        />
      ) : null}

      {!voiceFirst && conversation?.id && !isPopup ? (
        <section aria-label="Conversation browser" className="shrink-0 border-b px-4 py-2">
          <Button
            variant="outline"
            aria-expanded={browserPanelOpen}
            onClick={() => setBrowserPanelOpen((open) => !open)}
          >
            {browserPanelOpen ? 'Hide browser' : 'View browser'}
          </Button>
          {browserPanelOpen ? (
            <div className="mt-3 max-h-[55vh] overflow-y-auto">
              {/* Remount on conversation changes so private snapshots cannot carry over. */}
              <RunBrowserPanel key={conversation.id} conversationId={conversation.id} />
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
