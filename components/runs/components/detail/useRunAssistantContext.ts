import { useMemo } from 'react';
import { isPausableRunStatus, isTerminalRunStatus } from '@/lib/runs/runLifecycle';
import { useRegisterAssistantPageContext } from '@/components/assistant/AssistantPageContext';
import type { RunDetailView } from './runView';
import type { EventViewMode } from './RunEvidence';

export function useRunAssistantContext(
  view: RunDetailView,
  eventViewMode: EventViewMode,
  artifactCount: number | undefined
) {
  const {
    workflowIdFromUrl,
    run,
    rerunWorkflowId,
    linkedConversation,
    linkedApprovals,
    linkedMessages,
    workflow,
    executionEvents,
    workflowLabel,
    runHeaderTitle,
    nativeApprovals,
    derivedTasks,
    derivedAgents,
  } = view;
  const assistantPageContext = useMemo(() => {
    const pendingConversationApproval =
      linkedApprovals.find((approval) => approval.status === 'pending') ?? null;
    const pendingNativeApproval =
      nativeApprovals.find((approval) => approval.status === 'pending') ?? null;
    const workflowId = rerunWorkflowId || workflow?.id || run.workflowId || workflowIdFromUrl;
    const entities = [
      {
        type: 'run',
        id: run.id,
        name: runHeaderTitle,
      },
      workflowId
        ? {
            type: 'workflow',
            id: workflowId,
            name: workflowLabel,
          }
        : null,
      linkedConversation
        ? {
            type: 'conversation',
            id: linkedConversation.id,
            name: linkedConversation.title || 'Linked conversation',
          }
        : null,
      ...derivedAgents.slice(0, 6).map((agent) => ({
        type: 'agent',
        id: agent.id,
        name: agent.name,
      })),
      ...derivedTasks.slice(0, 6).map((task) => ({
        type: 'task',
        id: task.id,
        name: task.name,
      })),
    ].filter(Boolean) as Array<{ type: string; id: string; name?: string | null }>;

    return {
      surface: 'runs.detail' as const,
      title: runHeaderTitle,
      description: `Run detail, timeline, approvals, artifacts, and runtime controls for ${workflowLabel}.`,
      entities,
      selection: {
        runId: run.id,
        workflowId,
        conversationId: linkedConversation?.id ?? null,
        approvalRequestId:
          pendingConversationApproval?.id ?? pendingNativeApproval?.approvalRequestId ?? null,
        toolId: pendingNativeApproval?.toolId ?? null,
        mode: eventViewMode,
      },
      summary: {
        status: run.status,
        workflowName: workflowLabel,
        runtimeAdapterId: run.runtimeAdapterId ?? null,
        currentNodeId: run.currentNodeId ?? null,
        startedAt: run.startedAt ?? null,
        completedAt: run.completedAt ?? null,
        canPause: isPausableRunStatus(run.status),
        canResume: run.status === 'paused',
        canCancel: !isTerminalRunStatus(run.status),
        linkedMessageCount: linkedMessages.length,
        linkedApprovalCount: linkedApprovals.length,
        pendingConversationApprovalCount: linkedApprovals.filter(
          (approval) => approval.status === 'pending'
        ).length,
        pendingNativeApprovalCount: nativeApprovals.filter(
          (approval) => approval.status === 'pending'
        ).length,
        pendingToolId: pendingNativeApproval?.toolId ?? null,
        eventCount: executionEvents.length,
        artifactCount: artifactCount ?? 0,
        agentCount: derivedAgents.length,
        taskCount: derivedTasks.length,
      },
      allowedActions: [
        'run.inspect',
        ...(isPausableRunStatus(run.status) ? ['run.pause'] : []),
        ...(run.status === 'paused' ? ['run.resume'] : []),
        ...(!isTerminalRunStatus(run.status) ? ['run.cancel'] : []),
        ...(pendingNativeApproval ? ['run.approve_request', 'run.reject_request'] : []),
        ...(workflowId
          ? ['workflow.inspect', 'workflow.propose_update', 'workflow.apply_update', 'workflow.run']
          : []),
      ],
    };
  }, [
    artifactCount,
    derivedAgents,
    derivedTasks,
    eventViewMode,
    executionEvents.length,
    linkedApprovals,
    linkedConversation,
    linkedMessages.length,
    nativeApprovals,
    rerunWorkflowId,
    run.completedAt,
    run.currentNodeId,
    run.id,
    run.runtimeAdapterId,
    run.startedAt,
    run.status,
    run.workflowId,
    runHeaderTitle,
    workflow?.id,
    workflowIdFromUrl,
    workflowLabel,
  ]);
  useRegisterAssistantPageContext(assistantPageContext);
}
