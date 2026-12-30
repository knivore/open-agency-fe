import { ChevronLeft, ChevronRight, SlidersHorizontal, Play, ShieldCheck, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { GraphNode } from '@/modules/react-flow-graph/types';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
} from '@/components/library/shadcn/dropdown-menu';
import { Button } from '@/components/library/shadcn/button';
import type { WorkflowGraphDensity } from './graphPreferences';
import { workflowGraphNodeTypeLabel } from './nodeDetails';
import {
  type WorkflowRelationshipKind,
  workflowRelationshipOptions,
  type WorkflowRelationshipSummary,
} from './relationships';
import type { WorkflowGraphRuntimeControls } from './types';
import { shortRuntimeRunId } from './runtimeValues';

export function WorkflowGraphLegend() {
  return (
    <div className="workflow-graph-legend-scroll min-h-8 min-w-0 overflow-x-auto rounded-md border border-neutral-200 bg-neutral-50/80 px-2.5 py-2 text-[11px] shadow-inner dark:border-white/10 dark:bg-white/4 dark:text-slate-300">
      <div className="flex w-max items-center gap-3 whitespace-nowrap">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border-2 border-white bg-emerald-500 shadow-sm" />
          Out
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border-2 border-white bg-sky-500 shadow-sm" />
          In
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 rounded-full bg-neutral-400" />
          Static link
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 rounded-full bg-emerald-600" />
          Assignment
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 rounded-full bg-blue-600 shadow-[0_0_0_3px_rgb(37_99_235/0.12)]" />
          Requires approval
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 rounded-full bg-violet-600" />
          Tool access
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 rounded-full bg-cyan-600" />
          Memory access
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 rounded-full bg-slate-500" />
          Dependency
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 rounded-full bg-sky-500 shadow-[0_0_0_3px_rgb(14_165_233/0.12)]" />
          Live transfer
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 border-t border-dashed border-amber-500" />
          Waiting
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 border-t border-dashed border-red-500" />
          Failed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-8 rounded-full bg-emerald-500" />
          Completed
        </span>
        <span className="inline-flex items-center gap-1.5 text-neutral-500 dark:text-slate-400">
          Edge pill opens details
        </span>
      </div>
    </div>
  );
}

export function WorkflowGraphDensityToggle({
  density,
  onDensityChange,
}: {
  density: WorkflowGraphDensity;
  onDensityChange: (density: WorkflowGraphDensity) => void;
}) {
  const options: Array<{ value: WorkflowGraphDensity; label: string; description: string }> = [
    {
      value: 'clean',
      label: 'Clean',
      description: 'Keep every node visible with compact cards and quieter connection labels.',
    },
    {
      value: 'detailed',
      label: 'Detailed',
      description: 'Show expanded node details while keeping connection labels contextual.',
    },
  ];

  return (
    <div
      className="inline-flex h-8 shrink-0 rounded-md border border-neutral-200 bg-white p-0.5 shadow-sm dark:border-white/10 dark:bg-slate-950/72 dark:shadow-none"
      aria-label="Graph detail level"
    >
      {options.map((option) => {
        const active = density === option.value;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            title={option.description}
            className={cn(
              'inline-flex h-7 items-center rounded px-2 text-xs font-semibold transition-colors',
              active
                ? 'bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-100'
                : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100'
            )}
            onClick={() => onDensityChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function WorkflowGraphJumpControl({
  nodes,
  selectedNodeId,
  onSelectedNodeChange,
  onJump,
}: {
  nodes: GraphNode[];
  selectedNodeId: string;
  onSelectedNodeChange: (nodeId: string) => void;
  onJump: (nodeId: string) => void;
}) {
  const disabled = nodes.length === 0;

  return (
    <div className="flex h-8 min-w-0 items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2 shadow-sm dark:border-white/10 dark:bg-slate-950/72 dark:shadow-none">
      <span className="hidden shrink-0 text-xs font-semibold text-neutral-500 dark:text-slate-400 sm:inline">
        Jump
      </span>
      <NativeSelect
        aria-label="Jump to workflow graph node"
        value={selectedNodeId}
        disabled={disabled}
        className="h-6 min-w-0 max-w-48 rounded border-0 bg-transparent px-1 text-xs font-medium text-neutral-800 outline-none disabled:text-neutral-400 dark:text-slate-100 dark:disabled:text-slate-500"
        onChange={(event) => {
          const nodeId = event.target.value;
          onSelectedNodeChange(nodeId);

          if (nodeId) {
            onJump(nodeId);
          }
        }}
      >
        <option value="">Find node</option>
        {nodes.map((node) => (
          <option key={node.id} value={node.id}>
            {workflowGraphNodeTypeLabel(node)}: {node.label}
          </option>
        ))}
      </NativeSelect>
      <button
        type="button"
        disabled={!selectedNodeId}
        className="inline-flex h-6 items-center rounded bg-neutral-900 px-2 text-[11px] font-semibold text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white dark:disabled:bg-white/10 dark:disabled:text-slate-500"
        onClick={() => onJump(selectedNodeId)}
      >
        Go
      </button>
    </div>
  );
}

export function WorkflowSelectionNavigation({
  previousNodeId,
  nextNodeId,
  onNavigate,
}: {
  previousNodeId: string | null;
  nextNodeId: string | null;
  onNavigate: (nodeId: string) => void;
}) {
  if (!previousNodeId && !nextNodeId) return null;

  return (
    <div className="inline-flex h-8 overflow-hidden rounded-md border border-neutral-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-950/72 dark:shadow-none">
      <button
        type="button"
        disabled={!previousNodeId}
        aria-label="Select previous connected node"
        title="Previous connected node"
        className="inline-flex h-8 w-8 items-center justify-center text-neutral-600 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/8"
        onClick={() => previousNodeId && onNavigate(previousNodeId)}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        disabled={!nextNodeId}
        aria-label="Select next connected node"
        title="Next connected node"
        className="inline-flex h-8 w-8 items-center justify-center border-l border-neutral-200 text-neutral-600 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/8"
        onClick={() => nextNodeId && onNavigate(nextNodeId)}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

export function WorkflowRelationshipControls({
  visibility,
  showAllLabels,
  onVisibilityChange,
  onShowAllLabelsChange,
}: {
  visibility: Record<WorkflowRelationshipKind, boolean>;
  showAllLabels: boolean;
  onVisibilityChange: (kind: WorkflowRelationshipKind, visible: boolean) => void;
  onShowAllLabelsChange: (visible: boolean) => void;
}) {
  const visibleCount = workflowRelationshipOptions.filter(
    (option) => visibility[option.kind]
  ).length;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Relationships</span>
          <span className="rounded bg-neutral-100 px-1.5 text-[10px] text-neutral-500 dark:bg-white/8 dark:text-slate-400">
            {visibleCount}/{workflowRelationshipOptions.length}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Visible connections</DropdownMenuLabel>
        {workflowRelationshipOptions.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.kind}
            checked={visibility[option.kind]}
            onCheckedChange={(checked) => onVisibilityChange(option.kind, checked === true)}
          >
            <span className="min-w-0">
              <span className="block font-medium">{option.label}</span>
              <span className="block text-xs text-muted-foreground">{option.description}</span>
            </span>
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={showAllLabels}
          onCheckedChange={(checked) => onShowAllLabelsChange(checked === true)}
        >
          Always show connection labels
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function WorkflowGraphRuntimeControlsBar({
  controls,
}: {
  controls?: WorkflowGraphRuntimeControls;
}) {
  const runId = controls?.runId ?? null;
  const status = controls?.status ?? null;
  const approvalToolId = controls?.approvalToolId ?? null;
  const approvalLabel = controls?.approvalLabel ?? approvalToolId;
  const checkpointResumeTaskId = controls?.checkpointResumeTaskId ?? null;
  const isPending = Boolean(controls?.isPending);
  const canResume =
    Boolean(runId && controls?.onResumeRun) &&
    (status === 'paused' || status === 'waiting_for_approval');
  const canResumeFromCheckpoint = Boolean(
    runId && checkpointResumeTaskId && controls?.onResumeFromCheckpoint
  );
  const canApproveTool = Boolean(
    status === 'waiting_for_approval' && runId && approvalToolId && controls?.onApproveTool
  );
  const canRejectTool = Boolean(
    status === 'waiting_for_approval' && runId && approvalToolId && controls?.onRejectTool
  );

  if (!canResume && !canResumeFromCheckpoint && !canApproveTool && !canRejectTool) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {canResume && runId ? (
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-emerald-800 shadow-sm hover:border-emerald-300 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-300/30 dark:bg-emerald-500/12 dark:text-emerald-100"
          disabled={isPending}
          title={`Resume run ${shortRuntimeRunId(runId)}`}
          onClick={() => controls?.onResumeRun?.(runId)}
        >
          <Play className="h-4 w-4" />
          <span>Resume run</span>
        </button>
      ) : null}
      {canResumeFromCheckpoint && runId ? (
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-cyan-200 bg-cyan-50 px-2 text-cyan-800 shadow-sm hover:border-cyan-300 hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-cyan-300/30 dark:bg-cyan-500/12 dark:text-cyan-100"
          disabled={isPending}
          title={`Resume run ${shortRuntimeRunId(runId)} from the latest checkpoint`}
          onClick={() => controls?.onResumeFromCheckpoint?.(runId)}
        >
          <Play className="h-4 w-4" />
          <span>Resume checkpoint</span>
        </button>
      ) : null}
      {canApproveTool && runId && approvalToolId ? (
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2 text-sky-800 shadow-sm hover:border-sky-300 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-sky-300/30 dark:bg-sky-500/12 dark:text-sky-100"
          disabled={isPending}
          title={`Approve ${approvalLabel ?? approvalToolId} for run ${shortRuntimeRunId(runId)}`}
          onClick={() => controls?.onApproveTool?.(runId, approvalToolId)}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Approve tool</span>
        </button>
      ) : null}
      {canRejectTool && runId && approvalToolId ? (
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2 text-red-800 shadow-sm hover:border-red-300 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-300/30 dark:bg-red-500/12 dark:text-red-100"
          disabled={isPending}
          title={`Reject ${approvalLabel ?? approvalToolId} for run ${shortRuntimeRunId(runId)}`}
          onClick={() => controls?.onRejectTool?.(runId, approvalToolId)}
        >
          <X className="h-4 w-4" />
          <span>Reject tool</span>
        </button>
      ) : null}
    </div>
  );
}

export function WorkflowRelationshipSummaryStrip({
  summary,
}: {
  summary: WorkflowRelationshipSummary | null;
}) {
  if (!summary) {
    return null;
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-2 text-[11px] text-sky-900 shadow-inner dark:border-sky-300/20 dark:bg-sky-500/10 dark:text-sky-100">
      <span className="max-w-56 truncate font-semibold">Selected: {summary.label}</span>
      {summary.items.length > 0 ? (
        summary.items.map((item) => (
          <span
            key={item}
            className="rounded-full border border-sky-200 bg-white/80 px-2 py-0.5 font-medium text-sky-800 dark:border-sky-300/20 dark:bg-slate-950/60 dark:text-sky-100"
          >
            {item}
          </span>
        ))
      ) : (
        <span className="text-sky-700/80 dark:text-sky-100/70">No connected relationships</span>
      )}
    </div>
  );
}
