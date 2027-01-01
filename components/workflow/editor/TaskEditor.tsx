import { cn } from '@/lib/utils';
import WorkflowTaskFocusPanel from '@/components/workflow/WorkflowTaskFocusPanel';
import type { WorkflowSelectionModel } from './useWorkflowSelection';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { InspectorContentModel } from './InspectorContent';
import type { EditorGraphModel } from './editorGraph';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import { Badge } from '../../library/shadcn/badge';
import { Button } from '../../library/shadcn/button';

export function TaskEditor({
  selection,
  resources,
  inspector,
  graph,
  draft,
  preview,
}: {
  selection: WorkflowSelectionModel;
  resources: WorkflowResourcesModel;
  inspector: InspectorContentModel;
  graph: EditorGraphModel;
  draft: WorkflowDraftStateModel;
  preview: WorkflowPreviewModel;
}) {
  const { selectedTask, previousTask, nextTask, selectedTaskIndex, selectAdjacentTask } = selection;
  const { activeTab, setSelectedGraphApprovalTaskId } = resources;
  const {
    renderResourceWarnings,
    resourceIssuesFor,
    renderMemoryAccessSummary,
    renderRuntimeEventPanel,
  } = inspector;
  const { effectiveWorkflowCapabilityTags, selectedTaskRuntimeEvent } = graph;
  const {
    visibleAgentDefinitions,
    isEditing,
    updateWorkflowUrl,
    updateTaskDefinition,
    updateEdgeMetadata,
  } = draft;
  const { behaviorProfiles, assignableToolDefinitions } = preview;
  return selectedTask ? (
    <div className="space-y-4">
      {selection.selectedTaskWasOpenedFromApproval ? (
        <div className="workflow-drawer-fieldset rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-sm text-sky-950 dark:border-sky-300/20 dark:bg-sky-400/10 dark:text-sky-100">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="border-sky-200 bg-white/80 text-sky-800">
                  Approval gate
                </Badge>
                <span className="font-medium">
                  Linked to {selectedTask.name || selectedTask.id}
                </span>
              </div>
              <p className="leading-6 text-sky-900/80 dark:text-sky-100/80">
                This approval node is owned by the task and connected with a Requires approval edge.
                Move the approval node to improve graph layout; update the task approval setting
                below to add or remove the gate.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={selection.focusSelectedApprovalLinkedTask}
            >
              Focus linked task
            </Button>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            'workflow-drawer-fieldset rounded-xl border p-3 text-sm',
            selectedTask.human_approval_required
              ? 'border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-300/20 dark:bg-amber-400/10 dark:text-amber-100'
              : 'border-slate-200 bg-slate-50/80 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300'
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className={
                    selectedTask.human_approval_required
                      ? 'border-amber-200 bg-white/80 text-amber-800 dark:border-amber-300/25 dark:bg-amber-300/10 dark:text-amber-100'
                      : 'border-slate-200 bg-white/80 text-slate-600 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-300'
                  }
                >
                  Approval gate
                </Badge>
                <span className="font-medium">
                  {selectedTask.human_approval_required
                    ? 'Requires human approval'
                    : 'No approval gate'}
                </span>
              </div>
              <p
                className={cn(
                  'leading-6',
                  selectedTask.human_approval_required
                    ? 'text-amber-900/80 dark:text-amber-100/80'
                    : 'text-slate-500 dark:text-slate-400'
                )}
              >
                {selectedTask.human_approval_required
                  ? 'This task has a visible approval node connected by a Requires approval edge.'
                  : 'Enable human approval below if this task needs an explicit review gate.'}
              </p>
            </div>
            {selectedTask.human_approval_required ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={selection.focusSelectedTaskApprovalGate}
              >
                Focus approval gate
              </Button>
            ) : null}
          </div>
        </div>
      )}
      {activeTab === 'graph'
        ? renderResourceWarnings(resourceIssuesFor('task', selectedTask.id))
        : null}
      <WorkflowTaskFocusPanel
        workflowId={resources.workflowId}
        surface={activeTab === 'graph' ? 'graph' : 'builder'}
        selectedTask={selectedTask}
        selectedAgent={selection.selectedTaskAgent}
        workflowCapabilityTags={effectiveWorkflowCapabilityTags}
        visibleAgentDefinitions={visibleAgentDefinitions}
        modelProfiles={behaviorProfiles}
        toolDefinitions={assignableToolDefinitions}
        memoryDefinitions={selection.workflowMemoryDefinitions}
        dependencyLinks={selection.dependencyLinks}
        dependentLinks={selection.dependentLinks}
        preferredDependencyTaskId={
          selection.dependencyTasks.some((task) => task.id === previousTask?.id)
            ? (previousTask?.id ?? null)
            : null
        }
        preferredDependentTaskId={
          selection.dependentTasks.some((task) => task.id === nextTask?.id)
            ? (nextTask?.id ?? null)
            : null
        }
        previousTaskLabel={selection.previousTaskLabel}
        nextTaskLabel={selection.nextTaskLabel}
        isEditing={isEditing}
        onClearSelection={() => {
          setSelectedGraphApprovalTaskId(null);
          updateWorkflowUrl({ nextTaskId: null });
        }}
        onUpdateTask={(updates) => {
          if (selectedTaskIndex >= 0) {
            updateTaskDefinition(selectedTaskIndex, updates);
          }
        }}
        onDependencyEdgeTypeChange={(taskId, edgeType) =>
          updateEdgeMetadata(taskId, selectedTask.id, { edgeType })
        }
        onDependencyConditionChange={(taskId, condition) =>
          updateEdgeMetadata(taskId, selectedTask.id, { condition })
        }
        onDependencyMetadataChange={(taskId, metadataJson) =>
          updateEdgeMetadata(taskId, selectedTask.id, { metadataJson })
        }
        onDependentEdgeTypeChange={(taskId, edgeType) =>
          updateEdgeMetadata(selectedTask.id, taskId, { edgeType })
        }
        onDependentConditionChange={(taskId, condition) =>
          updateEdgeMetadata(selectedTask.id, taskId, { condition })
        }
        onDependentMetadataChange={(taskId, metadataJson) =>
          updateEdgeMetadata(selectedTask.id, taskId, { metadataJson })
        }
        onSelectDependencyTask={(taskId) => {
          setSelectedGraphApprovalTaskId(null);
          updateWorkflowUrl({ nextTaskId: taskId });
        }}
        onSelectDependentTask={(taskId) => {
          setSelectedGraphApprovalTaskId(null);
          updateWorkflowUrl({ nextTaskId: taskId });
        }}
        onSelectPreviousTask={() => selectAdjacentTask('previous')}
        onSelectNextTask={() => selectAdjacentTask('next')}
      />
      {activeTab === 'graph'
        ? renderMemoryAccessSummary('task', selectedTask.id, (memoryId) => {
            if (selectedTaskIndex >= 0) {
              updateTaskDefinition(selectedTaskIndex, {
                memory_ids: (selectedTask.memory_ids ?? []).filter(
                  (candidateId) => candidateId !== memoryId
                ),
              });
            }
          })
        : null}
      {activeTab === 'graph' ? renderRuntimeEventPanel(selectedTaskRuntimeEvent) : null}
    </div>
  ) : null;
}
