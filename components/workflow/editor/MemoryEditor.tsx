import type { WorkflowDefinition } from '@/types/workflows';
import {
  type WorkflowMemoryLinkTargetType,
  type MemoryTypeTabId,
  MEMORY_TYPE_TABS,
  type MemoryCatalogItem,
  memoryTypeLabel,
} from '@/types/memory';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/library/shadcn/tooltip';
import DocumentIngestionControl from '@/components/memory-app/DocumentIngestionControl';
import type { WorkflowSelectionModel } from './useWorkflowSelection';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { EditorGraphModel } from './editorGraph';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowOperationsModel } from './useWorkflowOperations';
import {
  isMemoryCatalogRefType,
  workflowMemoryLinkTargetValue,
  memoryCatalogItemMatchesTab,
  memoryCatalogNodeMetadata,
  memoryDisplayName,
  memoryCatalogItemKey,
  readableMemoryValue,
} from './workflowMemory';
import { Label } from '../../library/shadcn/label';
import { Badge } from '../../library/shadcn/badge';
import { Tabs, TabsList, TabsTrigger } from '../../library/shadcn/tabs';
import { Button } from '../../library/shadcn/button';

export function MemoryEditor({
  selection,
  resources,
  workflow,
  graph,
  draft,
  operations,
}: {
  selection: WorkflowSelectionModel;
  resources: WorkflowResourcesModel;
  workflow: WorkflowDefinition;
  graph: EditorGraphModel;
  draft: WorkflowDraftStateModel;
  operations: WorkflowOperationsModel;
}) {
  const { selectedGraphMemory, workflowMemoryDefinitions } = selection;
  const {
    selectedGraphMemoryId,
    workflowMemoryLinksQuery,
    workflowId,
    memoryCatalogQuery,
    selectedMemoryTypeTab,
    workflowMemoriesQuery,
    setSelectedMemoryTypeTab,
  } = resources;
  const { resolvedWorkflowPreview, workflowDocumentOptions } = graph;
  const { agentDefinitions, taskDefinitions, isEditing, applyWorkflowDefinition } = draft;
  const { deleteWorkflowMemoryLinkMutation, addWorkflowMemoryLinkMutation } = operations;

  if (!selectedGraphMemory || !selectedGraphMemoryId) {
    return null;
  }

  const selectedGraphMemoryMetadata = selectedGraphMemory.metadata ?? {};
  const selectedGraphCatalogRefType = isMemoryCatalogRefType(
    selectedGraphMemoryMetadata.catalog_ref_type
  )
    ? selectedGraphMemoryMetadata.catalog_ref_type
    : null;
  const selectedGraphCatalogRefId =
    typeof selectedGraphMemoryMetadata.catalog_ref_id === 'string'
      ? selectedGraphMemoryMetadata.catalog_ref_id
      : null;
  const selectedGraphCatalogKey =
    selectedGraphCatalogRefType && selectedGraphCatalogRefId
      ? `${selectedGraphCatalogRefType}:${selectedGraphCatalogRefId}`
      : null;
  const selectedMemoryBackendLinks =
    selectedGraphCatalogRefType && selectedGraphCatalogRefId
      ? (workflowMemoryLinksQuery.data?.items ?? []).filter(
          (link) =>
            link.refType === selectedGraphCatalogRefType && link.refId === selectedGraphCatalogRefId
        )
      : [];
  const selectedMemoryLinkedTargetKeys = new Set(
    selectedMemoryBackendLinks.map((link) =>
      workflowMemoryLinkTargetValue(link.targetType, link.targetId)
    )
  );
  const memoryAccessAgentDefinitions = Array.from(
    new Map(
      [
        ...(workflow?.agent_definitions ?? []),
        ...(resolvedWorkflowPreview.agent_definitions ?? []),
        ...agentDefinitions,
      ].map((agent) => [agent.id, agent])
    ).values()
  );
  const memoryAccessTaskDefinitions = Array.from(
    new Map(
      [
        ...(workflow?.task_definitions ?? []),
        ...(resolvedWorkflowPreview.task_definitions ?? []),
        ...taskDefinitions,
      ].map((task) => [task.id, task])
    ).values()
  );
  const memoryAccessTargetOptions = [
    {
      key: workflowMemoryLinkTargetValue('workflow'),
      targetType: 'workflow' as const,
      targetId: null,
      label: resolvedWorkflowPreview.name || workflowId,
      detail: 'Workflow default context',
    },
    ...memoryAccessAgentDefinitions.map((agent) => ({
      key: workflowMemoryLinkTargetValue('agent', agent.id),
      targetType: 'agent' as const,
      targetId: agent.id,
      label: agent.name || agent.id,
      detail: 'Agent context',
    })),
    ...memoryAccessTaskDefinitions.map((task) => ({
      key: workflowMemoryLinkTargetValue('task', task.id),
      targetType: 'task' as const,
      targetId: task.id,
      label: task.name || task.id,
      detail: 'Task context',
    })),
  ];
  const unlinkedMemoryAccessTargets = memoryAccessTargetOptions.filter(
    (target) => !selectedMemoryLinkedTargetKeys.has(target.key)
  );
  const memoryAccessTargetLabel = (
    targetType: WorkflowMemoryLinkTargetType,
    targetId?: string | null
  ) => {
    if (targetType === 'workflow') {
      return resolvedWorkflowPreview.name || workflowId;
    }
    if (targetType === 'agent') {
      return (
        memoryAccessAgentDefinitions.find((agent) => agent.id === targetId)?.name ||
        targetId ||
        'Unknown agent'
      );
    }
    if (targetType === 'task') {
      return (
        memoryAccessTaskDefinitions.find((task) => task.id === targetId)?.name ||
        targetId ||
        'Unknown task'
      );
    }
    return targetId || targetType;
  };
  const catalogItems = (memoryCatalogQuery.data?.groups ?? []).flatMap((group) =>
    group.items.map((item) => ({
      groupKey: group.key,
      groupLabel: group.label,
      item,
    }))
  );
  const visibleCatalogItems = catalogItems.filter(({ groupKey, item }) =>
    memoryCatalogItemMatchesTab(item, groupKey, selectedMemoryTypeTab)
  );
  const memoryTypeTabCounts = new Map<MemoryTypeTabId, number>(
    MEMORY_TYPE_TABS.map((tab) => [
      tab.id,
      catalogItems.filter(({ groupKey, item }) =>
        memoryCatalogItemMatchesTab(item, groupKey, tab.id)
      ).length,
    ])
  );
  const selectedMemoryTypeTabDefinition =
    MEMORY_TYPE_TABS.find((tab) => tab.id === selectedMemoryTypeTab) ?? MEMORY_TYPE_TABS[0];
  const applyCatalogItemToSelectedMemoryNode = (item: MemoryCatalogItem) => {
    if (!isEditing) {
      return;
    }

    applyWorkflowDefinition({
      ...resolvedWorkflowPreview,
      memory_definitions: workflowMemoryDefinitions.map((memory) =>
        memory.id === selectedGraphMemoryId
          ? {
              ...memory,
              name: item.label || memory.name,
              description: item.summary || item.preview || memory.description || '',
              memory_type: item.memoryType || memory.memory_type || 'workflow',
              scope: item.scope || memory.scope || 'workflow',
              metadata: {
                ...(memory.metadata ?? {}),
                ...memoryCatalogNodeMetadata(item),
              },
            }
          : memory
      ),
    });
  };
  const applyUploadedDocumentToSelectedMemoryNode = async (result: {
    document_id: string;
    filename: string;
    chunks_created: number;
  }) => {
    applyWorkflowDefinition({
      ...resolvedWorkflowPreview,
      memory_definitions: workflowMemoryDefinitions.map((memory) =>
        memory.id === selectedGraphMemoryId
          ? {
              ...memory,
              name: result.filename || memory.name,
              description: `${result.chunks_created} memory chunk${
                result.chunks_created === 1 ? '' : 's'
              } uploaded from ${result.filename}.`,
              memory_type: 'archive',
              scope: memory.scope || 'workflow',
              metadata: {
                ...(memory.metadata ?? {}),
                catalog_ref_type: 'memory_collection',
                catalog_ref_id: result.document_id,
                catalog_memory_type: 'archive',
                catalog_embedded: true,
                catalog_document_id: result.document_id,
                catalog_filename: result.filename,
              },
            }
          : memory
      ),
    });
    await Promise.all([workflowMemoriesQuery.refetch(), memoryCatalogQuery.refetch()]);
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold text-teal-950 dark:text-teal-100">Memory List</h3>
        <p className="text-sm text-neutral-500 dark:text-slate-300">
          Select a memory for this node. Filter by memory type to find the right context faster.
        </p>
      </div>

      <div className="space-y-3 rounded-md border border-teal-200 bg-teal-50/45 p-3 dark:border-teal-300/20 dark:bg-teal-500/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label className="text-xs font-medium uppercase tracking-[0.12em] text-teal-700 dark:text-teal-200">
            Current Selection
          </Label>
          <Badge variant="outline">{catalogItems.length} available</Badge>
        </div>
        <div className="rounded-md border border-teal-200/50 bg-white/90 px-3 py-2 dark:border-teal-300/14 dark:bg-slate-950/76">
          <div className="truncate text-sm font-medium text-neutral-900 dark:text-slate-100">
            {memoryDisplayName(selectedGraphMemory)}
          </div>
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-neutral-500 dark:text-slate-400">
            {selectedGraphMemory.description || 'Choose a catalog memory below.'}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label className="text-xs font-medium uppercase tracking-[0.12em] text-teal-700 dark:text-teal-200">
              Memory List
            </Label>
            {memoryCatalogQuery.isFetching ? (
              <span className="text-xs text-neutral-500 dark:text-slate-400">Refreshing...</span>
            ) : null}
          </div>
          {memoryCatalogQuery.isLoading ? (
            <p className="text-sm text-neutral-500 dark:text-slate-400">
              Loading linkable memories...
            </p>
          ) : catalogItems.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-slate-400">
              No memories are available for this workflow.
            </p>
          ) : (
            <Tabs
              value={selectedMemoryTypeTab}
              onValueChange={(value) => setSelectedMemoryTypeTab(value as MemoryTypeTabId)}
            >
              <TabsList className="flex h-auto flex-wrap justify-start gap-1 bg-white p-1 dark:bg-slate-950/78">
                <TooltipProvider delayDuration={150}>
                  {MEMORY_TYPE_TABS.map((tab) => {
                    const count = memoryTypeTabCounts.get(tab.id) ?? 0;
                    return (
                      <Tooltip key={tab.id}>
                        <TooltipTrigger asChild>
                          <TabsTrigger
                            value={tab.id}
                            className="gap-1.5 text-xs"
                            aria-label={`${tab.label} ${count}`}
                            title={tab.description}
                          >
                            {tab.label}
                            <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-500">
                              {count}
                            </span>
                          </TabsTrigger>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-64 text-xs leading-5">
                          {tab.description}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </TooltipProvider>
              </TabsList>
              <p className="mt-2 text-xs text-neutral-500">
                {selectedMemoryTypeTabDefinition.description}
              </p>
              <div className="mt-3 max-h-128 overflow-y-auto pr-1">
                {visibleCatalogItems.length === 0 ? (
                  <p className="rounded-md border border-teal-200/50 bg-white/90 p-3 text-sm text-neutral-500 dark:border-teal-300/14 dark:bg-slate-950/76 dark:text-slate-400">
                    No {selectedMemoryTypeTabDefinition.label.toLowerCase()} memories are available
                    for this workflow.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {visibleCatalogItems.map(({ groupLabel, item }) => {
                      const catalogKey = memoryCatalogItemKey(item);
                      const isSelectedSource = selectedGraphCatalogKey === catalogKey;
                      return (
                        <div
                          key={catalogKey}
                          className="space-y-3 rounded-md border border-teal-200/50 bg-white/90 p-3 shadow-sm dark:border-teal-300/14 dark:bg-slate-950/76 dark:shadow-none"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-medium text-neutral-900">
                                {item.label}
                              </span>
                              <Badge variant="secondary">{groupLabel}</Badge>
                              {item.memoryType ? (
                                <Badge variant="outline">{memoryTypeLabel(item.memoryType)}</Badge>
                              ) : null}
                              {item.sensitive ? (
                                <Badge variant="destructive">Sensitive</Badge>
                              ) : null}
                              {isSelectedSource ? (
                                <Badge variant="secondary">Selected</Badge>
                              ) : null}
                            </div>
                            <p className="line-clamp-2 text-xs leading-5 text-neutral-500">
                              {item.summary || item.preview}
                            </p>
                            <div className="flex flex-wrap gap-1 text-xs text-neutral-500">
                              {item.blockedReason || item.exclusionReason ? (
                                <span>{item.blockedReason || item.exclusionReason}</span>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!isEditing || isSelectedSource || !item.canLink}
                              onClick={() => applyCatalogItemToSelectedMemoryNode(item)}
                            >
                              {isSelectedSource ? 'Selected' : 'Select'}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Tabs>
          )}
        </div>
      </div>

      <div className="space-y-3 rounded-md border border-teal-200 bg-teal-50/45 p-3 dark:border-teal-300/20 dark:bg-teal-500/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Label className="text-xs font-medium uppercase tracking-[0.12em] text-teal-700 dark:text-teal-200">
              Access Targets
            </Label>
            <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
              Grant this selected memory to the workflow, agents, or tasks from the Memory node.
            </p>
          </div>
          <Badge variant="outline">{selectedMemoryBackendLinks.length} linked</Badge>
        </div>

        {!selectedGraphCatalogRefType || !selectedGraphCatalogRefId ? (
          <p className="rounded-md border border-teal-200/50 bg-white/90 p-3 text-sm text-neutral-500 dark:border-teal-300/14 dark:bg-slate-950/76 dark:text-slate-400">
            Select a memory source above before assigning access targets.
          </p>
        ) : workflowMemoryLinksQuery.isLoading ? (
          <p className="text-sm text-neutral-500 dark:text-slate-400">Loading access targets...</p>
        ) : (
          <div className="space-y-3">
            {selectedMemoryBackendLinks.length > 0 ? (
              <div className="space-y-2">
                {selectedMemoryBackendLinks.map((link) => (
                  <div
                    key={link.id}
                    className="flex items-start justify-between gap-3 rounded-md border border-teal-200/50 bg-white/90 px-3 py-2 dark:border-teal-300/14 dark:bg-slate-950/76"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="truncate text-sm font-medium text-neutral-900 dark:text-slate-100">
                        {memoryAccessTargetLabel(link.targetType, link.targetId)}
                      </div>
                      <div className="flex flex-wrap gap-1 text-xs text-neutral-500 dark:text-slate-400">
                        <Badge variant="secondary">{readableMemoryValue(link.targetType)}</Badge>
                        <Badge variant="outline">{readableMemoryValue(link.accessMode)}</Badge>
                        <span>{link.memoryIds.length} records</span>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!isEditing || deleteWorkflowMemoryLinkMutation.isPending}
                      onClick={() => deleteWorkflowMemoryLinkMutation.mutate(link.id)}
                    >
                      Remove access
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-neutral-500 dark:text-slate-400">
                This memory is selected for the node but has no backend access targets yet.
              </p>
            )}

            <div className="space-y-2">
              <Label className="text-xs font-medium uppercase tracking-[0.12em] text-teal-700 dark:text-teal-200">
                Add Access
              </Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {unlinkedMemoryAccessTargets.map((target) => (
                  <button
                    key={target.key}
                    type="button"
                    className="rounded-md border border-teal-200/60 bg-white/90 px-3 py-2 text-left text-sm transition-colors hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-teal-300/14 dark:bg-slate-950/76 dark:text-slate-100 dark:hover:bg-teal-500/10"
                    disabled={!isEditing || addWorkflowMemoryLinkMutation.isPending}
                    onClick={() =>
                      addWorkflowMemoryLinkMutation.mutate({
                        targetType: target.targetType,
                        targetId: target.targetId,
                        refType: selectedGraphCatalogRefType,
                        refId: selectedGraphCatalogRefId,
                      })
                    }
                  >
                    <span className="block truncate font-medium">{target.label}</span>
                    <span className="mt-0.5 block text-xs text-neutral-500 dark:text-slate-400">
                      {target.detail}
                    </span>
                  </button>
                ))}
                {unlinkedMemoryAccessTargets.length === 0 ? (
                  <p className="text-sm text-neutral-500 dark:text-slate-400">
                    All workflow, agent, and task targets already have access.
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </div>

      {isEditing ? (
        <DocumentIngestionControl
          compact
          frame="inline"
          title="Upload file"
          description="Upload a file into memory for use through this node."
          scope="workflow"
          lockedScope
          purpose="workflow"
          workflowId={workflowId}
          workflows={workflowDocumentOptions}
          defaultTags={[
            'document',
            'memory-rag',
            `workflow:${workflowId}`,
            `memory:${selectedGraphMemoryId}`,
          ]}
          onIngested={applyUploadedDocumentToSelectedMemoryNode}
        />
      ) : null}

      {!isEditing ? (
        <p className="text-xs text-neutral-500">Switch to edit mode to select a memory.</p>
      ) : null}
    </div>
  );
}
