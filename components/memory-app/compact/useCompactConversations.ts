import { useRouter } from 'next/navigation';
import { useQueryClient, useQuery, useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  Conversation,
  ConversationCompactResponse,
  ConversationCompactMode,
  ConversationCompactSourceRange,
  ConversationCompactStrategy,
} from '@/types/conversations';
import type { WorkflowDefinition } from '@/types/workflows';
import type {
  CompactBackfillMode,
  CompactBackfillSourceRange,
  CompactBackfillStrategy,
  CompactBackfillResult,
  MemoryRecord,
} from '@/types/memory';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { conversationsApi } from '@/lib/api/backend/conversations';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { appFeedback } from '@/lib/appFeedback';
import { memoriesApi } from '@/lib/api/backend/memory';
import { workflowFromCompactPack } from '@/lib/workflows/compactPackWorkflow';
import { useWorkflowMemoryLinks } from '../links/useWorkflowMemoryLinks';
import { compactPackTitle } from './SavedCompactPacks';
import { memoryMode } from '../memory/labels';

function splitCompactList(value: string) {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function useCompactConversations({
  conversations,
  workflows,
  onChanged,
}: {
  conversations: Conversation[];
  workflows: WorkflowDefinition[];
  onChanged: () => Promise<void> | void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [conversationId, setConversationId] = useState('');
  const [mode, setMode] = useState<CompactBackfillMode>('handoff');
  const [sourceRange, setSourceRange] = useState<CompactBackfillSourceRange>('full');
  const [strategy, setStrategy] = useState<CompactBackfillStrategy>('auto');
  const [tokenBudget, setTokenBudget] = useState('1200');
  const [recentMessageLimit, setRecentMessageLimit] = useState('8');
  const [sourceMessageStartId, setSourceMessageStartId] = useState('');
  const [sourceMessageEndId, setSourceMessageEndId] = useState('');
  const [workflowId, setWorkflowId] = useState('');
  const [customKeep, setCustomKeep] = useState('');
  const [customDrop, setCustomDrop] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [supersedePrevious, setSupersedePrevious] = useState(true);
  const [compactResult, setCompactResult] = useState<ConversationCompactResponse | null>(null);
  const [compactError, setCompactError] = useState<string | null>(null);
  const [backfillUserId, setBackfillUserId] = useState('');
  const [backfillWorkspaceId, setBackfillWorkspaceId] = useState('');
  const [backfillWorkflowId, setBackfillWorkflowId] = useState('');
  const [backfillLimit, setBackfillLimit] = useState('20');
  const [backfillDryRun, setBackfillDryRun] = useState(true);
  const [backfillSkipExisting, setBackfillSkipExisting] = useState(true);
  const [backfillResult, setBackfillResult] = useState<CompactBackfillResult | null>(null);
  const {
    link,
    linkMutation,
    linkedIds: linkedPackIds,
  } = useWorkflowMemoryLinks<MemoryRecord>(workflows, {
    refType: 'memory',
    reference: (pack) => ({ refType: 'memory', refId: pack.id }),
    successMessage: 'Compact pack linked.',
    errorMessage: 'Failed to link compact pack.',
  });

  const compactPacksQuery = useQuery({
    queryKey: [...queryKeys.backendMemories(), 'compact-packs', conversationId],
    queryFn: () =>
      conversationId
        ? conversationsApi.listCompactPacks(conversationId, {
            limit: 20,
            include_superseded: true,
          })
        : Promise.resolve({ items: [] }),
    enabled: Boolean(conversationId),
  });
  const buildCompactPayload = (persist: boolean) => {
    const parsedTokenBudget = Number.parseInt(tokenBudget, 10);
    const parsedRecentLimit = Number.parseInt(recentMessageLimit, 10);
    if (
      sourceRange === 'selected' &&
      (!sourceMessageStartId.trim() || !sourceMessageEndId.trim())
    ) {
      throw new Error('Selected range compaction needs a start and end message id.');
    }
    return {
      mode: mode as ConversationCompactMode,
      token_budget: Number.isFinite(parsedTokenBudget) ? parsedTokenBudget : 1200,
      source_range: sourceRange as ConversationCompactSourceRange,
      source_message_start_id: sourceRange === 'selected' ? sourceMessageStartId.trim() : null,
      source_message_end_id: sourceRange === 'selected' ? sourceMessageEndId.trim() : null,
      recent_message_limit:
        sourceRange === 'older_than_recent' && Number.isFinite(parsedRecentLimit)
          ? parsedRecentLimit
          : undefined,
      workflow_id: workflowId.trim() || null,
      persist,
      confirmed,
      supersede_previous: supersedePrevious,
      strategy: strategy as ConversationCompactStrategy,
      custom_keep: mode === 'custom' ? splitCompactList(customKeep) : null,
      custom_drop: mode === 'custom' ? splitCompactList(customDrop) : null,
    };
  };

  const compactMutation = useMutation({
    mutationFn: ({ persist }: { persist: boolean }) => {
      if (!conversationId) {
        throw new Error('Select a conversation first.');
      }
      return conversationsApi.compactConversation(conversationId, buildCompactPayload(persist));
    },
    onSuccess: async (result) => {
      setCompactResult(result);
      setCompactError(null);
      await Promise.all([
        compactPacksQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendMemories() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendMemoryCatalog() }),
      ]);
      await onChanged();
      appFeedback.success(
        result.status === 'created' ? 'Compact pack saved.' : 'Compact preview ready.'
      );
    },
    onError: (error) => {
      setCompactError(error instanceof Error ? error.message : 'Failed to compact conversation.');
    },
  });

  const backfillMutation = useMutation({
    mutationFn: () => {
      const parsedTokenBudget = Number.parseInt(tokenBudget, 10);
      const parsedRecentLimit = Number.parseInt(recentMessageLimit, 10);
      const parsedLimit = Number.parseInt(backfillLimit, 10);
      return memoriesApi.backfillCompactPacks({
        conversation_id: conversationId || undefined,
        user_id: backfillUserId.trim() || undefined,
        workspace_id: backfillWorkspaceId.trim() || undefined,
        workflow_id: backfillWorkflowId.trim() || workflowId.trim() || undefined,
        mode,
        strategy,
        token_budget: Number.isFinite(parsedTokenBudget) ? parsedTokenBudget : 1200,
        source_range: sourceRange,
        recent_message_limit:
          sourceRange === 'older_than_recent' && Number.isFinite(parsedRecentLimit)
            ? parsedRecentLimit
            : undefined,
        limit: Number.isFinite(parsedLimit) ? parsedLimit : 20,
        dry_run: backfillDryRun,
        confirmed,
        skip_existing: backfillSkipExisting,
        supersede_previous: supersedePrevious,
        custom_keep: mode === 'custom' ? splitCompactList(customKeep) : null,
        custom_drop: mode === 'custom' ? splitCompactList(customDrop) : null,
      });
    },
    onSuccess: async (result) => {
      setBackfillResult(result);
      await Promise.all([
        compactPacksQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendMemories() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendMemoryCatalog() }),
      ]);
      await onChanged();
      appFeedback.success(
        `Compact backfill processed ${result.processed}, created ${result.created}, skipped ${result.skipped}.`
      );
    },
    onError: (error) => {
      appFeedback.error(error instanceof Error ? error.message : 'Failed to run compact backfill.');
    },
  });

  const createWorkflowMutation = useMutation({
    mutationFn: (pack: MemoryRecord) =>
      workflowsApi.createWorkflow(
        workflowFromCompactPack(pack, {
          title: compactPackTitle(pack),
          mode: memoryMode(pack) ?? 'handoff',
          generatedBy: 'memory-ops-compact-ui',
        })
      ),
    onSuccess: async (workflow) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() });
      appFeedback.success('Workflow draft created from compact pack.');
      router.push(`/workflows/${workflow.id}`);
    },
    onError: (error) => {
      appFeedback.error(error instanceof Error ? error.message : 'Failed to create workflow.');
    },
  });

  const copyText = (content: string) => {
    void navigator.clipboard.writeText(content);
    appFeedback.success('Compact content copied.');
  };

  const handlePackInNewChat = (pack: MemoryRecord) => {
    window.localStorage.removeItem('agency.active_conversation_id');
    window.localStorage.setItem(
      'agency.conversation_draft_input',
      `Continue from this compact context pack:\n\n${pack.content}`
    );
    router.push('/assistant');
  };

  return {
    conversationId,
    setConversationId,
    setCompactResult,
    conversations,
    mode,
    setMode,
    tokenBudget,
    setTokenBudget,
    sourceRange,
    setSourceRange,
    strategy,
    setStrategy,
    workflowId,
    setWorkflowId,
    workflows,
    recentMessageLimit,
    setRecentMessageLimit,
    sourceMessageStartId,
    setSourceMessageStartId,
    sourceMessageEndId,
    setSourceMessageEndId,
    customKeep,
    setCustomKeep,
    customDrop,
    setCustomDrop,
    confirmed,
    setConfirmed,
    supersedePrevious,
    setSupersedePrevious,
    compactMutation,
    compactError,
    compactResult,
    copyText,
    link,
    compactPacksQuery,
    handlePackInNewChat,
    createWorkflowMutation,
    linkedPackIds,
    linkMutation,
    backfillUserId,
    setBackfillUserId,
    backfillWorkspaceId,
    setBackfillWorkspaceId,
    backfillWorkflowId,
    setBackfillWorkflowId,
    backfillLimit,
    setBackfillLimit,
    backfillDryRun,
    setBackfillDryRun,
    backfillSkipExisting,
    setBackfillSkipExisting,
    backfillMutation,
    backfillResult,
  };
}

export type CompactConversations = ReturnType<typeof useCompactConversations>;
