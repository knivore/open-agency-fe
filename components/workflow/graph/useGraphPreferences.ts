import { useState, useCallback, useMemo, useEffect } from 'react';
import type { GraphPosition, GraphSelection } from '@/modules/react-flow-graph/types';
import type { WorkflowGraphCanvasProps } from './types';
import {
  type WorkflowGraphDensity,
  readStoredWorkflowGraphDensity,
  workflowGraphDensityStorageKey,
} from './graphPreferences';
import type { WorkflowRelationshipKind } from './relationships';
import { allRuntimeRunsValue, allRuntimeDirectionsValue } from './useGraphTimeline';

export function useGraphPreferences({
  workflow,
  document,
  className,
  readOnly = false,
  showInspector = false,
  includeAgents = true,
  includeTools = false,
  includeMemories = false,
  onWorkflowChange,
  onGraphChange,
  replay,
  runtimeEvents,
  hideRuntimeRunFilter = false,
  agentObservabilityMetrics,
  personaVersionNotices = [],
  workflowValidationIssues = [],
  memoryLinkCountsByTarget,
  onValidationIssues,
  onSelectTask,
  onSelectApproval,
  onSelectAgent,
  onSelectTool,
  onSelectMemory,
  onSelectArtifact,
  onSelectEdge,
  onStartEditing,
  onSaveWorkflow,
  onRunWorkflow,
  saveWorkflowDisabled = false,
  runWorkflowDisabled = false,
  toolDefinitions,
  workflowCapabilityTags,
  modelProfiles,
  runtimeControls,
}: WorkflowGraphCanvasProps) {
  const [isGraphExpanded, setIsGraphExpanded] = useState(false);
  const [graphDensityState, setGraphDensityState] = useState<{
    workflowId: string;
    density: WorkflowGraphDensity;
  }>(() => ({
    workflowId: workflow.id,
    density: readStoredWorkflowGraphDensity(workflow.id),
  }));
  const [graphPositionState, setGraphPositionState] = useState<{
    workflowId: string;
    positions: Record<string, GraphPosition>;
  }>(() => ({ workflowId: workflow.id, positions: {} }));
  const [graphJumpNodeId, setGraphJumpNodeId] = useState('');
  const [graphFocusNodeId, setGraphFocusNodeId] = useState<string | null>(null);
  const [graphFocusNodeRevision, setGraphFocusNodeRevision] = useState(0);
  const [isLegendVisible, setIsLegendVisible] = useState(false);
  const [isMiniMapVisible, setIsMiniMapVisible] = useState(false);
  const [showAllEdgeLabels, setShowAllEdgeLabels] = useState(false);
  const [relationshipVisibility, setRelationshipVisibility] = useState<
    Record<WorkflowRelationshipKind, boolean>
  >({
    execution: true,
    agents: true,
    tools: true,
    memory: true,
    approvals: true,
    failureRoutes: true,
  });
  const [isExecutionTimelineVisible, setIsExecutionTimelineVisible] = useState(false);
  const [selectedRuntimeRunId, setSelectedRuntimeRunId] = useState(allRuntimeRunsValue);
  const [hasUserSelectedRuntimeRun, setHasUserSelectedRuntimeRun] = useState(false);
  const [selectedRuntimeDirection, setSelectedRuntimeDirection] =
    useState(allRuntimeDirectionsValue);
  const [hideProjectedRuntimeEvents, setHideProjectedRuntimeEvents] = useState(false);
  const [graphSelection, setGraphSelection] = useState<GraphSelection>({
    nodeIds: [],
    edgeIds: [],
  });
  const [isRelationshipFocusActive, setIsRelationshipFocusActive] = useState(false);
  const handleRelationshipVisibilityChange = useCallback(
    (kind: WorkflowRelationshipKind, visible: boolean) => {
      setRelationshipVisibility((current) => ({ ...current, [kind]: visible }));
    },
    []
  );
  const graphDensityStorageKey = useMemo(
    () => workflowGraphDensityStorageKey(workflow.id),
    [workflow.id]
  );
  const graphDensity =
    graphDensityState.workflowId === workflow.id
      ? graphDensityState.density
      : readStoredWorkflowGraphDensity(workflow.id);
  const handleGraphDensityChange = useCallback(
    (density: WorkflowGraphDensity) => {
      setGraphDensityState({ workflowId: workflow.id, density });
      // Positions arranged for compact cards can collide as soon as their detailed
      // content expands. Reflow on density changes while preserving later manual drags.
      setGraphPositionState({ workflowId: workflow.id, positions: {} });
    },
    [workflow.id]
  );
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    window.localStorage.setItem(graphDensityStorageKey, graphDensity);
  }, [graphDensity, graphDensityStorageKey]);
  return {
    replay,
    workflowCapabilityTags,
    workflow,
    includeAgents,
    includeMemories,
    includeTools,
    modelProfiles,
    toolDefinitions,
    document,
    graphSelection,
    agentObservabilityMetrics,
    personaVersionNotices,
    runtimeEvents,
    isExecutionTimelineVisible,
    memoryLinkCountsByTarget,
    runtimeControls,
    isRelationshipFocusActive,
    graphDensity,
    graphPositionState,
    relationshipVisibility,
    graphJumpNodeId,
    setGraphFocusNodeId,
    setGraphFocusNodeRevision,
    selectedRuntimeRunId,
    selectedRuntimeDirection,
    hideProjectedRuntimeEvents,
    setIsGraphExpanded,
    hideRuntimeRunFilter,
    hasUserSelectedRuntimeRun,
    setSelectedRuntimeRunId,
    setIsExecutionTimelineVisible,
    workflowValidationIssues,
    readOnly,
    onStartEditing,
    onSaveWorkflow,
    saveWorkflowDisabled,
    onRunWorkflow,
    runWorkflowDisabled,
    setGraphPositionState,
    onGraphChange,
    onValidationIssues,
    onWorkflowChange,
    onSelectTask,
    onSelectArtifact,
    onSelectAgent,
    onSelectEdge,
    onSelectTool,
    onSelectMemory,
    onSelectApproval,
    setGraphSelection,
    setIsRelationshipFocusActive,
    graphFocusNodeRevision,
    showAllEdgeLabels,
    isGraphExpanded,
    className,
    isMiniMapVisible,
    graphFocusNodeId,
    showInspector,
    setSelectedRuntimeDirection,
    setHideProjectedRuntimeEvents,
    setHasUserSelectedRuntimeRun,
    isLegendVisible,
    setIsLegendVisible,
    setGraphJumpNodeId,
    handleRelationshipVisibilityChange,
    setShowAllEdgeLabels,
    handleGraphDensityChange,
    setIsMiniMapVisible,
  };
}

export type GraphPreferences = ReturnType<typeof useGraphPreferences>;
