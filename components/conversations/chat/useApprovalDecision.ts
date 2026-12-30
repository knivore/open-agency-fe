import { useRef } from 'react';
import { hasApprovalAfterCursor } from '@/lib/conversationTurnState';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { conversationsApi } from '@/lib/api/backend/conversations';
import type { ConversationState } from './useConversationState';
import type { ConversationActivity } from './useConversationActivity';
import { mergeResponseMessages } from './turns';
import {
  workflowIdsFromApproval,
  agentIdsFromApproval,
  mergeApproval,
} from '../approvals/approvalDetails';
import { attachFinalMessageToLatestTurn } from './activity';

// Voice and the approval card use the same mutation, continuation and cache invalidation.
export function useApprovalDecision(
  sessionState: ConversationState,
  activity: ConversationActivity
) {
  const {
    setError,
    activeConversationIdRef,
    queryClient,
    setMessages,
    approvals,
    voiceOrigin,
    conversation,
    messages,
    setVoiceApprovalRun,
    setTurnActivities,
    setApprovals,
  } = sessionState;
  const { actorUserId } = activity;
  const resolving = useRef(new Set<string>());

  async function handleApprovalDecision(
    approvalRequestId: string,
    action: 'approve' | 'reject'
  ) {
    if (resolving.current.has(approvalRequestId)) return;
    resolving.current.add(approvalRequestId);
    setError(null);
    const approval = approvals[approvalRequestId];
    if (
      action === 'approve' &&
      voiceOrigin &&
      voiceOrigin.conversationId === conversation?.id &&
      approval?.approval_type === 'tool_execute' &&
      hasApprovalAfterCursor(messages, [approval], voiceOrigin.messageId)
    ) {
      setVoiceApprovalRun({
        approvalId: approvalRequestId,
        conversationId: voiceOrigin.conversationId,
        originMessageId: voiceOrigin.messageId,
        startedAt: Date.now(),
      });
    }
    const conversationId = conversation?.id;
    let continuationPending = false;
    try {
      const relatedWorkflowIds = workflowIdsFromApproval(approval);
      const relatedAgentIds = agentIdsFromApproval(approval);
      const actor = { user_id: actorUserId };
      const response = action === 'approve'
        ? await conversationsApi.approveApprovalRequest(approvalRequestId, actor)
        : await conversationsApi.rejectApprovalRequest(approvalRequestId, actor);
      // The decision can return before the model finishes its tool continuation.
      continuationPending = response.continuation_status === 'pending';
      const { assistant_message: assistant, approval_request: updated } = response;

      // Changing conversations during the POST must not move its result into the new chat.
      if (activeConversationIdRef.current === conversationId) {
        setMessages((current) => mergeResponseMessages(current, response));
        if (assistant) {
          setTurnActivities((current) => attachFinalMessageToLatestTurn(current, assistant));
        }
        if (updated) setApprovals((current) => mergeApproval(current, updated));
      }
      if (updated) {
        workflowIdsFromApproval(updated).forEach((id) => relatedWorkflowIds.add(id));
        agentIdsFromApproval(updated).forEach((id) => relatedAgentIds.add(id));
      }
      if (relatedWorkflowIds.size > 0) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: queryKeys.backendWorkflowList(),
          }),
          ...Array.from(relatedWorkflowIds).flatMap((workflowId) => [
            queryClient.invalidateQueries({
              queryKey: queryKeys.backendWorkflow(workflowId),
            }),
            queryClient.invalidateQueries({
              queryKey:
                queryKeys.backendWorkflowMonitoringEvents(workflowId),
            }),
            queryClient.invalidateQueries({
              queryKey:
                queryKeys.backendWorkflowRuntimeGovernance(workflowId),
            }),
            queryClient.invalidateQueries({
              queryKey: queryKeys.backendWorkflowSharedMemory(workflowId),
            }),
          ]),
        ]);
      }
      if (relatedAgentIds.size > 0) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: queryKeys.backendAgents(),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.backendAgentDefinitions(),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.backendAgentCatalog(),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.backendMainAgent(),
          }),
          ...Array.from(relatedAgentIds).map((agentId) =>
            queryClient.invalidateQueries({
              queryKey: queryKeys.backendAgentObservabilityMetrics(agentId),
            })
          ),
        ]);
      }
    } catch (decisionError) {
      console.error(`Failed to ${action} approval`, decisionError);
      if (activeConversationIdRef.current !== conversationId) return;
      setError(
        decisionError instanceof Error
          ? decisionError.message
          : `Failed to ${action} approval.`
      );
    } finally {
      resolving.current.delete(approvalRequestId);
      if (!continuationPending) {
        setVoiceApprovalRun((current) =>
          current?.approvalId === approvalRequestId ? null : current
        );
      }
    }
  }
  return handleApprovalDecision;
}
