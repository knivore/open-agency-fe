import { useMemo, useState, useCallback } from 'react';
import { readWorkflowCapabilityTags } from '@/lib/workflows/capabilities';
import {
  workflowDefinitionToGraphDocument,
  workflowGraphNodeTypes,
  workflowGraphEdgeTypes,
} from '@/lib/workflows/workflowGraphAdapter';
import { cn } from '@/lib/utils';
import type { GraphPreferences } from './useGraphPreferences';
import {
  workflowRelationshipHighlights,
  workflowSelectedRelationshipSummary,
  workflowRelationshipKind,
} from './relationships';
import {
  readDataString,
  workflowMemoryLinkTargetKey,
  readEdgeDataString,
  nodeMonitoringPolicy,
} from './graphData';
import {
  pendingSupervisorRequestCountForNode,
  appliedSupervisorSteeringCountForNode,
  nodeGovernanceFromEvents,
  latestAgentContextStatus,
  compactTokenCount,
} from './governance';
import { nodeRuntimeEvidenceFromEvents } from './runtimeEvidence';
import { workflowGraphRuntimeControlForNode } from './runtimeControls';
import { layoutWorkflowExecutionPath } from './graphLayout';

export function useWorkflowGraphDocument(preferences: GraphPreferences) {
  const {
    workflowCapabilityTags,
    workflow,
    includeAgents,
    includeMemories,
    includeTools,
    modelProfiles,
    toolDefinitions,
    graphSelection,
    agentObservabilityMetrics,
    personaVersionNotices,
    runtimeEvents,
    memoryLinkCountsByTarget,
    runtimeControls,
    isRelationshipFocusActive,
    graphDensity,
    graphPositionState,
    relationshipVisibility,
  } = preferences;

  const effectiveWorkflowCapabilityTags = useMemo(
    () => workflowCapabilityTags ?? readWorkflowCapabilityTags(workflow.metadata),
    [workflow.metadata, workflowCapabilityTags]
  );
  const generatedDocumentSignature = JSON.stringify({
    effectiveWorkflowCapabilityTags,
    includeAgents,
    includeMemories,
    includeTools,
    modelProfiles,
    toolDefinitions,
    workflow,
  });
  const generatedDocument = useMemo(
    () =>
      workflowDefinitionToGraphDocument(workflow, {
        includeAgents,
        includeTools,
        includeMemories,
        toolDefinitions,
        modelProfiles,
      }),
    // The workflow graph inputs are JSON-like; use a content signature so parent re-renders
    // with equivalent arrays do not force React Flow to rebuild its node store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [generatedDocumentSignature]
  );
  const activeDocument = preferences.document ?? generatedDocument;
  const relationshipHighlights = useMemo(
    () => workflowRelationshipHighlights(activeDocument, graphSelection),
    [activeDocument, graphSelection]
  );
  const relationshipSummary = useMemo(
    () => workflowSelectedRelationshipSummary(activeDocument, graphSelection),
    [activeDocument, graphSelection]
  );
  const observabilityMetricsByAgentId = useMemo(
    () => new Map((agentObservabilityMetrics ?? []).map((metrics) => [metrics.agent_id, metrics])),
    [agentObservabilityMetrics]
  );
  const personaNoticeByAgentId = useMemo(
    () => new Map(personaVersionNotices.map((notice) => [notice.agentId, notice])),
    [personaVersionNotices]
  );
  const runtimeEventsSignature = JSON.stringify(runtimeEvents ?? []);
  const stableRuntimeEvents = useMemo(
    () => runtimeEvents ?? [],
    // Runtime events are JSON-like. Preserve the previous array identity when callers
    // rebuild equivalent event objects during query refreshes or parent re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runtimeEventsSignature]
  );
  const position = preferences.replay?.position;
  const displayRuntimeEvents = useMemo(
    () =>
      position !== undefined
        ? stableRuntimeEvents.slice(0, position)
        : preferences.isExecutionTimelineVisible
          ? stableRuntimeEvents
          : undefined,
    [position, preferences.isExecutionTimelineVisible, stableRuntimeEvents]
  );
  const displayDocument = useMemo(() => {
    const endpointUseCount = new Map<string, number>();
    activeDocument.edges.forEach((edge) => {
      const sourceKey = `${edge.source}:out`;
      const targetKey = `${edge.target}:in`;
      endpointUseCount.set(sourceKey, (endpointUseCount.get(sourceKey) ?? 0) + 1);
      endpointUseCount.set(targetKey, (endpointUseCount.get(targetKey) ?? 0) + 1);
    });

    return {
      ...activeDocument,
      nodes: activeDocument.nodes.map((node) => {
        const nextData = { ...(node.data ?? {}) };

        if (memoryLinkCountsByTarget && node.type === workflowGraphNodeTypes.memory) {
          const memoryId = readDataString(node, 'memoryId');
          const linkedTargetKeys = new Set<string>([workflowMemoryLinkTargetKey('workflow')]);
          activeDocument.edges.forEach((edge) => {
            if (
              edge.type !== workflowGraphEdgeTypes.memory ||
              readEdgeDataString(edge, 'memoryId') !== memoryId
            ) {
              return;
            }
            const agentId = readEdgeDataString(edge, 'agentId');
            const taskId = readEdgeDataString(edge, 'taskId');
            if (agentId) {
              linkedTargetKeys.add(workflowMemoryLinkTargetKey('agent', agentId));
            }
            if (taskId) {
              linkedTargetKeys.add(workflowMemoryLinkTargetKey('task', taskId));
            }
          });
          nextData.backendMemoryLinkCount = Array.from(linkedTargetKeys).reduce(
            (total, key) => total + (memoryLinkCountsByTarget[key] ?? 0),
            0
          );
        }

        const monitoringPolicy = nodeMonitoringPolicy(node, workflow);
        if (monitoringPolicy) {
          nextData.monitoringPolicyLabel = monitoringPolicy.label;
          nextData.monitoringPolicyState = monitoringPolicy.state;
        }

        if (node.type === workflowGraphNodeTypes.artifact) {
          const producerTaskId = readDataString(node, 'producerTaskId');
          const producerTask = producerTaskId
            ? workflow.task_definitions?.find((task) => task.id === producerTaskId)
            : null;
          if (producerTask) {
            nextData.producerTaskName = producerTask.name || producerTask.id;
          }
        }

        const pendingSupervisorRequestCount = pendingSupervisorRequestCountForNode(
          node,
          displayRuntimeEvents ?? []
        );
        if (pendingSupervisorRequestCount > 0) {
          nextData.pendingSupervisorRequestCount = pendingSupervisorRequestCount;
        }
        const appliedSupervisorSteeringCount = appliedSupervisorSteeringCountForNode(
          node,
          displayRuntimeEvents ?? []
        );
        if (appliedSupervisorSteeringCount > 0) {
          nextData.appliedSupervisorSteeringCount = appliedSupervisorSteeringCount;
        }

        const agentId = readDataString(node, 'agentId');
        const agentMetrics = agentId ? observabilityMetricsByAgentId.get(agentId) : undefined;
        const personaNotice = agentId ? personaNoticeByAgentId.get(agentId) : undefined;
        if (personaNotice) {
          nextData.personaSlug = personaNotice.personaSlug;
          nextData.personaVersionStatus = personaNotice.status;
          nextData.personaVersionId = personaNotice.workflowPersonaVersionId;
          nextData.currentPersonaVersionId = personaNotice.currentPersonaVersionId;
        }
        const eventGovernance = nodeGovernanceFromEvents(node, displayRuntimeEvents ?? []);
        const governanceTokens =
          eventGovernance.tokens ??
          (node.type === workflowGraphNodeTypes.agent ? agentMetrics?.total_tokens : null);
        const governanceContextStatus =
          eventGovernance.contextStatus ??
          (node.type === workflowGraphNodeTypes.agent
            ? latestAgentContextStatus(agentMetrics)
            : null);
        const governanceTokenLabel = compactTokenCount(governanceTokens);

        if (governanceTokenLabel) {
          nextData.governanceTokenLabel = governanceTokenLabel;
        }
        if (governanceContextStatus) {
          nextData.governanceContextStatus = governanceContextStatus;
        }

        const runtimeEvidence = nodeRuntimeEvidenceFromEvents(node, displayRuntimeEvents ?? []);
        if (runtimeEvidence.failureCount > 0) {
          nextData.runtimeFailureCount = runtimeEvidence.failureCount;
        }
        if (runtimeEvidence.failureClusterCount > 1) {
          nextData.runtimeFailureClusterCount = runtimeEvidence.failureClusterCount;
        }
        if (runtimeEvidence.repeatedFailureLabel) {
          nextData.runtimeRepeatedFailureLabel = runtimeEvidence.repeatedFailureLabel;
        }
        if (runtimeEvidence.stepCount > 0) {
          nextData.runtimeStepCount = runtimeEvidence.stepCount;
        }
        if (runtimeEvidence.toolCallCount > 0) {
          nextData.runtimeToolCallCount = runtimeEvidence.toolCallCount;
        }
        if (runtimeEvidence.blockedToolCount > 0) {
          nextData.runtimeBlockedToolCount = runtimeEvidence.blockedToolCount;
        }
        if (runtimeEvidence.missingCredentialCount > 0) {
          nextData.runtimeMissingCredentialCount = runtimeEvidence.missingCredentialCount;
        }
        if (runtimeEvidence.memoryContextCount > 0) {
          nextData.runtimeMemoryContextCount = runtimeEvidence.memoryContextCount;
        }
        if (runtimeEvidence.staleMemoryCount > 0) {
          nextData.runtimeStaleMemoryCount = runtimeEvidence.staleMemoryCount;
        }
        if (runtimeEvidence.missingMemoryCount > 0) {
          nextData.runtimeMissingMemoryCount = runtimeEvidence.missingMemoryCount;
        }
        if (runtimeEvidence.memoryAuthCount > 0) {
          nextData.runtimeMemoryAuthCount = runtimeEvidence.memoryAuthCount;
        }
        if (runtimeEvidence.memoryPermissionCount > 0) {
          nextData.runtimeMemoryPermissionCount = runtimeEvidence.memoryPermissionCount;
        }
        if (runtimeEvidence.averageDurationLabel) {
          nextData.runtimeAverageDurationLabel = runtimeEvidence.averageDurationLabel;
        }
        if (runtimeEvidence.latestFailureSummary) {
          nextData.runtimeLatestFailureSummary = runtimeEvidence.latestFailureSummary;
        }
        if (runtimeEvidence.latestStepSummary) {
          nextData.runtimeLatestStepSummary = runtimeEvidence.latestStepSummary;
        }
        if (runtimeEvidence.latestBlockedToolSummary) {
          nextData.runtimeLatestBlockedToolSummary = runtimeEvidence.latestBlockedToolSummary;
        }
        if (runtimeEvidence.latestMissingCredentialSummary) {
          nextData.runtimeLatestMissingCredentialSummary =
            runtimeEvidence.latestMissingCredentialSummary;
        }
        if (runtimeEvidence.latestMemoryContextSummary) {
          nextData.runtimeLatestMemoryContextSummary = runtimeEvidence.latestMemoryContextSummary;
        }
        if (runtimeEvidence.latestStaleMemorySummary) {
          nextData.runtimeLatestStaleMemorySummary = runtimeEvidence.latestStaleMemorySummary;
        }
        if (runtimeEvidence.latestMissingMemorySummary) {
          nextData.runtimeLatestMissingMemorySummary = runtimeEvidence.latestMissingMemorySummary;
        }
        if (runtimeEvidence.latestMemoryAuthSummary) {
          nextData.runtimeLatestMemoryAuthSummary = runtimeEvidence.latestMemoryAuthSummary;
        }
        if (runtimeEvidence.latestMemoryPermissionSummary) {
          nextData.runtimeLatestMemoryPermissionSummary =
            runtimeEvidence.latestMemoryPermissionSummary;
        }

        const runtimeControl = workflowGraphRuntimeControlForNode(
          node,
          runtimeControls,
          stableRuntimeEvents
        );
        const nodeCanRequestSteering =
          runtimeControls?.canRequestSteering &&
          ((node.type === workflowGraphNodeTypes.task && readDataString(node, 'taskId')) ||
            (node.type === workflowGraphNodeTypes.agent && readDataString(node, 'agentId')));
        if (nodeCanRequestSteering) {
          nextData.supervisorSteeringActionLabel = 'Steer';
        }
        if (runtimeControl) {
          nextData.runtimeNodeControlKind = runtimeControl.kind;
          nextData.runtimeNodeControlRunId = runtimeControl.runId;
          nextData.runtimeNodeControlLabel = runtimeControl.label;
          if (runtimeControl.taskId) {
            nextData.runtimeNodeControlTaskId = runtimeControl.taskId;
          }
          if (runtimeControl.toolId) {
            nextData.runtimeNodeControlToolId = runtimeControl.toolId;
          }
          if (runtimeControl.toolLabel) {
            nextData.runtimeNodeControlToolLabel = runtimeControl.toolLabel;
          }
        }

        const selectionIsActive = isRelationshipFocusActive;
        const nodeIsRelated = relationshipHighlights.nodeIds.has(node.id);

        return {
          ...node,
          data: nextData,
          style: {
            ...(node.style ?? {}),
            className: cn(
              node.style?.className,
              selectionIsActive && !nodeIsRelated ? 'graph-workflow-node-muted' : undefined
            ),
          },
        };
      }),
      edges: activeDocument.edges.map((edge) => {
        const selectionIsActive = isRelationshipFocusActive;
        const edgeIsRelated = relationshipHighlights.edgeIds.has(edge.id);
        const sharesRoutingChannel =
          (endpointUseCount.get(`${edge.source}:out`) ?? 0) > 1 ||
          (endpointUseCount.get(`${edge.target}:in`) ?? 0) > 1;

        return {
          ...edge,
          style: {
            ...(edge.style ?? {}),
            className: cn(
              edge.style?.className,
              edge.type === workflowGraphEdgeTypes.assignment
                ? 'graph-workflow-assignment'
                : undefined,
              edgeIsRelated ? 'graph-workflow-edge-related' : undefined,
              sharesRoutingChannel ? 'graph-workflow-edge-bundled' : undefined,
              selectionIsActive && !edgeIsRelated ? 'graph-workflow-edge-muted' : undefined
            ),
          },
        };
      }),
    };
  }, [
    activeDocument,
    isRelationshipFocusActive,
    relationshipHighlights.edgeIds,
    relationshipHighlights.nodeIds,
    displayRuntimeEvents,
    memoryLinkCountsByTarget,
    observabilityMetricsByAgentId,
    personaNoticeByAgentId,
    runtimeControls,
    stableRuntimeEvents,
    workflow,
  ]);
  // Measurements are local to this view. Keep the high-water mark while
  // inspecting a branch so other rows don't jump back when a card collapses.
  const scope = JSON.stringify([workflow.id, graphDensity]);
  const [bounds, setBounds] = useState(() => ({ scope, heights: new Map<string, number>() }));
  const heights = useMemo(
    () => (bounds.scope === scope ? bounds.heights : new Map<string, number>()),
    [bounds, scope]
  );
  const onMeasure = useCallback(
    (values: Map<string, number>) => {
      setBounds((previous) => {
        const next = new Map(previous.scope === scope ? previous.heights : []);
        let changed = false;
        for (const [id, height] of values) {
          if (height > (next.get(id) ?? 0)) {
            next.set(id, height);
            changed = true;
          }
        }
        return changed ? { scope, heights: next } : previous;
      });
    },
    [scope]
  );
  const canvasDocument = useMemo(() => {
    const arrangedDocument = layoutWorkflowExecutionPath(displayDocument, graphDensity, heights);
    const positionedDocument =
      graphPositionState.workflowId !== workflow.id
        ? arrangedDocument
        : {
            ...arrangedDocument,
            nodes: arrangedDocument.nodes.map((node) => ({
              ...node,
              position: graphPositionState.positions[node.id] ?? node.position,
            })),
          };

    // Manual edits remain stable until Arrange is requested again, while newly introduced
    // nodes still receive a sensible semantic-lane position from the default layout.
    return {
      ...positionedDocument,
      edges: positionedDocument.edges.filter(
        (edge) => relationshipVisibility[workflowRelationshipKind(edge)]
      ),
    };
  }, [
    displayDocument,
    graphDensity,
    heights,
    graphPositionState,
    relationshipVisibility,
    workflow.id,
  ]);
  return {
    canvasDocument,
    heights,
    onMeasure,
    stableRuntimeEvents,
    displayDocument,
    effectiveWorkflowCapabilityTags,
    relationshipHighlights,
    activeDocument,
    relationshipSummary,
  };
}

export type WorkflowGraphDocument = ReturnType<typeof useWorkflowGraphDocument>;
