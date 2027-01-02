import { readBrowserHint } from '@/lib/browserStorage';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { useState, useEffect, useRef, useTransition } from 'react';
import { isApiError } from '@/lib/api/errors';
import type { CodingProject, CodingMode } from '@/components/conversations/CodingWorkspace';
import type { JsonObject } from '@/types/api';
import type { AuthUser } from '@/types/auth';
import type {
  Conversation,
  ConversationMessage,
  ApprovalRequest,
  ConversationCompactResponse,
} from '@/types/conversations';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { conversationsApi } from '@/lib/api/backend/conversations';
import type { GoalOperatorSummary } from '@/types/goals';
import type { DocumentUploadMode } from '@/types/documents';
import { useVoicePreferences } from '@/lib/voicePreferences';
import { isRecord } from '@/lib/utils';
import { capturePage } from '@/lib/assistant/visiblePage';
import type { AssistantPageContextSnapshot } from '@/components/assistant/AssistantPageContext';
import type { VoiceRoute } from '../VoiceConsole';
import type { CompanionControls } from '../VoiceCompanion';
import type { PendingAsyncTurn, ConversationTurnActivity } from './turns';
import { useVoiceWindows } from '../VoiceWindows';
import { type CompactFormState, defaultCompactForm } from './compactContext';
import type { QueuedRecording, VoiceUpload } from './voiceUploads';

const ACTIVE_CONVERSATION_STORAGE_KEY = 'agency.active_conversation_id';

export const DRAFT_INPUT_STORAGE_KEY = 'agency.conversation_draft_input';

export function isMissingConversationError(error: unknown) {
  return (
    isApiError(error) &&
    error.status === 404 &&
    error.message.toLowerCase().includes('conversation not found')
  );
}

export interface ConversationWorkspaceProps {
  codingWorkspace?: { project: CodingProject; mode: CodingMode };
  /** Older embedding clients can still supply this hint. Presentation follows the surface. */
  interfaceMode?: 'basic' | 'intermediate' | 'advanced';
  voiceFirst?: boolean;
  mode?: 'page' | 'popup';
  voiceRoutes?: VoiceRoute[];
  companion?: CompanionControls;
  voiceActivation?: Pick<CompanionControls,'manualOnly' | 'enableVoice'>;
  contextMetadata?: () => JsonObject;
  chatSource?: AssistantPageContextSnapshot;
  clearSource?: () => void;
  onOpenFullPage?: () => void;
}

export function useConversationState({
  mode = 'page',
  voiceFirst = false,
  voiceRoutes = [],
  voiceActivation,
  companion,
  contextMetadata,
  chatSource,
  clearSource,
  codingWorkspace,
  onOpenFullPage,
}: ConversationWorkspaceProps) {
  const { data: session } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = session?.user as AuthUser | undefined;
  const codingProject = codingWorkspace?.project;
  const activeConversationKey = codingProject
    ? `${ACTIVE_CONVERSATION_STORAGE_KEY}.coding.${user?.id ?? 'session'}.${codingProject}`
    : ACTIVE_CONVERSATION_STORAGE_KEY;
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [approvals, setApprovals] = useState<Record<string, ApprovalRequest>>({});
  // Share invalidations with agent edits. A rename replaces the local detector
  // when the refreshed profile arrives, without resetting the conversation.
  const mainProfile = useQuery({
    queryKey: queryKeys.backendMainAgent(),
    queryFn: () => conversationsApi.getMainAgent(),
    retry: false,
    refetchOnWindowFocus: 'always',
  });
  const mainAgentName = mainProfile.data?.name?.trim() || 'Main Agent';
  const mainAgentRole = mainProfile.data?.description?.trim() || null;
  const mainAgentId = mainProfile.data?.agent_id ?? null;
  const mainAgentLookupError = mainProfile.isError
    ? 'Active main-agent details are temporarily unavailable.'
    : null;
  useEffect(() => {
    if (mainProfile.error)
      console.error('Failed to resolve active main agent profile', mainProfile.error);
  }, [mainProfile.error]);
  const [input, setInput] = useState(() =>
    typeof window === 'undefined'
      ? ''
      : codingProject
        ? ''
        : (readBrowserHint(DRAFT_INPUT_STORAGE_KEY) ?? '')
  );
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [selectedGoalSummary, setSelectedGoalSummary] = useState<GoalOperatorSummary | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<File | null>(null);
  const [selectedDocumentMode, setSelectedDocumentMode] = useState<DocumentUploadMode>('context');
  const [error, setError] = useState<string | null>(null);
  const [pendingAsyncTurns, setPendingAsyncTurns] = useState<PendingAsyncTurn[]>([]);
  const acknowledgedStopsRef = useRef(new Set<string>());
  const [interruptedPendingTurnKey, setInterruptedPendingTurnKey] = useState<string | null>(null);
  const [pendingTurnNow, setPendingTurnNow] = useState(() => Date.now());
  const [turnActivities, setTurnActivities] = useState<Record<string, ConversationTurnActivity>>(
    {}
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [voiceTextOpen, setVoiceTextOpen] = useState(false);
  const { settings: voiceSettings, update: updateVoice } = useVoicePreferences(user?.id);
  // Renaming or replacing the agent must retire the previous wake phrase.
  const savedPronunciation = voiceSettings.pronunciation;
  const pronunciation =
    savedPronunciation &&
    savedPronunciation.agentId === mainAgentId &&
    savedPronunciation.name === mainAgentName
      ? savedPronunciation.spelling
      : undefined;
  const trainingProfile = voiceSettings.learnedWake;
  const learnedWake =
    trainingProfile?.agentId === mainAgentId && trainingProfile.name === mainAgentName
      ? trainingProfile.profile
      : undefined;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const desktop = useVoiceWindows(voiceFirst && !companion, voiceRoutes, mainAgentName);
  const focusedPage = desktop.current?.route;
  const [visible, setVisible] = useState(true);
  const [voiceTranscriptOpen, setVoiceTranscriptOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [desktopHistoryOpen, setDesktopHistoryOpen] = useState(true);
  const [documentsDrawerOpen, setDocumentsDrawerOpen] = useState(false);
  const [compactPanelOpen, setCompactPanelOpen] = useState(false);
  const [browserPanelOpen, setBrowserPanelOpen] = useState(false);
  const [compactForm, setCompactForm] = useState<CompactFormState>(defaultCompactForm);
  const [compactResult, setCompactResult] = useState<ConversationCompactResponse | null>(null);
  const [compactError, setCompactError] = useState<string | null>(null);
  const [compactWorking, setCompactWorking] = useState(false);
  const [dismissedChannelTargetPromptKey, setDismissedChannelTargetPromptKey] = useState<
    string | null
  >(null);
  const hasVoiceDrawer = voiceFirst;
  const transcriptVisible = companion
    ? companion.expanded && !historyOpen
    : hasVoiceDrawer
      ? drawerOpen
      : voiceTranscriptOpen;
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voiceSubmitting, setVoiceSubmitting] = useState(false);
  const [voiceRetry, setVoiceRetry] = useState<VoiceUpload | null>(null);
  const [liveFollowupCount, setLiveFollowupCount] = useState(0);
  const [liveQueueFull, setLiveQueueFull] = useState(false);
  const [liveRecordingError, setLiveRecordingError] = useState<string | null>(null);
  const [voiceOrigin, setVoiceOrigin] = useState<{
    conversationId: string;
    messageId: string;
    live: boolean;
    opening?: string;
    acceptedAt: number;
  } | null>(null);
  const [voiceApprovalRun, setVoiceApprovalRun] = useState<
    (PendingAsyncTurn & { approvalId: string }) | null
  >(null);
  const [workflowReviews, setWorkflowReviews] = useState<{
    origin: string;
    ids: string[];
    runs: Record<string, unknown>;
  } | null>(null);
  const voiceSubmissionTokenRef = useRef(0);
  const voiceUploadActiveRef = useRef(false);
  const queuedLiveRecordingsRef = useRef<QueuedRecording[]>([]);
  // The recording callback lives as long as the microphone. Keep its route
  // current without tearing down the stream on navigation.
  const pageSnapshot = useRef<() => JsonObject | undefined>(() => undefined);
  useEffect(() => {
    const page = contextMetadata?.().page_context;
    if (voiceFirst && !companion && (voiceRoutes.length || focusedPage)) {
      pageSnapshot.current = () => capturePage({
        pathname: focusedPage?.path ?? '/assistant',
        surface: 'voice',
        title: focusedPage?.name ?? 'Voice',
        description:
          'The browser handles explicit requests to open, close, move, resize or tile local page windows on receipt. No external browser tool is needed for these commands.',
        summary: {
          openWindows: desktop.windows.map((w) => w.route.name),
          availablePages: desktop.routes.map((r) => r.name),
        },
      }, Boolean(focusedPage));
      return;
    }
    // Read visible labels once per utterance, including changes that do not re-render React.
    pageSnapshot.current = () =>
      isRecord(page) && typeof page.pathname === 'string' ? capturePage(page as JsonObject) : undefined;
  }, [
    contextMetadata,
    voiceFirst,
    companion,
    focusedPage,
    desktop.windows,
    desktop.routes,
    voiceRoutes.length,
  ]);
  const liveVoiceTurnIdsRef = useRef(new Set<string>());
  const spokenVoiceItemsRef = useRef(new Set<string>());
  const playingVoiceProgressRef = useRef(false);
  const [checkingPendingTurn, setCheckingPendingTurn] = useState(false);
  const [stoppingPendingTurn, setStoppingPendingTurn] = useState(false);
  const [isPending, startTransition] = useTransition();
  const streamRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const latestMessageIdRef = useRef<string | undefined>(undefined);
  const messagesRef = useRef<ConversationMessage[]>([]);
  const activeConversationIdRef = useRef<string | undefined>(undefined);
  const lastContextUsageAlertRef = useRef<string | null>(null);
  const contextScopedConversationIdsRef = useRef<Set<string>>(new Set());
  const suppressedWorkflowAutoOpenRef = useRef<Set<string>>(new Set());
  const initialConversationRestoreRef = useRef(false);
  const optimisticMessageSequenceRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const documentInputRef = useRef<HTMLInputElement | null>(null);
  const messageInputRef = useRef<HTMLInputElement | null>(null);
  const voiceButtonRef = useRef<HTMLButtonElement | null>(null);
  return {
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
    voiceActivation: voiceActivation ?? companion,
    companion,
    pendingTurnNow,
    interruptedPendingTurnKey,
    contextMetadata,
    chatSource,
    clearSource,
    codingProject,
    historySearch,
    dismissedChannelTargetPromptKey,
    setConversation,
    queryClient,
    setDismissedChannelTargetPromptKey,
    input,
    bottomRef,
    historyOpen,
    messageInputRef,
    transcriptRef,
    transcriptVisible,
    setPendingTurnNow,
    lastContextUsageAlertRef,
    messagesRef,
    latestMessageIdRef,
    voiceSubmitting,
    liveFollowupCount,
    spokenVoiceItemsRef,
    playingVoiceProgressRef,
    liveVoiceTurnIdsRef,
    activeConversationIdRef,
    voiceSubmissionTokenRef,
    queuedLiveRecordingsRef,
    setLiveFollowupCount,
    setLiveQueueFull,
    voiceUploadActiveRef,
    setVoiceSubmitting,
    setVoiceRetry,
    setLiveRecordingError,
    setVoiceFile,
    setVoiceOrigin,
    setWorkflowReviews,
    setVoiceApprovalRun,
    setTurnActivities,
    setMessages,
    acknowledgedStopsRef,
    setPendingAsyncTurns,
    setInterruptedPendingTurnKey,
    setApprovals,
    setError,
    setCheckingPendingTurn,
    stoppingPendingTurn,
    setStoppingPendingTurn,
    voiceButtonRef,
    setInput,
    initialConversationRestoreRef,
    activeConversationKey,
    reconnectAttemptRef,
    reconnectTimeoutRef,
    streamRef,
    contextScopedConversationIdsRef,
    suppressedWorkflowAutoOpenRef,
    setCompactResult,
    setCompactError,
    setHistoryOpen,
    setCompactForm,
    compactForm,
    setCompactWorking,
    setCompactPanelOpen,
    router,
    setSelectedDocument,
    setSelectedDocumentMode,
    documentInputRef,
    desktop,
    voiceRoutes,
    pageSnapshot,
    liveQueueFull,
    voiceRetry,
    setVisible,
    visible,
    mainAgentId,
    mainAgentLookupError,
    mainAgentName,
    pronunciation,
    learnedWake,
    updateVoice,
    hasVoiceDrawer,
    setDrawerOpen,
    setVoiceTextOpen,
    setVoiceTranscriptOpen,
    setSelectedGoalId,
    setSelectedGoalSummary,
    voiceFile,
    selectedDocument,
    selectedDocumentMode,
    selectedGoalSummary,
    startTransition,
    codingWorkspace,
    setDocumentsDrawerOpen,
    optimisticMessageSequenceRef,
    desktopHistoryOpen,
    setDesktopHistoryOpen,
    setHistorySearch,
    voiceTextOpen,
    mainAgentRole,
    compactPanelOpen,
    documentsDrawerOpen,
    onOpenFullPage,
    compactResult,
    compactError,
    compactWorking,
    browserPanelOpen,
    setBrowserPanelOpen,
    isPending,
    checkingPendingTurn,
    error,
    liveRecordingError,
    drawerOpen,
    selectedGoalId,
  };
}

export type ConversationState = ReturnType<typeof useConversationState>;
