import type { GraphRuntimeEvent, GraphNode } from '@/modules/react-flow-graph/types';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import { readDataString, readDataStringArray } from './graphData';
import { graphRuntimeEventString, runtimeRunId, runtimeEventIsProjection } from './runtimeValues';
import type { WorkflowGraphRuntimeControls, WorkflowGraphNodeRuntimeControl } from './types';
import {
  runtimeEventPausePointLabel,
  runtimeEventMatchesNode,
  runtimeEventTaskId,
  runtimeEventIsFailure,
  runtimeEventToolId,
} from './runtimeEvents';

function runtimeEventIsPendingApproval(event: GraphRuntimeEvent) {
  const normalizedStatus = event.status?.toLowerCase() ?? '';
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();

  return (
    (normalizedStatus === 'waiting' ||
      normalizedStatus === 'blocked' ||
      normalizedType.includes('approval')) &&
    normalizedType.includes('approval') &&
    !normalizedType.endsWith('.granted') &&
    !normalizedType.endsWith('.approved') &&
    !normalizedType.endsWith('.rejected') &&
    !normalizedType.endsWith('.resolved')
  );
}

function runtimeEventIsPaused(event: GraphRuntimeEvent) {
  const normalizedStatus = event.status?.toLowerCase() ?? '';
  const normalizedType = event.type.replace(/_/g, '.').toLowerCase();

  return normalizedStatus === 'paused' || normalizedType.endsWith('.paused');
}

function runtimeEventDirectlyMatchesNode(node: GraphNode, event: GraphRuntimeEvent) {
  if (event.nodeId === node.id) {
    return true;
  }

  const taskId = readDataString(node, 'taskId');
  return !!(
    taskId &&
    (graphRuntimeEventString(event, 'taskId') === taskId ||
      graphRuntimeEventString(event, 'task_id') === taskId)
  );
}

export function workflowGraphRuntimeControlForNode(
  node: GraphNode,
  controls: WorkflowGraphRuntimeControls | undefined,
  runtimeEvents: GraphRuntimeEvent[]
): WorkflowGraphNodeRuntimeControl | null {
  const runId = controls?.runId ?? null;
  const status = controls?.status ?? null;
  if (!runId) {
    return null;
  }

  const runEvents = runtimeEvents.filter((event) => runtimeRunId(event) === runId);
  if (status === 'paused' && controls?.onResumeRun) {
    const pausedEvent = runEvents.find(
      (event) => runtimeEventIsPaused(event) && runtimeEventDirectlyMatchesNode(node, event)
    );

    if (pausedEvent) {
      return {
        kind: 'resume',
        runId,
        status,
        label: 'Resume paused run',
      };
    }
  }

  if (controls?.onRetryTask) {
    const pausePointEvent = runEvents.find(
      (event) =>
        !runtimeEventIsProjection(event) &&
        Boolean(runtimeEventPausePointLabel(event)) &&
        runtimeEventMatchesNode(node, event) &&
        Boolean(runtimeEventTaskId(event) ?? readDataString(node, 'taskId'))
    );
    const taskId = pausePointEvent
      ? (runtimeEventTaskId(pausePointEvent) ?? readDataString(node, 'taskId'))
      : null;
    const pausePointLabel = pausePointEvent ? runtimeEventPausePointLabel(pausePointEvent) : null;

    if (taskId && pausePointLabel) {
      return {
        kind: 'retryTask',
        runId,
        status,
        label: pausePointLabel,
        taskId,
      };
    }
  }

  if (status === 'failed' && controls?.onRetryTask && node.type === workflowGraphNodeTypes.task) {
    const taskId = readDataString(node, 'taskId');
    const failedEvent = runEvents.find(
      (event) => runtimeEventIsFailure(event) && runtimeEventDirectlyMatchesNode(node, event)
    );

    if (taskId && failedEvent) {
      return {
        kind: 'retryTask',
        runId,
        status,
        label: 'Retry failed task',
        taskId,
      };
    }
  }

  const checkpointResumeTaskId = controls?.checkpointResumeTaskId ?? null;
  if (
    checkpointResumeTaskId &&
    controls?.onResumeFromCheckpoint &&
    node.type === workflowGraphNodeTypes.task &&
    readDataString(node, 'taskId') === checkpointResumeTaskId
  ) {
    return {
      kind: 'checkpointResume',
      runId,
      status,
      label: 'Resume from checkpoint',
      taskId: checkpointResumeTaskId,
    };
  }

  const approvalToolId = controls?.approvalToolId ?? null;
  if (
    status === 'waiting_for_approval' &&
    approvalToolId &&
    (controls?.onApproveTool || controls?.onRejectTool)
  ) {
    const pendingApprovalEvents = runEvents.filter(runtimeEventIsPendingApproval);
    const nodeToolIds = readDataStringArray(node, 'toolIds');
    const matchesPendingApproval = pendingApprovalEvents.some((event) => {
      if (runtimeEventDirectlyMatchesNode(node, event)) {
        return true;
      }

      return (
        node.type === workflowGraphNodeTypes.tool &&
        (nodeToolIds.includes(approvalToolId) || runtimeEventToolId(event) === approvalToolId)
      );
    });

    if (matchesPendingApproval) {
      return {
        kind: 'nativeApproval',
        runId,
        status,
        label: `Approve or reject ${controls.approvalLabel ?? approvalToolId}`,
        toolId: approvalToolId,
        toolLabel: controls.approvalLabel ?? approvalToolId,
      };
    }
  }

  return null;
}
