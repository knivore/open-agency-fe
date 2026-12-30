import { useMemo } from 'react';
import type { Conversation, ConversationMessage, ApprovalRequest } from '@/types/conversations';
import { useRegisterAssistantPageContext } from '@/components/assistant/AssistantPageContext';
import { workflowIdsFromApproval, agentIdsFromApproval } from '../approvals/approvalDetails';

export function ConversationPageContextRegistrar({
  conversation,
  messages,
  approvals,
  mainAgentId,
  mainAgentName,
  mainAgentLookupError,
}: {
  conversation: Conversation | null;
  messages: ConversationMessage[];
  approvals: ApprovalRequest[];
  mainAgentId: string | null;
  mainAgentName: string;
  mainAgentLookupError: string | null;
}) {
  const assistantPageContext = useMemo(() => {
    const latestMessage = messages[messages.length - 1] ?? null;
    const pendingApprovals = approvals.filter((approval) => approval.status === 'pending');
    const workflowIds = new Set<string>();
    const agentIds = new Set<string>();

    approvals.forEach((approval) => {
      workflowIdsFromApproval(approval).forEach((workflowId) => workflowIds.add(workflowId));
      agentIdsFromApproval(approval).forEach((agentId) => agentIds.add(agentId));
    });

    const firstWorkflowId = Array.from(workflowIds)[0] ?? null;
    const firstPendingApproval = pendingApprovals[0] ?? null;
    const entities = [
      conversation
        ? {
            type: 'conversation',
            id: conversation.id,
            name: conversation.title || 'Assistant conversation',
          }
        : null,
      mainAgentId
        ? {
            type: 'agent',
            id: mainAgentId,
            name: mainAgentName,
          }
        : null,
      ...Array.from(workflowIds).map((workflowId) => ({
        type: 'workflow',
        id: workflowId,
        name: workflowId,
      })),
      ...Array.from(agentIds)
        .filter((agentId) => agentId !== mainAgentId)
        .map((agentId) => ({
          type: 'agent',
          id: agentId,
          name: agentId,
        })),
    ].filter(Boolean) as Array<{ type: string; id: string; name?: string | null }>;

    return {
      surface: 'assistant' as const,
      title: 'Assistant',
      description: 'Main-agent conversation, approvals, generated artifacts, and handoff context.',
      entities,
      selection: {
        conversationId: conversation?.id ?? null,
        messageId: latestMessage?.id ?? null,
        approvalRequestId: firstPendingApproval?.id ?? null,
        agentId: mainAgentId,
        workflowId: firstWorkflowId,
      },
      summary: {
        conversationTitle: conversation?.title ?? null,
        messageCount: messages.length,
        pendingApprovalCount: pendingApprovals.length,
        approvalCount: approvals.length,
        latestMessageType: latestMessage?.message_type ?? null,
        latestMessageRole: latestMessage?.role ?? null,
        mainAgentName,
        mainAgentLookupAvailable: !mainAgentLookupError,
      },
      allowedActions: [
        ...(mainAgentId ? ['agent.inspect', 'agent.propose_update', 'agent.apply_update'] : []),
        ...(firstWorkflowId
          ? ['workflow.inspect', 'workflow.propose_update', 'workflow.apply_update', 'workflow.run']
          : []),
      ],
    };
  }, [approvals, conversation, mainAgentId, mainAgentLookupError, mainAgentName, messages]);

  useRegisterAssistantPageContext(assistantPageContext);
  return null;
}
