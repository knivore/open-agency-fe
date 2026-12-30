'use client';

import { useFlowTrace } from './graph/useFlowTrace';
import { timelineHref } from '@/lib/executionLinks';
import { useCallback, type MouseEvent } from 'react';
import {
  GitBranch,
  Route,
  Map as MapIcon,
  X,
  ListChecks,
  Minimize2,
  Maximize2,
} from 'lucide-react';
import type { GraphRuntimeEvent } from '@/modules/react-flow-graph/types';
import GraphCanvas, {
  type GraphEdgeLabelRendererProps,
  type GraphRuntimeEventRendererProps,
} from '@/modules/react-flow-graph/GraphCanvas';
import { cn } from '@/lib/utils';
import WorkflowGraphInspector from '@/components/workflow/WorkflowGraphInspector';
import WorkflowGraphToolbar from '@/components/workflow/WorkflowGraphToolbar';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Input } from '@/components/library/shadcn/input';
import type { WorkflowGraphCanvasProps } from './graph/types';
import { useGraphPreferences } from './graph/useGraphPreferences';
import { useWorkflowGraphDocument } from './graph/useWorkflowGraphDocument';
import { useGraphNavigation } from './graph/useGraphNavigation';
import {
  useGraphTimeline,
  allRuntimeDirectionsValue,
  allRuntimeRunsValue,
} from './graph/useGraphTimeline';
import { useGraphEditing } from './graph/useGraphEditing';
import { runtimeRunId, shortRuntimeRunId } from './graph/runtimeValues';
import { workflowEdgeLabelPresentation, workflowEdgeLabelClassName } from './graph/edgeLabels';
import { WorkflowGraphRuntimeEvent, WorkflowGraphRunSummaryStrip } from './graph/GraphTimeline';
import { WorkflowGraphLaneBackdrop } from './graph/WorkflowGraphLaneBackdrop';
import {
  WorkflowGraphLegend,
  WorkflowRelationshipSummaryStrip,
  WorkflowGraphJumpControl,
  WorkflowSelectionNavigation,
  WorkflowRelationshipControls,
  WorkflowGraphDensityToggle,
  WorkflowGraphRuntimeControlsBar,
} from './graph/GraphControls';

export default function WorkflowGraphCanvas(props: WorkflowGraphCanvasProps) {
  const preferences = useGraphPreferences(props);
  const graph = useWorkflowGraphDocument(preferences);
  const navigation = useGraphNavigation(preferences, graph);
  const timeline = useGraphTimeline(graph, preferences);
  const editing = useGraphEditing(graph, preferences, navigation);

  const {
    workflow,
    showAllEdgeLabels,
    isGraphExpanded,
    className,
    readOnly,
    isMiniMapVisible,
    graphFocusNodeId,
    graphFocusNodeRevision,
    showInspector,
    graphDensity,
    isExecutionTimelineVisible,
    setSelectedRuntimeDirection,
    hideProjectedRuntimeEvents,
    setHideProjectedRuntimeEvents,
    hideRuntimeRunFilter,
    setHasUserSelectedRuntimeRun,
    setSelectedRuntimeRunId,
    isLegendVisible,
    setIsLegendVisible,
    setGraphJumpNodeId,
    relationshipVisibility,
    handleRelationshipVisibilityChange,
    setShowAllEdgeLabels,
    handleGraphDensityChange,
    runtimeControls,
    setIsMiniMapVisible,
  } = preferences;
  const { canvasDocument, relationshipHighlights, relationshipSummary } = graph;
  const {
    defaultGraphFocusNodeId,
    handleGraphNodeJump,
    graphJumpNodes,
    selectedGraphJumpNodeId,
    previousConnectedNodeId,
    nextConnectedNodeId,
  } = navigation;
  const {
    nodeRenderers,
    toolbarActions,
    builtInToolbarActions,
    visibleValidationIssues,
    handleGraphChange,
    handleSelectionChange,
    handleNodeOpen,
    handleEdgeOpen,
    handleNodeRemove,
    handleConnect,
    handleToolbarAction,
  } = editing;
  const { hasRuntimeTimeline, runtimeEventCount, runtimeSummary } = timeline;
  const flow = useFlowTrace(
    canvasDocument,
    preferences.graphSelection.nodeIds[0],
    handleGraphNodeJump,
    props.replay,
    props.runtimeEvents,
    props.simulation
  );

  const getRuntimeEventRunHref = useCallback(
    (event: GraphRuntimeEvent) => {
      const runId = runtimeRunId(event);

      if (!runId) {
        return null;
      }

      if (event.metadata?.recorded) return timelineHref(runId, event.id);
      const params = new URLSearchParams();
      const workflowId = event.graphId ?? workflow.id;

      if (workflowId) {
        params.set('workflowId', workflowId);
      }

      params.set('tab', 'runs');

      return `/runs/${encodeURIComponent(runId)}?${params.toString()}`;
    },
    [workflow.id]
  );
  const edgeLabelCount = canvasDocument.edges.length;
  const renderEdgeLabel = useCallback(
    ({ edge, selected, validationIssues, onOpen }: GraphEdgeLabelRendererProps) => {
      const relationshipHighlighted = relationshipHighlights.edgeIds.has(edge.id);
      const labelPresentation = workflowEdgeLabelPresentation({
        edge,
        edgeCount: edgeLabelCount,
        selected: selected || relationshipHighlighted,
        showAllLabels: showAllEdgeLabels,
        validationIssueCount: validationIssues.length,
      });

      if (labelPresentation.hidden) {
        return null;
      }

      return (
        <button
          type="button"
          title={
            labelPresentation.compact
              ? `Open ${labelPresentation.fullLabel} connection settings`
              : 'Open connection settings'
          }
          aria-label={`Open ${labelPresentation.fullLabel} connection settings`}
          className={cn(
            'rounded-full border font-semibold shadow-sm',
            labelPresentation.compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
            selected || relationshipHighlighted
              ? 'border-neutral-900 bg-white text-neutral-900 ring-2 ring-neutral-200 dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950 dark:ring-white/20'
              : validationIssues.length > 0
                ? 'border-red-300 bg-red-50 text-red-700'
                : workflowEdgeLabelClassName(edge)
          )}
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            event.stopPropagation();
            window.setTimeout(onOpen, 0);
          }}
          onDoubleClick={(event: MouseEvent<HTMLButtonElement>) => {
            event.stopPropagation();
            window.setTimeout(onOpen, 0);
          }}
        >
          {labelPresentation.label}
        </button>
      );
    },
    [relationshipHighlights.edgeIds, edgeLabelCount, showAllEdgeLabels]
  );
  const renderRuntimeEvent = useCallback(
    (props: GraphRuntimeEventRendererProps) => (
      <WorkflowGraphRuntimeEvent {...props} document={canvasDocument} />
    ),
    [canvasDocument]
  );

  const canvasProps = {
    className: cn(
      isGraphExpanded
        ? 'min-h-0 w-full flex-1 overflow-hidden rounded-md border border-neutral-200 bg-white dark:border-white/10 dark:bg-slate-950/90 dark:[&_.react-flow]:bg-slate-950/70 dark:[&_.react-flow__background]:opacity-70'
        : 'h-[34rem] min-h-96 w-full overflow-hidden rounded-md border border-neutral-200 bg-white dark:border-white/10 dark:bg-slate-950/90 dark:[&_.react-flow]:bg-slate-950/70 dark:[&_.react-flow__background]:opacity-70 sm:h-[42rem] lg:h-170 lg:min-h-120',
      className
    ),
    readOnly,
    showControls: false,
    showMiniMap: isMiniMapVisible && canvasDocument.nodes.length > 0,
    focusNodeId: graphFocusNodeId ?? (props.replay ? null : defaultGraphFocusNodeId),
    focusNodeRevision: graphFocusNodeRevision,
    showInspector,
    emptyContent: (
      <div className="max-w-sm text-center">
        <div className="font-medium text-neutral-900">Start with a task or agent</div>
        <div className="mt-1 text-xs leading-5 text-neutral-500">
          Use Add Task or Add Agent in the graph toolbar to define the first unit of work.
        </div>
      </div>
    ),
    nodeRenderers,
    paletteItems: [],
    toolbarActions,
    builtInToolbarActions,
    validationIssues: visibleValidationIssues,
    trace: flow.trace,
    showRuntimePanel: !props.replay || isExecutionTimelineVisible,
    replay: props.replay,
    runtimePanelEvents: props.replay ? timeline.graphRuntimeEvents : undefined,
    runtimeEvents: props.replay ? props.runtimeEvents : timeline.graphRuntimeEvents,
    runtimeEventLimit: 8,
    runtimePanelPosition: 'top-left' as const,
    renderInspector: WorkflowGraphInspector,
    renderEdgeLabel,
    renderToolbar: WorkflowGraphToolbar,
    renderRuntimeEvent,
    getRuntimeEventRunHref,
    fitViewOptions: {
      padding: isGraphExpanded ? 0.12 : 0.18,
      // Large clean workflows should open at a legible zoom and remain pannable instead
      // of compressing every node into an unreadable overview.
      minZoom: graphDensity === 'clean' ? 0.68 : undefined,
      maxZoom: 0.95,
    },
    edgeRouting: 'smooth-step' as const,
    canvasBackdrop: <WorkflowGraphLaneBackdrop document={canvasDocument} density={graphDensity} />,
    toolbarPlacement: 'docked' as const,
    layoutOptions: {
      columns: Math.max(1, Math.ceil(Math.sqrt(canvasDocument.nodes.length || 1))),
      startX: 80,
      startY: 80,
      gapX: 720,
      gapY: 380,
    },
    onGraphChange: handleGraphChange,
    onSelectionChange: handleSelectionChange,
    onNodeOpen: handleNodeOpen,
    onEdgeOpen: handleEdgeOpen,
    onRemoveNode: handleNodeRemove,
    onConnect: handleConnect,
    onToolbarAction: handleToolbarAction,
  };

  return (
    <div
      className={cn(
        'relative',
        isGraphExpanded &&
          'fixed inset-4 z-50 flex flex-col rounded-lg border border-neutral-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-slate-950/96 dark:shadow-[0_24px_80px_rgba(2,8,23,0.78)]'
      )}
    >
      <div className="workflow-surface-graph mb-2 grid shrink-0 gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs shadow-sm dark:text-slate-300 lg:grid-cols-[minmax(170px,230px)_minmax(0,1fr)] lg:items-center">
        {hasRuntimeTimeline ? (
          <div className="min-w-0">
            <div className="truncate font-medium text-neutral-900 dark:text-slate-100">
              {isExecutionTimelineVisible ? 'Execution timeline' : 'Graph view'}
            </div>
            <div className="truncate text-neutral-500 dark:text-slate-400">
              {isExecutionTimelineVisible
                ? `${timeline.visibleRuntimeEvents.length} shown from ${runtimeEventCount} events`
                : `${runtimeEventCount} timeline event${runtimeEventCount === 1 ? '' : 's'} hidden`}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-neutral-400 dark:text-slate-500">
              Tools, agents, execution, and resources
            </div>
          </div>
        ) : (
          <div className="hidden min-w-0 lg:block">
            <div className="font-medium text-neutral-900 dark:text-slate-100">Graph view</div>
            <div className="truncate text-[11px] text-neutral-400 dark:text-slate-500">
              Tools, agents, execution, and resources
            </div>
          </div>
        )}{' '}
        {hasRuntimeTimeline && isExecutionTimelineVisible ? (
          <div className="grid min-w-0 gap-2 xl:grid-cols-[auto_minmax(0,1fr)] xl:items-center">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <label className="flex min-w-0 items-center gap-1.5 text-neutral-600 dark:text-slate-300">
                <span className="shrink-0">Type</span>
                <NativeSelect
                  aria-label="Runtime event type filter"
                  value={timeline.effectiveSelectedRuntimeDirection}
                  className="h-8 max-w-40 rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-800 shadow-sm dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-100 dark:shadow-none"
                  onChange={(event) => setSelectedRuntimeDirection(event.target.value)}
                >
                  <option value={allRuntimeDirectionsValue}>All types</option>
                  {timeline.runtimeDirectionOptions.map((direction) => (
                    <option key={direction} value={direction}>
                      {direction}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2 text-neutral-600 shadow-sm dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-300 dark:shadow-none">
                <Input
                  type="checkbox"
                  aria-label="Hide projected runtime events"
                  checked={hideProjectedRuntimeEvents}
                  className="h-3.5 w-3.5 cursor-pointer rounded border-neutral-300 text-sky-600"
                  onChange={(event) => setHideProjectedRuntimeEvents(event.target.checked)}
                />
                <span>Hide projections</span>
              </label>
              {hideRuntimeRunFilter ? null : (
                <label className="flex min-w-0 items-center gap-1.5 text-neutral-600 dark:text-slate-300">
                  <span className="shrink-0">Run</span>
                  <NativeSelect
                    aria-label="Runtime run filter"
                    value={timeline.effectiveSelectedRuntimeRunId}
                    className="h-8 max-w-65 rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-800 shadow-sm dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-100 dark:shadow-none"
                    onChange={(event) => {
                      setHasUserSelectedRuntimeRun(true);
                      setSelectedRuntimeRunId(event.target.value);
                    }}
                  >
                    <option value={allRuntimeRunsValue}>All runs</option>
                    {timeline.runtimeRunOptions.map((runId) => (
                      <option key={runId} value={runId}>
                        {timeline.runtimeRunOptionLabels.get(runId) ??
                          `Run ${shortRuntimeRunId(runId)}`}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              )}
            </div>
            <div className="min-w-0 space-y-2">
              {runtimeSummary ? <WorkflowGraphRunSummaryStrip summary={runtimeSummary} /> : null}
              {isLegendVisible ? <WorkflowGraphLegend /> : null}
              <WorkflowRelationshipSummaryStrip summary={relationshipSummary} />
            </div>
          </div>
        ) : (
          <div className="min-w-0 space-y-2">
            {isLegendVisible ? <WorkflowGraphLegend /> : null}
            <WorkflowRelationshipSummaryStrip summary={relationshipSummary} />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-start gap-2 lg:col-span-2 lg:justify-end">
          <button
            type="button"
            aria-pressed={isLegendVisible}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2 text-neutral-600 shadow-sm hover:border-sky-300 hover:text-sky-700 dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-300 dark:shadow-none dark:hover:border-sky-300/40 dark:hover:text-sky-200"
            onClick={() => setIsLegendVisible((current) => !current)}
          >
            <GitBranch className="h-4 w-4" />
            <span>{isLegendVisible ? 'Hide legend' : 'Legend'}</span>
          </button>
          <button
            type="button"
            disabled={!defaultGraphFocusNodeId}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2 text-neutral-600 shadow-sm hover:border-sky-300 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-300 dark:shadow-none dark:hover:border-sky-300/40 dark:hover:text-sky-200"
            onClick={() => handleGraphNodeJump(defaultGraphFocusNodeId ?? '')}
          >
            <Route className="h-4 w-4" />
            <span>Entrypoint</span>
          </button>
          <WorkflowGraphJumpControl
            nodes={graphJumpNodes}
            selectedNodeId={selectedGraphJumpNodeId}
            onSelectedNodeChange={setGraphJumpNodeId}
            onJump={handleGraphNodeJump}
          />
          <WorkflowSelectionNavigation
            previousNodeId={previousConnectedNodeId}
            nextNodeId={nextConnectedNodeId}
            onNavigate={handleGraphNodeJump}
          />
          <WorkflowRelationshipControls
            visibility={relationshipVisibility}
            showAllLabels={showAllEdgeLabels}
            onVisibilityChange={handleRelationshipVisibilityChange}
            onShowAllLabelsChange={setShowAllEdgeLabels}
          />
          <WorkflowGraphDensityToggle
            density={graphDensity}
            onDensityChange={handleGraphDensityChange}
          />
          {flow.toggle}
          <WorkflowGraphRuntimeControlsBar controls={runtimeControls} />
          <button
            type="button"
            aria-pressed={isMiniMapVisible}
            aria-label={isMiniMapVisible ? 'Hide workflow minimap' : 'Show workflow minimap'}
            title={isMiniMapVisible ? 'Hide minimap' : 'Show minimap'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-600 shadow-sm hover:border-sky-300 hover:text-sky-700 dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-300 dark:shadow-none dark:hover:border-sky-300/40 dark:hover:text-sky-200"
            onClick={() => setIsMiniMapVisible((current) => !current)}
          >
            <MapIcon className="h-4 w-4" />
          </button>
          {hasRuntimeTimeline ? (
            <button
              type="button"
              aria-label={
                isExecutionTimelineVisible
                  ? 'Hide graph execution timeline'
                  : 'Show graph execution timeline'
              }
              title={
                isExecutionTimelineVisible
                  ? 'Hide graph execution timeline'
                  : 'Show graph execution timeline'
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2 text-neutral-600 shadow-sm hover:border-sky-300 hover:text-sky-700 dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-300 dark:shadow-none dark:hover:border-sky-300/40 dark:hover:text-sky-200"
              onClick={timeline.handleTimelineVisibilityToggle}
            >
              {isExecutionTimelineVisible ? (
                <X className="h-4 w-4" />
              ) : (
                <ListChecks className="h-4 w-4" />
              )}
              <span>{isExecutionTimelineVisible ? 'Hide timeline' : 'Show timeline'}</span>
            </button>
          ) : null}{' '}
          <button
            type="button"
            aria-label={isGraphExpanded ? 'Exit expanded workflow graph' : 'Expand workflow graph'}
            title={isGraphExpanded ? 'Exit expanded graph' : 'Expand graph'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-600 shadow-sm hover:border-sky-300 hover:text-sky-700 dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-300 dark:shadow-none dark:hover:border-sky-300/40 dark:hover:text-sky-200"
            onClick={timeline.toggleGraphExpanded}
          >
            {isGraphExpanded ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
      {flow.panel}
      <GraphCanvas document={canvasDocument} {...canvasProps} />
    </div>
  );
}
