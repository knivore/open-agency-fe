import { workflowGraphEdgeTypes } from '@/lib/workflows/workflowGraphAdapter';
import { toolDisplayName } from '@/lib/tools/displayName';
import { NativeSelect } from '@/components/library/shadcn/select';
import { FormField } from '@/components/app-shell/FormSection';
import WorkflowEdgeMetadataEditor from '@/components/workflow/WorkflowEdgeMetadataEditor';
import type { EditorGraphModel } from './editorGraph';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowSelectionModel } from './useWorkflowSelection';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { InspectorContentModel } from './InspectorContent';
import { readGraphEdgeDataString, readGraphEdgeDataStringArray } from './graphEvents';
import { Badge } from '../../library/shadcn/badge';
import { memoryDisplayName } from './workflowMemory';
import { Label } from '../../library/shadcn/label';
import { Button } from '../../library/shadcn/button';
import { Input } from '../../library/shadcn/input';

const noGraphEdgeAgentValue = '__no-graph-edge-agent__';

export function EdgeEditor({
  graph,
  resources,
  selection,
  preview,
  draft,
  inspector,
}: {
  graph: EditorGraphModel;
  resources: WorkflowResourcesModel;
  selection: WorkflowSelectionModel;
  preview: WorkflowPreviewModel;
  draft: WorkflowDraftStateModel;
  inspector: InspectorContentModel;
}) {
  const { selectedGraphEdge, selectedGraphEdgeRuntimeEvent, revokeAgentToolAccess } = graph;
  const { selectedGraphEdgeRef, graphEdgeConditionInputRef, setSelectedGraphEdgeRef } = resources;
  const { taskMap, agentMap, memoryMap } = selection;
  const { toolMap } = preview;
  const {
    edgeMetadataByTaskPair,
    invalidEdgeConditionByTaskPair,
    invalidEdgeMetadataByTaskPair,
    isEditing,
    visibleTaskDefinitions,
    visibleAgentDefinitions,
    updateEdgeMetadata,
    updateTaskDefinition,
    updateAgentDefinition,
  } = draft;
  const { renderRuntimeEventPanel } = inspector;

  if (!selectedGraphEdge) {
    return null;
  }

  const sourceTaskId =
    readGraphEdgeDataString(selectedGraphEdge, 'sourceTaskId') ??
    selectedGraphEdgeRef?.sourceTaskId ??
    null;
  const targetTaskId =
    readGraphEdgeDataString(selectedGraphEdge, 'targetTaskId') ??
    selectedGraphEdgeRef?.targetTaskId ??
    null;
  const assignmentAgentId =
    readGraphEdgeDataString(selectedGraphEdge, 'agentId') ?? selectedGraphEdgeRef?.agentId ?? null;
  const assignmentTaskId =
    readGraphEdgeDataString(selectedGraphEdge, 'taskId') ?? selectedGraphEdgeRef?.taskId ?? null;
  const toolAccessToolId =
    readGraphEdgeDataString(selectedGraphEdge, 'toolId') ?? selectedGraphEdgeRef?.toolId ?? null;
  const toolAccessToolIds = [
    ...readGraphEdgeDataStringArray(selectedGraphEdge, 'toolIds'),
    ...(selectedGraphEdgeRef?.toolIds ?? []),
    ...(toolAccessToolId ? [toolAccessToolId] : []),
  ].filter((toolId, index, toolIds) => toolIds.indexOf(toolId) === index);
  const memoryAccessMemoryId =
    readGraphEdgeDataString(selectedGraphEdge, 'memoryId') ??
    selectedGraphEdgeRef?.memoryId ??
    null;
  const sourceTask = sourceTaskId ? taskMap.get(sourceTaskId) : null;
  const targetTask = targetTaskId ? taskMap.get(targetTaskId) : null;
  const assignmentAgent = assignmentAgentId ? agentMap.get(assignmentAgentId) : null;
  const assignmentTask = assignmentTaskId ? taskMap.get(assignmentTaskId) : null;
  const toolAccessTool = toolAccessToolId ? toolMap.get(toolAccessToolId) : null;
  const memoryAccessMemory = memoryAccessMemoryId ? memoryMap.get(memoryAccessMemoryId) : null;
  const taskEdgeKey = sourceTaskId && targetTaskId ? `${sourceTaskId}->${targetTaskId}` : null;
  const edgeMetadata = taskEdgeKey ? edgeMetadataByTaskPair[taskEdgeKey] : null;
  const edgeType =
    edgeMetadata?.edgeType ||
    readGraphEdgeDataString(selectedGraphEdge, 'edgeType') ||
    (selectedGraphEdge.type === workflowGraphEdgeTypes.condition ? 'conditional' : 'default');
  const condition = edgeMetadata?.condition || selectedGraphEdge.label || '';
  const metadataJson =
    edgeMetadata?.metadataJson ||
    (selectedGraphEdge.metadata ? JSON.stringify(selectedGraphEdge.metadata, null, 2) : '');
  const conditionError = taskEdgeKey ? invalidEdgeConditionByTaskPair[taskEdgeKey] : undefined;
  const metadataError = taskEdgeKey ? invalidEdgeMetadataByTaskPair[taskEdgeKey] : undefined;
  const memoryAccessAccess =
    readGraphEdgeDataString(selectedGraphEdge, 'access') ??
    (typeof selectedGraphEdge.metadata?.access === 'string'
      ? selectedGraphEdge.metadata.access
      : null);
  const isTaskDependencyEdge = Boolean(sourceTaskId && targetTaskId);
  const isAssignmentEdge = selectedGraphEdge.type === workflowGraphEdgeTypes.assignment;
  const isToolEdge = selectedGraphEdge.type === workflowGraphEdgeTypes.tool;
  const isMemoryEdge = selectedGraphEdge.type === workflowGraphEdgeTypes.memory;
  const editable = Boolean(isEditing && isTaskDependencyEdge);
  const assignmentTaskIndex = assignmentTaskId
    ? visibleTaskDefinitions.findIndex((task) => task.id === assignmentTaskId)
    : -1;
  const assignmentEditable = Boolean(isEditing && isAssignmentEdge && assignmentTaskIndex >= 0);
  const toolAccessAgentIndex = assignmentAgentId
    ? visibleAgentDefinitions.findIndex((agent) => agent.id === assignmentAgentId)
    : -1;
  const toolAccessEditable = Boolean(
    isEditing && isToolEdge && toolAccessAgentIndex >= 0 && toolAccessToolIds.length > 0
  );
  const memoryAccessAgentIndex = assignmentAgentId
    ? visibleAgentDefinitions.findIndex((agent) => agent.id === assignmentAgentId)
    : -1;
  const memoryAccessTaskIndex = assignmentTaskId
    ? visibleTaskDefinitions.findIndex((task) => task.id === assignmentTaskId)
    : -1;
  const memoryAccessEditable = Boolean(
    isEditing &&
    isMemoryEdge &&
    memoryAccessMemoryId &&
    (memoryAccessAgentIndex >= 0 || memoryAccessTaskIndex >= 0)
  );
  const edgeBadgeLabel = isAssignmentEdge
    ? 'Assignment'
    : isToolEdge
      ? 'Tool access'
      : isMemoryEdge
        ? 'Memory access'
        : edgeType === 'conditional'
          ? 'Conditional'
          : edgeType === 'success'
            ? 'Success'
            : edgeType === 'failure'
              ? 'Failure'
              : 'Dependency';
  const edgeDescription = isAssignmentEdge
    ? 'This connection controls which agent is assigned to execute the task.'
    : isToolEdge
      ? 'This connection gives the agent access to the linked tools.'
      : isMemoryEdge
        ? 'This connection gives the linked agent or task access to the memory.'
        : edgeType === 'conditional'
          ? 'This connection runs only when the condition evaluates to true.'
          : edgeType === 'success'
            ? 'This connection represents the next task after a successful outcome.'
            : edgeType === 'failure'
              ? 'This connection represents the next task after a failed outcome.'
              : 'This connection controls task execution order. The target task waits for the source task.';

  const updateSelectedEdgeMetadata = (updates: Parameters<typeof updateEdgeMetadata>[2]) => {
    if (!sourceTaskId || !targetTaskId) {
      return;
    }

    updateEdgeMetadata(sourceTaskId, targetTaskId, updates);
  };
  const focusConditionInput = () => {
    window.setTimeout(() => {
      graphEdgeConditionInputRef.current?.focus();
      graphEdgeConditionInputRef.current?.select();
    }, 0);
  };
  const makeSelectedEdgeConditional = () => {
    updateSelectedEdgeMetadata({ edgeType: 'conditional' });
    focusConditionInput();
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Badge variant="outline">{edgeBadgeLabel}</Badge>
        <h3 className="text-lg font-semibold text-slate-950 dark:text-slate-100">
          Selected connection
        </h3>
        <p className="text-sm text-neutral-500 dark:text-slate-300">
          {sourceTask && targetTask
            ? `${sourceTask.name} -> ${targetTask.name}`
            : assignmentAgent && assignmentTask
              ? `${assignmentAgent.name} -> ${assignmentTask.name}`
              : assignmentAgent && toolAccessToolIds.length > 0
                ? `${toolAccessToolIds.length === 1 ? (toolAccessTool ? toolDisplayName(toolAccessTool) : toolAccessToolIds[0]) : `${toolAccessToolIds.length} tools`} -> ${assignmentAgent.name}`
                : memoryAccessMemoryId && (assignmentAgent || assignmentTask)
                  ? `${memoryAccessMemory ? memoryDisplayName(memoryAccessMemory) : memoryAccessMemoryId} -> ${
                      assignmentAgent?.name || assignmentTask?.name
                    }`
                  : `${selectedGraphEdge.source} -> ${selectedGraphEdge.target}`}
        </p>
        <p className="text-sm text-neutral-500 dark:text-slate-300">{edgeDescription}</p>
      </div>

      {renderRuntimeEventPanel(selectedGraphEdgeRuntimeEvent)}

      {sourceTask && targetTask ? (
        <div className="grid gap-2 rounded-md border border-slate-200 bg-slate-50/60 p-3 text-sm dark:border-slate-400/20 dark:bg-slate-400/10">
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500 dark:text-slate-400">From</span>
            <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
              {sourceTask.name}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500 dark:text-slate-400">To</span>
            <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
              {targetTask.name}
            </span>
          </div>
        </div>
      ) : assignmentAgent && assignmentTask ? (
        <div className="grid gap-2 rounded-md border border-agent-200 bg-agent-50/60 p-3 text-sm dark:border-agent-400/20 dark:bg-agent-500/10">
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500 dark:text-slate-400">Agent</span>
            <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
              {assignmentAgent.name}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500 dark:text-slate-400">Task</span>
            <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
              {assignmentTask.name}
            </span>
          </div>
        </div>
      ) : assignmentAgent && toolAccessToolIds.length > 0 ? (
        <div className="grid gap-2 rounded-md border border-orange-200 bg-orange-50/60 p-3 text-sm dark:border-orange-400/20 dark:bg-orange-500/10">
          {toolAccessToolIds.length === 1 ? (
            <div className="flex justify-between gap-3">
              <span className="text-neutral-500 dark:text-slate-400">Tool</span>
              <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
                {toolAccessTool ? toolDisplayName(toolAccessTool) : toolAccessToolIds[0]}
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex justify-between gap-3">
                <span className="text-neutral-500 dark:text-slate-400">Tools</span>
                <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
                  {toolAccessToolIds.length} linked
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {toolAccessToolIds.map((toolId) => {
                  const tool = toolMap.get(toolId);
                  return (
                    <Badge key={toolId} variant="secondary">
                      {tool ? toolDisplayName(tool) : toolId}
                    </Badge>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500 dark:text-slate-400">Agent</span>
            <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
              {assignmentAgent.name}
            </span>
          </div>
        </div>
      ) : memoryAccessMemoryId && (assignmentAgent || assignmentTask) ? (
        <div className="grid gap-2 rounded-md border border-teal-200 bg-teal-50/60 p-3 text-sm dark:border-teal-300/20 dark:bg-teal-500/10">
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500 dark:text-slate-400">Memory</span>
            <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
              {memoryAccessMemory ? memoryDisplayName(memoryAccessMemory) : memoryAccessMemoryId}
            </span>
          </div>
          {assignmentAgent ? (
            <div className="flex justify-between gap-3">
              <span className="text-neutral-500 dark:text-slate-400">Agent</span>
              <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
                {assignmentAgent.name}
              </span>
            </div>
          ) : null}
          {assignmentTask ? (
            <div className="flex justify-between gap-3">
              <span className="text-neutral-500 dark:text-slate-400">Task</span>
              <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
                {assignmentTask.name}
              </span>
            </div>
          ) : null}
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500 dark:text-slate-400">Access</span>
            <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
              {memoryAccessAccess || 'read_write'}
            </span>
          </div>
        </div>
      ) : (
        <p className="rounded-md border border-neutral-200 bg-neutral-50/60 p-3 text-sm text-neutral-500 dark:border-white/10 dark:bg-white/4 dark:text-slate-400">
          This connection is derived from agent or tool assignment data. Edit it through the related
          task or agent drawer.
        </p>
      )}

      {assignmentEditable ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`graph-assignment-agent-${selectedGraphEdge.id}`}>Assigned agent</Label>
            <NativeSelect
              id={`graph-assignment-agent-${selectedGraphEdge.id}`}
              value={assignmentTask?.agent_id ?? noGraphEdgeAgentValue}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              onChange={(event) =>
                updateTaskDefinition(assignmentTaskIndex, {
                  agent_id:
                    event.target.value === noGraphEdgeAgentValue ? null : event.target.value,
                })
              }
            >
              <option value={noGraphEdgeAgentValue}>No agent</option>
              {visibleAgentDefinitions.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name || agent.id}
                </option>
              ))}
            </NativeSelect>
            <p className="text-xs text-neutral-500">
              A task can have one assigned agent. Changing this replaces the assignment edge.
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={!assignmentTask?.agent_id}
            onClick={() => updateTaskDefinition(assignmentTaskIndex, { agent_id: null })}
          >
            Remove assignment
          </Button>
        </div>
      ) : toolAccessEditable ? (
        <div className="space-y-4">
          <p className="text-sm text-neutral-600">
            Tool access is controlled by this Tool to Agent edge. Removing access only detaches the
            tool from this agent, and any orphaned connector binding is cleared when the tool is no
            longer referenced anywhere else.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              toolAccessToolIds.forEach((toolId) =>
                revokeAgentToolAccess(
                  visibleAgentDefinitions[toolAccessAgentIndex],
                  toolAccessAgentIndex,
                  toolId
                )
              );
              setSelectedGraphEdgeRef(null);
            }}
          >
            Remove tool access
          </Button>
        </div>
      ) : memoryAccessEditable ? (
        <div className="space-y-4">
          <p className="text-sm text-neutral-600">
            Memory access is controlled by this Memory to Agent/Task edge.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (memoryAccessAgentIndex >= 0) {
                const agent = visibleAgentDefinitions[memoryAccessAgentIndex];
                updateAgentDefinition(memoryAccessAgentIndex, {
                  memory_ids: (agent.memory_ids ?? []).filter(
                    (memoryId) => memoryId !== memoryAccessMemoryId
                  ),
                });
              }
              if (memoryAccessTaskIndex >= 0) {
                const task = visibleTaskDefinitions[memoryAccessTaskIndex];
                updateTaskDefinition(memoryAccessTaskIndex, {
                  memory_ids: (task.memory_ids ?? []).filter(
                    (memoryId) => memoryId !== memoryAccessMemoryId
                  ),
                });
              }
              setSelectedGraphEdgeRef(null);
            }}
          >
            Remove memory access
          </Button>
        </div>
      ) : editable ? (
        <div className="space-y-4">
          {edgeType !== 'conditional' ? (
            <div className="rounded-md border border-violet-200 bg-violet-50/60 p-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-violet-950">Add a condition</p>
                  <p className="text-xs text-violet-700">
                    Convert this dependency into a conditional route and write the expression.
                  </p>
                </div>
                <Button type="button" size="sm" onClick={makeSelectedEdgeConditional}>
                  Make conditional
                </Button>
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor={`graph-edge-type-${selectedGraphEdge.id}`}>Edge Type</Label>
            <NativeSelect
              id={`graph-edge-type-${selectedGraphEdge.id}`}
              value={edgeType}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              onChange={(event) => {
                updateSelectedEdgeMetadata({
                  edgeType: event.target.value,
                });
                if (event.target.value === 'conditional') {
                  focusConditionInput();
                }
              }}
            >
              <option value="default">default</option>
              <option value="conditional">conditional</option>
              <option value="success">success</option>
              <option value="failure">failure</option>
            </NativeSelect>
            <p className="text-xs text-neutral-500">
              Use `conditional` when this path should run only if the condition is true. Success and
              failure mark outcome-specific paths.
            </p>
          </div>

          {edgeType === 'conditional' ? (
            <FormField
              label="Condition"
              htmlFor={`graph-edge-condition-${selectedGraphEdge.id}`}
              className="rounded-md border border-violet-200 bg-violet-50/70 p-3"
            >
              <Input
                aria-describedby={`graph-edge-condition-${selectedGraphEdge.id}` + '-hint'}
                ref={graphEdgeConditionInputRef}
                id={`graph-edge-condition-${selectedGraphEdge.id}`}
                value={condition}
                className={conditionError ? 'border-red-500' : ''}
                placeholder="e.g. task.output.status === 'approved'"
                onChange={(event) =>
                  updateSelectedEdgeMetadata({
                    condition: event.target.value,
                  })
                }
              />
              <div id={`graph-edge-condition-${selectedGraphEdge.id}` + '-hint'}>
                {conditionError ? (
                  <p className="text-xs text-red-600">Condition {conditionError}</p>
                ) : (
                  <div className="space-y-1 text-xs text-violet-700">
                    <p>This expression decides whether the target task is eligible to run.</p>
                    <p>
                      Examples: <code>{`task.output.status === 'approved'`}</code>,{' '}
                      <code>{`inputs.priority === 'high'`}</code>.
                    </p>
                  </div>
                )}
              </div>
            </FormField>
          ) : null}

          <WorkflowEdgeMetadataEditor
            idPrefix={`graph-edge-${selectedGraphEdge.id}`}
            metadataJson={metadataJson}
            metadataError={metadataError}
            onChange={(nextMetadataJson) =>
              updateSelectedEdgeMetadata({
                metadataJson: nextMetadataJson,
              })
            }
          />
        </div>
      ) : !isEditing ? (
        <p className="text-xs text-neutral-500">Switch to edit mode to modify this connection.</p>
      ) : null}
    </div>
  );
}
