import type { ApprovalRequest, ConversationMessage } from '@/types/conversations';
import { isRecord } from '@/lib/utils';
import { type AssistantPageTarget, pageTargetFromContext } from '../chat/context';
import { formatValue } from '../chat/payload';

export function approvalSourceContext(approval: ApprovalRequest): AssistantPageTarget | null {
  const metadata = isRecord(approval.metadata) ? approval.metadata : null;
  if (!metadata) {
    return null;
  }
  const providerIds = Array.isArray(metadata.source_provider_ids)
    ? metadata.source_provider_ids.filter(
        (item): item is string => typeof item === 'string' && Boolean(item)
      )
    : [];
  const pageContext = isRecord(metadata.source_page_context)
    ? metadata.source_page_context
    : undefined;
  return pageTargetFromContext(pageContext, providerIds);
}

function approvalSourceLabel(approval: ApprovalRequest) {
  const source = approvalSourceContext(approval);
  if (!source) {
    return undefined;
  }
  return source.detail ? `${source.label} (${source.detail})` : source.label;
}

export function mergeApproval(current: Record<string, ApprovalRequest>, next: ApprovalRequest) {
  return { ...current, [next.id]: next };
}

export function workflowSummaryFromMessage(message: ConversationMessage) {
  if (!message.content || typeof message.content !== 'object') {
    return null;
  }

  const workflow = message.content.workflow;
  if (!isRecord(workflow)) {
    return null;
  }

  return {
    id: typeof workflow.id === 'string' ? workflow.id : null,
    name: typeof workflow.name === 'string' ? workflow.name : 'Proposed workflow',
    version: typeof workflow.version === 'string' ? workflow.version : null,
    revision: typeof workflow.revision === 'number' ? workflow.revision : null,
    metadata: isRecord(workflow.metadata) ? workflow.metadata : undefined,
  };
}

export function workflowFromApproval(approval: ApprovalRequest | undefined) {
  if (!approval || !isRecord(approval.proposed_payload)) {
    return null;
  }
  const workflow = approval.proposed_payload.workflow;
  return isRecord(workflow) ? workflow : null;
}

export function workflowIdsFromApproval(approval: ApprovalRequest | null | undefined) {
  const ids = new Set<string>();
  if (!approval) {
    return ids;
  }

  if (approval.target_type === 'workflow' && approval.target_id) {
    ids.add(approval.target_id);
  }

  const workflow = workflowFromApproval(approval);
  if (typeof workflow?.id === 'string' && workflow.id.trim()) {
    ids.add(workflow.id.trim());
  }

  return ids;
}

export function agentIdsFromApproval(approval: ApprovalRequest | null | undefined) {
  const ids = new Set<string>();
  if (!approval) {
    return ids;
  }

  if (approval.target_type === 'agent' && approval.target_id) {
    ids.add(approval.target_id);
  }

  if (isRecord(approval.proposed_payload)) {
    const agentId = approval.proposed_payload.agent_id;
    if (typeof agentId === 'string' && agentId.trim()) {
      ids.add(agentId.trim());
    }

    const agent = approval.proposed_payload.agent;
    if (isRecord(agent) && typeof agent.id === 'string' && agent.id.trim()) {
      ids.add(agent.id.trim());
    }
  }

  return ids;
}

export function workflowMetric(workflow: Record<string, unknown> | null, key: string) {
  const value = workflow?.[key];
  return Array.isArray(value) ? value.length : 0;
}

export function workflowField(workflow: Record<string, unknown> | null, key: string) {
  const value = workflow?.[key];
  if (typeof value === 'string') {
    return value.trim() || '—';
  }
  if (value == null) {
    return '—';
  }
  return formatValue(value);
}

function compactPayloadValue(value: unknown) {
  if (value == null) {
    return null;
  }
  if (typeof value === 'string') {
    return value.trim() || null;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return `${value.length} item${value.length === 1 ? '' : 's'}`;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    return keys.length > 0 ? keys.slice(0, 4).join(', ') : null;
  }
  return formatValue(value);
}

export function approvalPayloadHighlights(approval: ApprovalRequest) {
  const payload = isRecord(approval.proposed_payload) ? approval.proposed_payload : null;
  const workflow = isRecord(payload?.workflow) ? payload.workflow : null;
  const metadata = isRecord(approval.metadata) ? approval.metadata : null;
  const targetSummary = approvalTargetSummary(approval);
  const rows: Array<{ label: string; value: string }> = [];

  const addRow = (label: string, value: unknown) => {
    const formatted = compactPayloadValue(value);
    if (formatted) {
      rows.push({ label, value: formatted });
    }
  };

  addRow('Action', metadata?.action ?? approval.approval_type.replace(/_/g, ' '));
  addRow(
    'Target',
    approval.target_id ? `${approval.target_type}: ${approval.target_id}` : approval.target_type
  );
  addRow(
    'Workflow',
    workflow?.name ?? workflow?.id ?? targetSummary.workflowId ?? payload?.workflow_id
  );
  addRow('Runtime', targetSummary.runtimeAdapterId ?? payload?.default_runtime_adapter_id);
  addRow('Tool', targetSummary.toolName ?? payload?.tool_id);
  addRow('Inputs', payload?.input_payload ?? payload?.inputs);
  addRow('Arguments', targetSummary.redactedArguments ?? payload?.arguments);
  addRow('Source', approvalSourceLabel(approval));

  return rows;
}

export function approvalTargetSummary(approval: ApprovalRequest) {
  const target = isRecord(approval.proposed_payload) ? approval.proposed_payload : null;
  const redactedArguments = isRecord(target?.redacted_arguments) ? target.redacted_arguments : null;
  return {
    toolName: typeof target?.tool_name === 'string' ? target.tool_name : null,
    workflowId: typeof target?.workflow_id === 'string' ? target.workflow_id : null,
    runtimeAdapterId:
      typeof target?.runtime_adapter_id === 'string' ? target.runtime_adapter_id : null,
    redactedArguments,
  };
}
