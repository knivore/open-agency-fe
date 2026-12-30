import {
  type WorkflowGraphValidationIssue,
  workflowGraphEdgeTypes,
} from '@/lib/workflows/workflowGraphAdapter';
import type { JsonObject } from '@/types/api';
import type { GraphRuntimeEvent } from '@/modules/react-flow-graph/types';
import type { EditorGraphModel } from './editorGraph';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowSelectionModel } from './useWorkflowSelection';
import {
  type WorkflowGraphReviewTarget,
  nextWorkflowGraphReviewNotes,
  workflowGraphReviewNotesMetadataKey,
  workflowGraphReviewNoteKey,
} from './reviewNotes';
import { Label } from '../../library/shadcn/label';
import { Badge } from '../../library/shadcn/badge';
import { Textarea } from '../../library/shadcn/textarea';
import { formatRuntimeJson, runtimeEventSummary, readGraphEdgeDataString } from './graphEvents';
import { Button } from '../../library/shadcn/button';
import { memoryDisplayName } from './workflowMemory';

export function createInspectorContent(
  graph: EditorGraphModel,
  draft: WorkflowDraftStateModel,
  resources: WorkflowResourcesModel,
  selection: WorkflowSelectionModel
) {
  const {
    workflowInlineWarningIssues,
    workflowGraphReviewNotes,
    resolvedWorkflowPreview,
    workflowGraphReviewNoteByKey,
    workflowGraphDocument,
  } = graph;
  const { isEditing, applyWorkflowDefinition } = draft;
  const { actorUserId } = resources;
  const { memoryMap } = selection;

  const resourceIssuesFor = (
    kind: NonNullable<WorkflowGraphValidationIssue['workflowReference']>['kind'],
    id: string
  ) =>
    workflowInlineWarningIssues.filter(
      (issue) => issue.workflowReference?.kind === kind && issue.workflowReference.id === id
    );

  const renderResourceWarnings = (issues: WorkflowGraphValidationIssue[]) =>
    issues.length > 0 ? (
      <div className="rounded-md border border-amber-200 bg-amber-50/85 p-3 text-sm text-amber-950 dark:border-amber-300/20 dark:bg-amber-500/10 dark:text-amber-100">
        <p className="font-medium">Resource warnings</p>
        <div className="mt-2 space-y-1">
          {issues.slice(0, 5).map((issue) => (
            <p key={issue.id}>{issue.message}</p>
          ))}
          {issues.length > 5 ? <p>{issues.length - 5} more warnings.</p> : null}
        </div>
      </div>
    ) : null;

  const updateWorkflowGraphReviewNote = (target: WorkflowGraphReviewTarget, note: string) => {
    if (!isEditing) {
      return;
    }

    const nextNotes = nextWorkflowGraphReviewNotes(
      workflowGraphReviewNotes,
      target,
      note,
      actorUserId
    );
    const nextMetadata: JsonObject = {
      ...(resolvedWorkflowPreview.metadata ?? {}),
    };

    if (nextNotes.length > 0) {
      nextMetadata[workflowGraphReviewNotesMetadataKey] = nextNotes;
    } else {
      delete nextMetadata[workflowGraphReviewNotesMetadataKey];
    }

    applyWorkflowDefinition({
      ...resolvedWorkflowPreview,
      metadata: nextMetadata,
    });
  };

  const renderGraphReviewNote = (target: WorkflowGraphReviewTarget | null) => {
    if (!target) {
      return null;
    }

    const note = workflowGraphReviewNoteByKey.get(workflowGraphReviewNoteKey(target));

    return (
      <div className="workflow-drawer-fieldset space-y-3 rounded-xl border border-fuchsia-200 bg-fuchsia-50/70 p-3 text-sm dark:border-fuchsia-300/20 dark:bg-fuchsia-500/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Label
              htmlFor={`workflow-graph-review-note-${target.type}-${target.id}`}
              className="text-xs font-medium uppercase tracking-[0.12em] text-fuchsia-700 dark:text-fuchsia-200"
            >
              Review Note
            </Label>
            <p className="mt-1 text-xs text-fuchsia-800/80 dark:text-fuchsia-100/75">
              {target.label}
            </p>
          </div>
          {note ? <Badge variant="outline">Reviewed</Badge> : null}
        </div>
        <Textarea
          id={`workflow-graph-review-note-${target.type}-${target.id}`}
          value={note?.note ?? ''}
          disabled={!isEditing}
          placeholder="Add review context for this node."
          rows={3}
          onChange={(event) => updateWorkflowGraphReviewNote(target, event.target.value)}
        />
        {note?.updated_at ? (
          <p className="text-xs text-fuchsia-800/70 dark:text-fuchsia-100/65">
            Updated {note.updated_at}
            {note.updated_by ? ` by ${note.updated_by}` : ''}
          </p>
        ) : null}
      </div>
    );
  };

  const renderRuntimeEventPanel = (event: GraphRuntimeEvent | false | null | undefined) => {
    if (!event) {
      return null;
    }

    const payloadJson = formatRuntimeJson(event.payload);
    const metadataJson = formatRuntimeJson(event.metadata);
    const summary = runtimeEventSummary(event);

    return (
      <div className="workflow-drawer-fieldset rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-sm dark:border-sky-300/20 dark:bg-sky-500/10 dark:text-slate-200">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium text-sky-950 dark:text-sky-100">Latest runtime event</p>
            <p className="mt-0.5 truncate text-xs text-sky-700 dark:text-sky-200">{event.type}</p>
          </div>
          {event.status ? (
            <Badge
              variant="outline"
              className="shrink-0 bg-white capitalize text-sky-800 dark:border-sky-300/25 dark:bg-sky-500/12 dark:text-sky-100"
            >
              {event.status}
            </Badge>
          ) : null}
        </div>
        <dl className="mt-2 grid gap-1 text-xs text-sky-900 dark:text-slate-200">
          <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-2">
            <dt className="text-sky-700 dark:text-sky-200">Time</dt>
            <dd className="truncate">{event.timestamp}</dd>
          </div>
          {summary ? (
            <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-2">
              <dt className="text-sky-700 dark:text-sky-200">Data</dt>
              <dd className="truncate">{summary}</dd>
            </div>
          ) : null}
        </dl>
        {payloadJson ? (
          <details className="mt-2 rounded border border-sky-200 bg-white dark:border-sky-300/15 dark:bg-slate-950/80">
            <summary className="cursor-pointer px-2 py-1 text-xs font-medium text-sky-800 dark:text-sky-100">
              Payload
            </summary>
            <pre className="max-h-40 overflow-auto border-t border-sky-100 p-2 text-[11px] leading-4 text-neutral-700 dark:border-sky-300/10 dark:text-slate-300">
              {payloadJson}
            </pre>
          </details>
        ) : null}
        {metadataJson ? (
          <details className="mt-2 rounded border border-sky-200 bg-white dark:border-sky-300/15 dark:bg-slate-950/80">
            <summary className="cursor-pointer px-2 py-1 text-xs font-medium text-sky-800 dark:text-sky-100">
              Metadata
            </summary>
            <pre className="max-h-40 overflow-auto border-t border-sky-100 p-2 text-[11px] leading-4 text-neutral-700 dark:border-sky-300/10 dark:text-slate-300">
              {metadataJson}
            </pre>
          </details>
        ) : null}
      </div>
    );
  };

  const memoryIdsForGraphTarget = (targetKind: 'agent' | 'task', targetId: string) =>
    workflowGraphDocument.edges
      .filter(
        (edge) =>
          edge.type === workflowGraphEdgeTypes.memory &&
          readGraphEdgeDataString(edge, 'memoryId') &&
          (targetKind === 'agent'
            ? readGraphEdgeDataString(edge, 'agentId') === targetId
            : readGraphEdgeDataString(edge, 'taskId') === targetId)
      )
      .map((edge) => readGraphEdgeDataString(edge, 'memoryId'))
      .filter((memoryId): memoryId is string => Boolean(memoryId));

  const renderMemoryAccessSummary = (
    targetKind: 'agent' | 'task',
    targetId: string,
    onRemove?: (memoryId: string) => void
  ) => {
    const linkedMemoryIds = memoryIdsForGraphTarget(targetKind, targetId);

    return (
      <div className="space-y-2 rounded-md border border-teal-200 bg-teal-50/50 p-3 dark:border-teal-300/20 dark:bg-teal-500/10">
        <div className="flex items-center justify-between gap-3">
          <Label className="text-xs font-medium uppercase tracking-[0.12em] text-teal-700 dark:text-teal-200">
            Memory Access
          </Label>
          <Badge variant="outline">{linkedMemoryIds.length} linked</Badge>
        </div>
        {linkedMemoryIds.length === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-slate-400">
            No memory nodes are linked to this {targetKind} yet.
          </p>
        ) : (
          <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto pr-1">
            {linkedMemoryIds.map((memoryId) => {
              const memory = memoryMap.get(memoryId);
              return onRemove && isEditing ? (
                <Button
                  key={memoryId}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto max-w-full justify-start whitespace-normal text-left"
                  onClick={() => onRemove(memoryId)}
                >
                  Remove {memory ? memoryDisplayName(memory) : memoryId}
                </Button>
              ) : (
                <Badge key={memoryId} variant="secondary">
                  {memory ? memoryDisplayName(memory) : memoryId}
                </Badge>
              );
            })}
          </div>
        )}
        <p className="text-xs text-neutral-500 dark:text-slate-400">
          Link memory by connecting a Memory node to this{' '}
          {targetKind === 'agent' ? 'Agent' : 'Task'} node in the graph.
        </p>
      </div>
    );
  };
  return {
    renderResourceWarnings,
    resourceIssuesFor,
    renderMemoryAccessSummary,
    renderRuntimeEventPanel,
    renderGraphReviewNote,
  };
}

export type InspectorContentModel = ReturnType<typeof createInspectorContent>;
