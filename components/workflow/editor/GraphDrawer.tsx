import type { WorkflowDefinition } from '@/types/workflows';
import type { WorkflowOperationsModel } from './useWorkflowOperations';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowSaveModel } from './useWorkflowSave';
import type { AgentCommandsModel } from './agentCommands';
import { EdgeEditor } from './EdgeEditor';
import { ArtifactEditor } from './ArtifactEditor';
import { MemoryEditor } from './MemoryEditor';
import { ToolEditor } from './ToolEditor';
import { AgentEditor } from './AgentEditor';
import { TaskEditor } from './TaskEditor';
import { cn } from '@/lib/utils';
import type { WorkflowSelectionModel } from './useWorkflowSelection';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { EditorGraphModel } from './editorGraph';
import type { InspectorContentModel } from './InspectorContent';
import type { WorkflowGraphReviewTarget } from './reviewNotes';
import { memoryDisplayName } from './workflowMemory';

export function GraphDrawer({
  selection,
  draft,
  resources,
  graph,
  workflow,
  operations,
  preview,
  save,
  agentCommands,
  inspector,
}: {
  selection: WorkflowSelectionModel;
  draft: WorkflowDraftStateModel;
  resources: WorkflowResourcesModel;
  graph: EditorGraphModel;
  workflow: WorkflowDefinition;
  operations: WorkflowOperationsModel;
  preview: WorkflowPreviewModel;
  save: WorkflowSaveModel;
  agentCommands: AgentCommandsModel;
  inspector: InspectorContentModel;
}) {
  const {
    selectedTask,
    selectedTaskWasOpenedFromApproval,
    selectedGraphTool,
    selectedGraphToolListOpen,
    selectedGraphMemory,
    selectedGraphArtifact,
  } = selection;
  const { updateWorkflowUrl, selectedGraphAgent } = draft;
  const {
    setSelectedGraphApprovalTaskId,
    setSelectedGraphAgentId,
    selectedGraphToolId,
    setSelectedGraphToolId,
    setSelectedGraphToolIds,
    setSelectedGraphToolNodeId,
    selectedGraphMemoryId,
    setSelectedGraphMemoryId,
    selectedGraphArtifactId,
    setSelectedGraphArtifactId,
    setSelectedGraphEdgeRef,
    activeTab,
  } = resources;
  const { selectedGraphEdge, selectedGraphToolNode } = graph;
  const { renderGraphReviewNote } = inspector;

  const closeSelectedGraphDrawer = () => {
    if (selectedTask) {
      updateWorkflowUrl({ nextTaskId: null });
    }
    setSelectedGraphApprovalTaskId(null);

    if (selectedGraphAgent) {
      setSelectedGraphAgentId(null);
    }

    if (selectedGraphToolId) {
      setSelectedGraphToolId(null);
    }
    setSelectedGraphToolIds([]);
    setSelectedGraphToolNodeId(null);

    if (selectedGraphMemoryId) {
      setSelectedGraphMemoryId(null);
    }

    if (selectedGraphArtifactId) {
      setSelectedGraphArtifactId(null);
    }

    if (selectedGraphEdge) {
      setSelectedGraphEdgeRef(null);
    }
  };

  const selectedApprovalTaskLabel = selectedTaskWasOpenedFromApproval
    ? selectedTask?.name || selectedTask?.id || 'selected task'
    : null;

  if (
    activeTab !== 'graph' ||
    (!selectedTask &&
      !selectedGraphAgent &&
      !selectedGraphTool &&
      !selectedGraphToolListOpen &&
      !selectedGraphMemory &&
      !selectedGraphArtifact &&
      !selectedGraphEdge)
  ) {
    return null;
  }

  const title = selectedGraphEdge
    ? 'Selected Edge'
    : selectedGraphAgent
      ? 'Selected Agent'
      : selectedGraphTool || selectedGraphToolListOpen
        ? 'Selected Tool'
        : selectedGraphMemory
          ? 'Selected Memory'
          : selectedGraphArtifact
            ? 'Selected Artifact'
            : selectedTaskWasOpenedFromApproval
              ? 'Selected Approval Gate'
              : 'Selected Task';
  const description = selectedGraphEdge
    ? 'Workflow connection type, condition, and metadata.'
    : selectedGraphAgent
      ? 'Agent model profile and workflow configuration.'
      : selectedGraphTool || selectedGraphToolListOpen
        ? 'Tool details and linked agents.'
        : selectedGraphMemory
          ? 'Memory details and linked agents or tasks.'
          : selectedGraphArtifact
            ? 'Durable workflow output and its producing task.'
            : selectedTaskWasOpenedFromApproval
              ? `Approval gate for ${selectedApprovalTaskLabel}. Its connector shows the task relationship.`
              : 'Task details, dependencies, and linked agent.';
  const drawerShellClassName = selectedGraphAgent
    ? 'workflow-surface-agent'
    : selectedGraphTool || selectedGraphToolListOpen
      ? 'workflow-surface-tool'
      : selectedGraphMemory
        ? 'workflow-surface-memory'
        : selectedGraphArtifact
          ? 'workflow-surface-task'
          : selectedGraphEdge
            ? 'workflow-surface-edge'
            : 'workflow-surface-task';
  const drawerKicker = selectedGraphEdge
    ? 'Connection'
    : selectedGraphAgent
      ? 'Agent node'
      : selectedGraphTool || selectedGraphToolListOpen
        ? 'Tool node'
        : selectedGraphMemory
          ? 'Memory node'
          : selectedGraphArtifact
            ? 'Artifact node'
            : selectedTaskWasOpenedFromApproval
              ? 'Approval node'
              : 'Task node';
  const selectedReviewTarget: WorkflowGraphReviewTarget | null = selectedGraphEdge
    ? null
    : selectedGraphAgent
      ? {
          type: 'agent',
          id: selectedGraphAgent.id,
          label: selectedGraphAgent.name || selectedGraphAgent.id,
        }
      : selectedGraphTool || selectedGraphToolListOpen
        ? selectedGraphTool
          ? {
              type: 'tool',
              id: selectedGraphTool.id,
              label:
                selectedGraphTool.display_name || selectedGraphTool.name || selectedGraphTool.id,
            }
          : selectedGraphToolNode
            ? {
                type: 'tool',
                id: selectedGraphToolNode.id,
                label:
                  typeof selectedGraphToolNode.data?.label === 'string'
                    ? selectedGraphToolNode.data.label
                    : selectedGraphToolNode.id,
              }
            : null
        : selectedGraphMemory && selectedGraphMemoryId
          ? {
              type: 'memory',
              id: selectedGraphMemoryId,
              label: memoryDisplayName(selectedGraphMemory),
            }
          : selectedGraphArtifact && selectedGraphArtifactId
            ? {
                type: 'artifact',
                id: selectedGraphArtifactId,
                label: selectedGraphArtifact.name || selectedGraphArtifactId,
              }
            : selectedTaskWasOpenedFromApproval && selectedTask
              ? {
                  type: 'approval',
                  id: selectedTask.id,
                  label: `Approval gate for ${selectedTask.name || selectedTask.id}`,
                }
              : selectedTask
                ? {
                    type: 'task',
                    id: selectedTask.id,
                    label: selectedTask.name || selectedTask.id,
                  }
                : null;

  return (
    <>
      <button
        type="button"
        aria-label="Close selected graph drawer"
        className="fixed inset-0 z-40 cursor-default bg-transparent"
        onClick={closeSelectedGraphDrawer}
      />
      <aside
        role="dialog"
        aria-modal="false"
        aria-label={title}
        aria-describedby="workflow-graph-drawer-description"
        className={cn(
          'fixed inset-y-0 right-0 z-50 w-full overflow-y-auto border-l text-slate-100 shadow-[0_0_0_1px_rgba(255,255,255,0.04),0_24px_64px_rgba(2,8,23,0.7)] backdrop-blur-sm sm:max-w-2xl',
          drawerShellClassName
        )}
      >
        <div className="sticky top-0 z-20 border-b border-white/10 bg-slate-950/82 px-4 py-4 shadow-[0_14px_32px_rgba(2,8,23,0.35)] backdrop-blur-md">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                {drawerKicker}
              </p>
              {/*<h2 className="mt-1 truncate text-xl font-semibold text-slate-50">{title}</h2>*/}
              <p
                id="workflow-graph-drawer-description"
                className="mt-1 text-sm leading-5 text-slate-300"
              >
                {description}
              </p>
            </div>
            <button
              type="button"
              className="shrink-0 rounded-lg border border-white/10 bg-white/6 px-3 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/12 hover:text-white"
              onClick={closeSelectedGraphDrawer}
            >
              Close
            </button>
          </div>
        </div>
        <div className="space-y-4 p-4">
          {selectedGraphEdge ? (
            <EdgeEditor
              graph={graph}
              resources={resources}
              selection={selection}
              preview={preview}
              draft={draft}
              inspector={inspector}
            />
          ) : selectedGraphAgent ? (
            <AgentEditor
              draft={draft}
              preview={preview}
              resources={resources}
              operations={operations}
              save={save}
              agentCommands={agentCommands}
              inspector={inspector}
              graph={graph}
            />
          ) : selectedGraphTool || selectedGraphToolListOpen ? (
            <ToolEditor resources={resources} graph={graph} preview={preview} draft={draft} />
          ) : selectedGraphMemory ? (
            <MemoryEditor
              selection={selection}
              resources={resources}
              workflow={workflow}
              graph={graph}
              draft={draft}
              operations={operations}
            />
          ) : selectedGraphArtifact ? (
            <ArtifactEditor
              selection={selection}
              resources={resources}
              draft={draft}
              graph={graph}
            />
          ) : (
            <TaskEditor
              selection={selection}
              resources={resources}
              inspector={inspector}
              graph={graph}
              draft={draft}
              preview={preview}
            />
          )}
          {renderGraphReviewNote(selectedReviewTarget)}
        </div>
      </aside>
    </>
  );
}
