import { useMemo } from 'react';
import type { WorkflowGraphDocument } from './useWorkflowGraphDocument';
import type { GraphPreferences } from './useGraphPreferences';
import {
  runtimeRunId,
  runtimeEventSortTime,
  runtimeRunDateTime,
  shortRuntimeRunId,
  runtimeEventIsProjection,
} from './runtimeValues';
import { runtimePayloadDirection } from './runtimePayload';
import { workflowGraphRunSummary } from './runtimeEvidence';

export const allRuntimeRunsValue = '__all-runtime-runs__';

export const allRuntimeDirectionsValue = '__all-runtime-directions__';

const runtimeDirectionOrder = ['Input', 'Output', 'Error', 'Artifact', 'Flow', 'Status'];

export function useGraphTimeline(graph: WorkflowGraphDocument, preferences: GraphPreferences) {
  const { stableRuntimeEvents } = graph;
  const {
    selectedRuntimeRunId,
    selectedRuntimeDirection,
    hideProjectedRuntimeEvents,
    setIsGraphExpanded,
    isExecutionTimelineVisible,
    hideRuntimeRunFilter,
    hasUserSelectedRuntimeRun,
    setSelectedRuntimeRunId,
    setIsExecutionTimelineVisible,
  } = preferences;

  const runtimeRunOptions = useMemo(() => {
    const latestEventTimeByRunId = new Map<string, number>();
    stableRuntimeEvents.forEach((event) => {
      const runId = runtimeRunId(event);
      if (!runId) {
        return;
      }

      latestEventTimeByRunId.set(
        runId,
        Math.max(latestEventTimeByRunId.get(runId) ?? 0, runtimeEventSortTime(event))
      );
    });

    return Array.from(latestEventTimeByRunId.entries())
      .sort((left, right) => right[1] - left[1])
      .map(([runId]) => runId);
  }, [stableRuntimeEvents]);
  const latestRuntimeRunId = runtimeRunOptions[0] ?? null;
  const runtimeRunOptionLabels = useMemo(() => {
    const labels = new Map<string, string>();
    stableRuntimeEvents.forEach((event) => {
      const runId = runtimeRunId(event);
      if (!runId || labels.has(runId)) {
        return;
      }

      labels.set(runId, runtimeRunDateTime(event) ?? `Run ${shortRuntimeRunId(runId)}`);
    });
    return labels;
  }, [stableRuntimeEvents]);
  const runtimeDirectionOptions = useMemo(() => {
    const directionSet = new Set(
      stableRuntimeEvents.map((event) => runtimePayloadDirection(event).label)
    );
    const orderedDirections = runtimeDirectionOrder.filter((direction) =>
      directionSet.has(direction)
    );
    const customDirections = Array.from(directionSet).filter(
      (direction) => !runtimeDirectionOrder.includes(direction)
    );

    return [...orderedDirections, ...customDirections];
  }, [stableRuntimeEvents]);
  const selectedRuntimeRunStillExists =
    selectedRuntimeRunId === allRuntimeRunsValue ||
    runtimeRunOptions.includes(selectedRuntimeRunId);
  const selectedRuntimeDirectionStillExists =
    selectedRuntimeDirection === allRuntimeDirectionsValue ||
    runtimeDirectionOptions.includes(selectedRuntimeDirection);
  const effectiveSelectedRuntimeRunId = selectedRuntimeRunStillExists
    ? selectedRuntimeRunId
    : (latestRuntimeRunId ?? allRuntimeRunsValue);
  const effectiveSelectedRuntimeDirection = selectedRuntimeDirectionStillExists
    ? selectedRuntimeDirection
    : allRuntimeDirectionsValue;
  const runtimeSummaryRunId =
    effectiveSelectedRuntimeRunId !== allRuntimeRunsValue
      ? effectiveSelectedRuntimeRunId
      : latestRuntimeRunId;
  const runtimeSummaryEvents = useMemo(() => {
    if (!runtimeSummaryRunId) {
      return stableRuntimeEvents;
    }

    const events = stableRuntimeEvents.filter(
      (event) => runtimeRunId(event) === runtimeSummaryRunId
    );
    return events.length > 0 ? events : stableRuntimeEvents;
  }, [runtimeSummaryRunId, stableRuntimeEvents]);
  const position = preferences.replay?.position;
  const runtimeSummary = useMemo(
    () =>
      workflowGraphRunSummary(
        position === undefined ? runtimeSummaryEvents : runtimeSummaryEvents.slice(0, position)
      ),
    [position, runtimeSummaryEvents]
  );
  const visibleRuntimeEvents = useMemo(() => {
    let events = stableRuntimeEvents;

    if (effectiveSelectedRuntimeRunId !== allRuntimeRunsValue) {
      events = events.filter((event) => runtimeRunId(event) === effectiveSelectedRuntimeRunId);
    }

    if (effectiveSelectedRuntimeDirection !== allRuntimeDirectionsValue) {
      events = events.filter(
        (event) => runtimePayloadDirection(event).label === effectiveSelectedRuntimeDirection
      );
    }

    if (hideProjectedRuntimeEvents) {
      events = events.filter((event) => !runtimeEventIsProjection(event));
    }

    return events;
  }, [
    hideProjectedRuntimeEvents,
    effectiveSelectedRuntimeDirection,
    effectiveSelectedRuntimeRunId,
    stableRuntimeEvents,
  ]);
  const toggleGraphExpanded = () => setIsGraphExpanded((current) => !current);
  const runtimeEventCount = stableRuntimeEvents.length;
  const hasRuntimeTimeline = runtimeEventCount > 0;
  const graphRuntimeEvents = isExecutionTimelineVisible ? visibleRuntimeEvents : undefined;
  const handleTimelineVisibilityToggle = () => {
    if (
      !isExecutionTimelineVisible &&
      effectiveSelectedRuntimeRunId === allRuntimeRunsValue &&
      latestRuntimeRunId &&
      !hideRuntimeRunFilter &&
      !hasUserSelectedRuntimeRun
    ) {
      setSelectedRuntimeRunId(latestRuntimeRunId);
    }
    setIsExecutionTimelineVisible((current) => !current);
  };
  return {
    graphRuntimeEvents,
    hasRuntimeTimeline,
    visibleRuntimeEvents,
    runtimeEventCount,
    effectiveSelectedRuntimeDirection,
    runtimeDirectionOptions,
    effectiveSelectedRuntimeRunId,
    runtimeRunOptions,
    runtimeRunOptionLabels,
    runtimeSummary,
    handleTimelineVisibilityToggle,
    toggleGraphExpanded,
  };
}
