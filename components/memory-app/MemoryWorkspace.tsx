'use client';

import { useQueryClient, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  RefreshCw,
  CalendarRange,
  BrainCircuit,
  FileText,
  Sparkles,
  Shield,
  DatabaseZap,
  SlidersHorizontal,
  Bookmark,
} from 'lucide-react';
import {
  type MemoryScope,
  type MemoryType,
  type MemoryStatus,
  MEMORY_TYPES,
  memoryTypeDescription,
  memoryTypeLabel,
} from '@/types/memory';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { usersApi } from '@/lib/api/backend/users';
import { agentsApi } from '@/lib/api/backend/agents';
import { conversationsApi } from '@/lib/api/backend/conversations';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { memoriesApi } from '@/lib/api/backend/memory';
import { appFeedback } from '@/lib/appFeedback';
import { LoadingCard, ErrorAlert, EmptyCard } from '@/components/agent-app/StatePanels';
import PageHeader from '@/components/app-shell/PageHeader';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/library/shadcn/tabs';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import WorkspaceSearch from '@/components/app-shell/WorkspaceSearch';
import { Label } from '@/components/library/shadcn/label';
import { FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { Input } from '@/components/library/shadcn/input';
import DocumentIngestionControl from '@/components/memory-app/DocumentIngestionControl';
import { WorkflowLearningGrantPanel } from '@/components/memory-app/WorkflowLearningGrantPanel';
import {
  memoryMode,
  memoryDocumentId,
  memoryDocumentFilename,
  agentLabel,
  type MemoryBrowseView,
  scopes,
  scopeLabel,
  memoryBrowseViews,
  memoryStatuses,
  titleCase,
  memoryModeOptions,
} from './memory/labels';
import { MemoryTable } from './memory/MemoryTable';
import { GuidedMemoryActions } from './actions/GuidedMemoryActions';
import { DocumentCatalogPanel } from './links/DocumentCatalogPanel';
import { CompactConversationsPanel } from './compact/CompactConversationsPanel';
import { SummaryReviewPanel } from './summaries/SummaryReviewPanel';
import { DailySummaryAdminPanel } from './summaries/DailySummaryAdminPanel';
import { MemoryEmbeddingPanel } from './memory/MemoryEmbeddingPanel';
import { MemoryDetailSheet } from './memory/MemoryDetailSheet';

type MemoryOpsTab = 'browse' | 'create' | 'ingest' | 'compact' | 'summaries' | 'maintenance';

export default function MemoryWorkspace() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<MemoryOpsTab>('browse');
  const [scope, setScope] = useState<MemoryScope | ''>('');
  const [query, setQuery] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<MemoryType[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<MemoryStatus[]>([]);
  const [sourceFilter, setSourceFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [sensitiveFilter, setSensitiveFilter] = useState<'all' | 'sensitive' | 'not_sensitive'>(
    'all'
  );
  const [embeddingFilter, setEmbeddingFilter] = useState<'all' | 'embedded' | 'missing'>('all');
  const [workflowFilter, setWorkflowFilter] = useState('');
  const [documentFilter, setDocumentFilter] = useState('');
  const [sourceConversationId, setSourceConversationId] = useState('');
  const [sourceExecutionId, setSourceExecutionId] = useState('');
  const [summaryDateFrom, setSummaryDateFrom] = useState('');
  const [summaryDateTo, setSummaryDateTo] = useState('');
  const [selectedMemoryId, setSelectedMemoryId] = useState('');
  const [selectedMemoryIds, setSelectedMemoryIds] = useState<Set<string>>(new Set());
  const [isArchivingMemories, setIsArchivingMemories] = useState(false);

  const currentUserQuery = useQuery({
    queryKey: [...queryKeys.backendMemories(), 'current-user'],
    queryFn: () => usersApi.getCurrentUser(),
  });

  const agentsQuery = useQuery({
    queryKey: queryKeys.backendAgents(),
    queryFn: () => agentsApi.listAgents(),
  });

  const conversationsQuery = useQuery({
    queryKey: [...queryKeys.backendMemories(), 'conversation-options'],
    queryFn: () => conversationsApi.listConversations(),
  });

  const workflowsQuery = useQuery({
    queryKey: queryKeys.backendWorkflowList(),
    queryFn: () => workflowsApi.listWorkflows(),
  });

  const memoriesQuery = useQuery({
    queryKey: [
      ...queryKeys.backendMemories(),
      scope,
      query,
      selectedTypes.join(','),
      selectedStatuses.join(','),
      sourceFilter,
      workflowFilter,
      sourceConversationId,
      sourceExecutionId,
      summaryDateFrom,
      summaryDateTo,
    ],
    queryFn: () =>
      memoriesApi.listMemories({
        scope,
        q: query,
        source: sourceFilter || undefined,
        memory_type: selectedTypes,
        status: selectedStatuses,
        workflow_id: workflowFilter || undefined,
        source_conversation_id: sourceConversationId || undefined,
        source_execution_id: sourceExecutionId || undefined,
        summary_date_from: summaryDateFrom || undefined,
        summary_date_to: summaryDateTo || undefined,
        limit: 100,
      }),
  });

  const memories = memoriesQuery.data?.items ?? [];
  const filteredMemories = memories.filter((memory) => {
    if (modeFilter && memoryMode(memory) !== modeFilter) {
      return false;
    }
    if (sensitiveFilter === 'sensitive' && !memory.sensitive) {
      return false;
    }
    if (sensitiveFilter === 'not_sensitive' && memory.sensitive) {
      return false;
    }
    if (embeddingFilter === 'embedded' && !memory.embedding_model_profile_id) {
      return false;
    }
    if (embeddingFilter === 'missing' && memory.embedding_model_profile_id) {
      return false;
    }
    if (documentFilter.trim()) {
      const documentId = memoryDocumentId(memory) || '';
      const documentFilename = memoryDocumentFilename(memory) || '';
      const needle = documentFilter.trim();
      if (!documentId.includes(needle) && !documentFilename.includes(needle)) {
        return false;
      }
    }
    return true;
  });
  const selectedMemory = memories.find((memory) => memory.id === selectedMemoryId) ?? null;
  const agents = agentsQuery.data?.items ?? [];
  const conversations = conversationsQuery.data?.items ?? [];
  const workflows = workflowsQuery.data?.items ?? [];
  const sourceOptions = Array.from(
    new Set(
      memories.map((memory) => memory.source).filter((source): source is string => Boolean(source))
    )
  ).sort();
  const agentOptions = agents.map((agent) => ({ id: agent.id, label: agentLabel(agent) }));
  const conversationOptions = conversations.map((conversation) => ({
    id: conversation.id,
    label: `${conversation.title?.trim() || conversation.channel_display_name?.trim() || 'Untitled'} (${conversation.id})`,
  }));
  const workflowOptions = workflows.map((workflow) => ({
    id: workflow.id,
    label: workflow.name ? `${workflow.name} (${workflow.id})` : workflow.id,
  }));
  const currentUser = currentUserQuery.data;
  const isAdmin = Boolean(currentUser?.roles?.includes('admin'));
  const summaryCount = memories.filter(
    (memory) => memory.memory_type === 'daily_summary' || memory.memory_type === 'run_summary'
  ).length;
  const compactCount = memories.filter(
    (memory) => memory.memory_type === 'context_pack' || memory.source === 'compact_tool'
  ).length;
  const documentCount = new Set(
    memories
      .filter((memory) => memory.source === 'document_upload')
      .map((memory) => memory.metadata?.document_id ?? memory.id)
  ).size;

  const toggleType = (memoryType: MemoryType) => {
    setSelectedTypes((current) =>
      current.includes(memoryType)
        ? current.filter((item) => item !== memoryType)
        : [...current, memoryType]
    );
  };

  const toggleStatus = (status: MemoryStatus) => {
    setSelectedStatuses((current) =>
      current.includes(status) ? current.filter((item) => item !== status) : [...current, status]
    );
  };

  const activeFilterCount =
    Number(Boolean(scope)) +
    Number(Boolean(query.trim())) +
    selectedTypes.length +
    selectedStatuses.length +
    Number(Boolean(sourceFilter)) +
    Number(Boolean(modeFilter)) +
    Number(sensitiveFilter !== 'all') +
    Number(embeddingFilter !== 'all') +
    Number(Boolean(workflowFilter)) +
    Number(Boolean(documentFilter.trim())) +
    Number(Boolean(sourceConversationId.trim())) +
    Number(Boolean(sourceExecutionId.trim())) +
    Number(Boolean(summaryDateFrom)) +
    Number(Boolean(summaryDateTo));

  const clearBrowseFilters = () => {
    setScope('');
    setQuery('');
    setSelectedTypes([]);
    setSelectedStatuses([]);
    setSourceFilter('');
    setModeFilter('');
    setSensitiveFilter('all');
    setEmbeddingFilter('all');
    setWorkflowFilter('');
    setDocumentFilter('');
    setSourceConversationId('');
    setSourceExecutionId('');
    setSummaryDateFrom('');
    setSummaryDateTo('');
  };

  const applyBrowseView = (view: MemoryBrowseView) => {
    clearBrowseFilters();
    if (view === 'missing_embedding') setEmbeddingFilter('missing');
    if (view === 'sensitive') setSensitiveFilter('sensitive');
    if (view === 'archived') setSelectedStatuses(['archived']);
  };

  const archiveMemoryIds = async (memoryIds: string[]) => {
    if (memoryIds.length === 0) return;

    setIsArchivingMemories(true);
    const results = await Promise.allSettled(
      memoryIds.map((memoryId) =>
        memoriesApi.updateMemory(memoryId, {
          confirmed: true,
          patch: { status: 'archived' },
        })
      )
    );
    const failedIds = memoryIds.filter((_, index) => results[index]?.status === 'rejected');
    setSelectedMemoryIds(new Set(failedIds));
    await memoriesQuery.refetch();
    setIsArchivingMemories(false);

    if (failedIds.length === 0) {
      appFeedback.success(`${memoryIds.length} memories archived.`, {
        description: 'The records remain available in the Archived view.',
      });
      return;
    }
    appFeedback.warning(
      `${memoryIds.length - failedIds.length} archived; ${failedIds.length} need attention.`,
      {
        description: 'Failed records remain selected so you can retry safely.',
        action: { label: 'Retry', onClick: () => void archiveMemoryIds(failedIds) },
      }
    );
  };

  const archiveSelectedMemories = () => archiveMemoryIds(Array.from(selectedMemoryIds));

  if (memoriesQuery.isLoading || currentUserQuery.isLoading) {
    return (
      <LoadingCard title="Agent Memory Ops" description="Loading durable memory operations." />
    );
  }

  if (memoriesQuery.isError) {
    return (
      <ErrorAlert
        title="Failed to load durable memories"
        message={memoriesQuery.error.message}
        onRetry={() => memoriesQuery.refetch()}
      />
    );
  }

  if (currentUserQuery.isError) {
    return (
      <ErrorAlert
        title="Failed to load user access"
        message={currentUserQuery.error.message}
        onRetry={() => currentUserQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        tone="memory"
        title="Agent Memory Ops"
        description="Inspect and manage backend durable memory, summaries, and retrieval inputs without treating memory as a standalone tool."
        actions={
          <>
            {isAdmin ? (
              <Badge variant="successful">Admin actions enabled</Badge>
            ) : (
              <Badge variant="outline">Read/write memory console</Badge>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                void Promise.all([memoriesQuery.refetch(), currentUserQuery.refetch()])
              }
              disabled={memoriesQuery.isFetching}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${memoriesQuery.isFetching ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
          </>
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as MemoryOpsTab)}
        className="space-y-5"
      >
        <label className="flex flex-col gap-2 text-sm font-medium sm:hidden">
          Memory section
          <NativeSelect
            value={activeTab}
            onChange={(event) => setActiveTab(event.target.value as MemoryOpsTab)}
          >
            <option value="browse">Browse ({filteredMemories.length})</option>
            <option value="create">Create</option>
            <option value="ingest">Ingest files ({documentCount})</option>
            <option value="compact">Compact conversations ({compactCount})</option>
            <option value="summaries">Summaries ({summaryCount})</option>
            <option value="maintenance">Maintenance</option>
          </NativeSelect>
        </label>
        <TabsList className="hidden h-auto flex-wrap justify-start gap-1 sm:flex">
          <TabsTrigger value="browse" className="gap-2">
            <CalendarRange className="h-4 w-4" />
            Browse
            <Badge variant="secondary" className="ml-1">
              {filteredMemories.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="create" className="gap-2">
            <BrainCircuit className="h-4 w-4" />
            Create
          </TabsTrigger>
          <TabsTrigger value="ingest" className="gap-2">
            <FileText className="h-4 w-4" />
            Ingest Files
            <Badge variant="secondary" className="ml-1">
              {documentCount}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="compact" className="gap-2">
            <Sparkles className="h-4 w-4" />
            Compact Conversations
            <Badge variant="secondary" className="ml-1">
              {compactCount}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="summaries" className="gap-2">
            <Shield className="h-4 w-4" />
            Summaries
            <Badge variant="secondary" className="ml-1">
              {summaryCount}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="maintenance" className="gap-2">
            <DatabaseZap className="h-4 w-4" />
            Maintenance
          </TabsTrigger>
        </TabsList>

        <TabsContent value="browse" className="mt-0 space-y-5">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarRange className="h-5 w-5" />
                Find durable memory
              </CardTitle>
              <CardDescription>
                Search by meaning or keywords, then narrow the results only when you need to.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 min-[80rem]:grid-cols-[180px_minmax(240px,1fr)_180px_auto]">
                <NativeSelect
                  value={scope}
                  onChange={(event) => setScope(event.target.value as MemoryScope | '')}
                  aria-label="Memory scope"
                  className="flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">All scopes</option>
                  {scopes.map((item) => (
                    <option key={item} value={item}>
                      {scopeLabel(item)}
                    </option>
                  ))}
                </NativeSelect>
                <WorkspaceSearch
                  label="Search memory"
                  value={query}
                  onChange={setQuery}
                  placeholder="Search content, summaries, tags, or memory IDs"
                />
                <NativeSelect
                  defaultValue="all"
                  onChange={(event) => applyBrowseView(event.target.value as MemoryBrowseView)}
                  aria-label="Memory view"
                  className="flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {memoryBrowseViews.map((view) => (
                    <option key={view.id} value={view.id}>
                      {view.label}
                    </option>
                  ))}
                </NativeSelect>
                {activeFilterCount > 0 ? (
                  <Button type="button" variant="ghost" onClick={clearBrowseFilters}>
                    Clear {activeFilterCount}
                  </Button>
                ) : null}
              </div>

              <details className="group rounded-xl border border-(--agency-shell-border) bg-(--agency-shell-panel)">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium hover:bg-(--agency-row-hover) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal
                      className="size-4 text-(--agency-shell-muted)"
                      aria-hidden="true"
                    />
                    More filters
                    {activeFilterCount > 0 ? (
                      <Badge variant="secondary">{activeFilterCount} active</Badge>
                    ) : null}
                  </span>
                  <Bookmark
                    className="size-4 text-(--agency-shell-muted) transition-transform group-open:rotate-12"
                    aria-hidden="true"
                  />
                </summary>
                <div className="space-y-4 border-t border-(--agency-shell-border) p-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label>Memory types</Label>
                      <div className="flex flex-wrap gap-2">
                        {MEMORY_TYPES.map((memoryType) => (
                          <button
                            key={memoryType}
                            type="button"
                            title={memoryTypeDescription(memoryType)}
                            onClick={() => toggleType(memoryType)}
                            className={`rounded-full border px-3 py-1 text-xs ${
                              selectedTypes.includes(memoryType)
                                ? 'agency-gradient border-primary-500 text-white'
                                : 'border-primary-200 bg-white text-slate-700 hover:bg-primary-50'
                            }`}
                          >
                            {memoryTypeLabel(memoryType)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Status</Label>
                      <div className="flex flex-wrap gap-2">
                        {memoryStatuses.map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => toggleStatus(status)}
                            className={`rounded-full border px-3 py-1 text-xs ${
                              selectedStatuses.includes(status)
                                ? 'agency-gradient border-primary-500 text-white'
                                : 'border-primary-200 bg-white text-slate-700 hover:bg-primary-50'
                            }`}
                          >
                            {titleCase(status)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                    <FormField label="Source" htmlFor="filter-source">
                      <NativeSelect
                        id="filter-source"
                        value={sourceFilter}
                        onChange={(event) => setSourceFilter(event.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      >
                        <option value="">All sources</option>
                        {sourceOptions.map((source) => (
                          <option key={source} value={source}>
                            {source}
                          </option>
                        ))}
                      </NativeSelect>
                    </FormField>
                    <FormField label="Mode" htmlFor="filter-mode">
                      <NativeSelect
                        id="filter-mode"
                        value={modeFilter}
                        onChange={(event) => setModeFilter(event.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      >
                        <option value="">All modes</option>
                        {memoryModeOptions.map((mode) => (
                          <option key={mode} value={mode}>
                            {titleCase(mode)}
                          </option>
                        ))}
                      </NativeSelect>
                    </FormField>
                    <FormField label="Sensitive" htmlFor="filter-sensitive">
                      <NativeSelect
                        id="filter-sensitive"
                        value={sensitiveFilter}
                        onChange={(event) =>
                          setSensitiveFilter(
                            event.target.value as 'all' | 'sensitive' | 'not_sensitive'
                          )
                        }
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      >
                        <option value="all">All sensitivity</option>
                        <option value="sensitive">Sensitive only</option>
                        <option value="not_sensitive">Not sensitive</option>
                      </NativeSelect>
                    </FormField>
                    <FormField label="Embedding" htmlFor="filter-embedding">
                      <NativeSelect
                        id="filter-embedding"
                        value={embeddingFilter}
                        onChange={(event) =>
                          setEmbeddingFilter(event.target.value as 'all' | 'embedded' | 'missing')
                        }
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      >
                        <option value="all">All vectors</option>
                        <option value="embedded">Embedded</option>
                        <option value="missing">Missing vector</option>
                      </NativeSelect>
                    </FormField>
                  </FormFieldGroup>

                  <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                    <FormField label="Workflow" htmlFor="filter-workflow">
                      <NativeSelect
                        id="filter-workflow"
                        value={workflowFilter}
                        onChange={(event) => setWorkflowFilter(event.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      >
                        <option value="">All workflows</option>
                        {workflows.map((workflow) => (
                          <option key={workflow.id} value={workflow.id}>
                            {workflow.name ? `${workflow.name} (${workflow.id})` : workflow.id}
                          </option>
                        ))}
                      </NativeSelect>
                    </FormField>
                    <FormField label="Document" htmlFor="filter-document">
                      <Input
                        id="filter-document"
                        value={documentFilter}
                        onChange={(event) => setDocumentFilter(event.target.value)}
                        placeholder="document id or filename"
                      />
                    </FormField>
                    <FormField label="Source conversation ID" htmlFor="filter-source-conversation">
                      <Input
                        id="filter-source-conversation"
                        value={sourceConversationId}
                        onChange={(event) => setSourceConversationId(event.target.value)}
                        placeholder="conversation-123"
                      />
                    </FormField>
                    <FormField label="Source execution ID" htmlFor="filter-source-execution">
                      <Input
                        id="filter-source-execution"
                        value={sourceExecutionId}
                        onChange={(event) => setSourceExecutionId(event.target.value)}
                        placeholder="execution-123"
                      />
                    </FormField>
                    <FormField label="Summary date from" htmlFor="filter-summary-date-from">
                      <Input
                        id="filter-summary-date-from"
                        type="date"
                        value={summaryDateFrom}
                        onChange={(event) => setSummaryDateFrom(event.target.value)}
                      />
                    </FormField>
                    <FormField label="Summary date to" htmlFor="filter-summary-date-to">
                      <Input
                        id="filter-summary-date-to"
                        type="date"
                        value={summaryDateTo}
                        onChange={(event) => setSummaryDateTo(event.target.value)}
                      />
                    </FormField>
                  </FormFieldGroup>
                </div>
              </details>
            </CardContent>
          </Card>

          {filteredMemories.length === 0 ? (
            <EmptyCard
              title="No durable memories found"
              description="No durable memories match the current filters."
            />
          ) : (
            <MemoryTable
              memories={filteredMemories}
              onOpenMemory={setSelectedMemoryId}
              selectedMemoryIds={selectedMemoryIds}
              onSelectionChange={setSelectedMemoryIds}
              onArchiveSelected={() => void archiveSelectedMemories()}
              isArchiving={isArchivingMemories}
            />
          )}
        </TabsContent>

        <TabsContent value="create" className="mt-0">
          <GuidedMemoryActions
            agents={agents}
            conversations={conversations}
            memories={memories}
            workflows={workflows}
            onCreated={async () => {
              await Promise.all([
                memoriesQuery.refetch(),
                queryClient.invalidateQueries({ queryKey: queryKeys.backendMemoryCatalog() }),
              ]);
            }}
          />
        </TabsContent>

        <TabsContent value="ingest" className="mt-0 space-y-5">
          <DocumentIngestionControl
            agents={agentOptions}
            conversations={conversationOptions}
            workflows={workflowOptions}
            description="Upload source material into durable archive memory. Use this admin surface for manual or cross-context ingestion."
            onIngested={async () => {
              await memoriesQuery.refetch();
            }}
          />
          <DocumentCatalogPanel onOpenMemory={setSelectedMemoryId} workflows={workflows} />
        </TabsContent>

        <TabsContent value="compact" className="mt-0">
          <CompactConversationsPanel
            conversations={conversations}
            workflows={workflows}
            onChanged={async () => {
              await memoriesQuery.refetch();
            }}
          />
        </TabsContent>

        <TabsContent value="summaries" className="mt-0 space-y-5">
          <WorkflowLearningGrantPanel
            conversations={conversations}
            workflows={workflows}
            ownerId={currentUser?.id}
          />
          <SummaryReviewPanel memories={memories} ownerId={currentUser?.id} />
          <DailySummaryAdminPanel
            isAdmin={isAdmin}
            onCompleted={async () => {
              await memoriesQuery.refetch();
            }}
          />
        </TabsContent>

        <TabsContent value="maintenance" className="mt-0">
          <MemoryEmbeddingPanel
            memories={memories}
            onOpenMemory={setSelectedMemoryId}
            onBackfilled={async () => {
              await memoriesQuery.refetch();
            }}
          />
        </TabsContent>
      </Tabs>

      <MemoryDetailSheet
        key={selectedMemory?.id ?? 'no-selected-memory'}
        memory={selectedMemory}
        memories={memories}
        open={Boolean(selectedMemory)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setSelectedMemoryId('');
          }
        }}
        onChanged={async () => {
          await memoriesQuery.refetch();
        }}
      />
    </div>
  );
}
