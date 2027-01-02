'use client';

import { useFlowTrace } from './graph/useFlowTrace';
import { timelineHref } from '@/lib/executionLinks';
import styles from './graph/workflowGraph.module.css';
import { workflowRoutes } from './graph/workflowRouting';
import { WorkflowSequence } from './graph/WorkflowSequence';
import { SequenceCanvas } from './graph/SequenceCanvas';
import { Button } from '@/components/library/shadcn/button';
import { useCallback, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  GitBranch,
  ArrowLeftRight,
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
  type GraphToolbarRendererProps,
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
  const [sequence, setSequence] = useState<{
    scope: string;
    id: string;
    peer?: string;
    automatic: boolean;
    zoomTo?: (zoom: number) => void;
  }>();
  const zoomArmed = useRef(true);
  // A missing recording can still show the current cards. Do not substitute
  // their configured relationships for recorded activity.
  const canInspectDesign =
    (!readOnly || props.simulation || props.inspectConnections) &&
    !props.replay &&
    canvasDocument.nodes.length > 0;
  const scope = JSON.stringify([
    workflow.id,
    !!readOnly,
    !!props.simulation,
    props.replay ? props.runtimeEvents?.[0]?.id : undefined,
    !!props.replay,
    !!props.runSequence,
  ]);
  if (sequence && sequence.scope !== scope) setSequence(undefined);
  const showSequence = (canInspectDesign || props.recordedSequence) && sequence?.scope === scope;
  const closeSequence = () => {
    setSequence(undefined);
    if (props.runSequence) props.onCloseRunSequence?.();
  };
  const jumpFromSequence = (id: string) => {
    handleGraphNodeJump(id);
    closeSequence();
  };
  function inspectZoom(
    zoom: number,
    hit?: string,
    startZoom?: number,
    visible: string[] = [],
    zoomTo?: (zoom: number) => void
  ) {
    const id = hit ?? (visible.length <= 2 ? visible[0] : undefined);
    // Fit, Jump and mode changes can reset the camera between wheel gestures.
    if (startZoom !== undefined && startZoom <= 1.15) zoomArmed.current = true;
    // Hysteresis lets people dismiss the diagram and keep working at high zoom.
    if (zoom <= 1.15) {
      zoomArmed.current = true;
      if (sequence?.automatic) closeSequence();
    } else if (zoom >= 1.5 && zoom > (startZoom ?? 0) && id && zoomArmed.current && !showSequence) {
      zoomArmed.current = false;
      const other =
        visible.length === 2 && visible.includes(id)
          ? visible.find((item) => item !== id)
          : undefined;
      const peer =
        other &&
        canvasDocument.edges.some(
          (e) => (e.source === other && e.target === id) || (e.source === id && e.target === other)
        )
          ? other
          : undefined;
      setSequence({ scope, id, peer, automatic: true, zoomTo });
    }
  }
  const edgeRouting = useMemo(
    () => workflowRoutes(canvasDocument, graphDensity, graph.heights),
    [canvasDocument, graphDensity, graph.heights]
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
          title={`Open ${labelPresentation.fullLabel} connection settings`}
          aria-label={`Open ${labelPresentation.fullLabel} connection settings`}
          className={cn(
            'max-w-28 truncate rounded-lg border font-semibold shadow-sm',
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
      styles.canvas,
      isGraphExpanded
        ? 'min-h-0 w-full flex-1 overflow-hidden rounded-md border border-neutral-200 bg-white dark:border-white/10 dark:bg-slate-950/90 dark:[&_.react-flow]:bg-slate-950/70 dark:[&_.react-flow__background]:opacity-70'
        : 'h-[34rem] min-h-96 w-full overflow-hidden rounded-md border border-neutral-200 bg-white dark:border-white/10 dark:bg-slate-950/90 dark:[&_.react-flow]:bg-slate-950/70 dark:[&_.react-flow__background]:opacity-70 sm:h-[42rem] lg:h-170 lg:min-h-120',
      !isGraphExpanded && className
    ),
    readOnly,
    showControls: false,
    onZoomEnd: canInspectDesign || props.recordedSequence ? inspectZoom : undefined,
    showMiniMap: isMiniMapVisible && canvasDocument.nodes.length > 0,
    miniMapSize: { width: 188, height: 94 },
    canvasView:
      props.runSequence || (showSequence && sequence) ? (
        <SequenceCanvas
          key={scope + (props.runSequence ? 'run' : 'step')}
          recorded={!!props.runSequence || !!props.recordedSequence}
          revealOnOpen={!!props.runSequence}
          onBack={closeSequence}
          onZoomOut={
            sequence?.automatic && !props.runSequence
              ? () => {
                  zoomArmed.current = true;
                  sequence.zoomTo?.(1);
                  closeSequence();
                }
              : undefined
          }
        >
          {props.runSequence ??
            (sequence &&
              (props.recordedSequence ? (
                props.recordedSequence(sequence.id, jumpFromSequence, sequence.peer)
              ) : (
                <WorkflowSequence
                  document={canvasDocument}
                  initial={sequence.id}
                  peer={sequence.peer}
                  zoomed={sequence.automatic}
                  onJump={jumpFromSequence}
                />
              )))}
        </SequenceCanvas>
      ) : null,
    canvasOverlay: (
      <>
        {relationshipSummary && !isExecutionTimelineVisible && !showSequence && (
          <div className={styles.selection}>
            <WorkflowRelationshipSummaryStrip summary={relationshipSummary} />
          </div>
        )}
        <div className={styles.legend}>
          {isLegendVisible && <WorkflowGraphLegend />}
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={isLegendVisible}
            onClick={() => setIsLegendVisible((current) => !current)}
          >
            <GitBranch size={14} />
            {isLegendVisible ? 'Hide legend' : 'Legend'}
            {!isLegendVisible && (
              <span className="flex gap-1" aria-hidden="true">
                <span className="size-2 rounded-sm bg-violet-500" />
                <span className="size-2 rounded-sm bg-sky-500" />
                <span className="size-2 rounded-sm bg-amber-500" />
              </span>
            )}
          </Button>
        </div>
      </>
    ),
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
    renderToolbar: (actions: GraphToolbarRendererProps) => (
      <div className={styles.toolbar}>
        <WorkflowGraphToolbar {...actions} />
        <div className={styles.navigation}>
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
          {canInspectDesign && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={showSequence}
              onClick={() =>
                setSequence(
                  showSequence
                    ? undefined
                    : {
                        scope,
                        automatic: false,
                        id:
                          preferences.graphSelection.nodeIds[0] ??
                          defaultGraphFocusNodeId ??
                          canvasDocument.nodes[0].id,
                      }
                )
              }
            >
              <ArrowLeftRight size={15} /> {showSequence ? 'Close sequence' : 'Sequence'}
            </Button>
          )}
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
    ),
    renderRuntimeEvent,
    getRuntimeEventRunHref,
    fitViewOptions: {
      padding: isGraphExpanded ? 0.12 : 0.18,
      // Opening a workflow focuses its entry. An explicit Fit or Arrange
      // should still reveal both ends of long branches.
      minZoom: 0.14,
      maxZoom: 0.88,
    },
    edgeRouting,
    directedEdges: true,
    canvasBackdrop: (
      <WorkflowGraphLaneBackdrop
        document={canvasDocument}
        density={graphDensity}
        onMeasure={graph.onMeasure}
      />
    ),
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
      role="group"
      aria-label="Workflow navigation"
      className={cn(
        'relative',
        isGraphExpanded &&
          'fixed inset-4 z-50 flex flex-col rounded-lg border border-neutral-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-slate-950/96 dark:shadow-[0_24px_80px_rgba(2,8,23,0.78)]'
      )}
    >
      {hasRuntimeTimeline && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {isExecutionTimelineVisible && <strong>Execution timeline</strong>}
          {isExecutionTimelineVisible
            ? `${timeline.visibleRuntimeEvents.length} shown from ${runtimeEventCount} events`
            : props.runSequence || (showSequence && props.recordedSequence)
              ? `${runtimeEventCount} event${runtimeEventCount === 1 ? '' : 's'} in this recording`
              : `${runtimeEventCount} timeline event${runtimeEventCount === 1 ? '' : 's'} hidden`}
        </div>
      )}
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
            <WorkflowRelationshipSummaryStrip summary={relationshipSummary} />
          </div>
        </div>
      ) : null}
      {flow.panel}
      <GraphCanvas document={canvasDocument} {...canvasProps} />
    </div>
  );
}
