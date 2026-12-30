import type { ExecutionEventRecord, ExecutionApprovalRequest } from '@/types/runtime';
import { isRecord } from '@/lib/utils';
import { stringValue, stringArrayValue } from './runValues';

type NativeApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface NativeApprovalActivity {
  id: string;
  approvalRequestId?: string | null;
  requestEventId?: string | null;
  toolId: string;
  toolName: string;
  status: NativeApprovalStatus;
  requestedAt?: string;
  decidedAt?: string;
  agentId?: string | null;
  taskId?: string | null;
  riskLabels: string[];
  localPrivilegedExecution: boolean;
  decisionMode?: string | null;
  delegate?: string | null;
  respondedBy?: string | null;
  reason?: string | null;
  argumentsPayload?: Record<string, unknown> | null;
  responsePayload?: Record<string, unknown> | null;
  source?: 'event' | 'metadata' | 'persisted';
}

function nativeApprovalStatusValue(value: unknown): NativeApprovalStatus {
  return value === 'approved' || value === 'rejected' ? value : 'pending';
}

export function deriveNativeApprovalActivities(
  events: ExecutionEventRecord[],
  executionMetadata?: Record<string, unknown> | null,
  persistedApprovals: ExecutionApprovalRequest[] = []
) {
  const activities: NativeApprovalActivity[] = [];
  const orderedEvents = [...events].sort((left, right) => left.sequence - right.sequence);

  for (const event of orderedEvents) {
    const payload = isRecord(event.payload) ? event.payload : {};
    const toolId = stringValue(payload.tool_id) ?? stringValue(event.tool_call_id) ?? event.id;
    const toolName = stringValue(payload.tool_name) ?? toolId;

    if (event.event_type === 'approval.requested') {
      const argumentsPayload = isRecord(payload.arguments) ? payload.arguments : null;
      activities.push({
        id: event.id,
        requestEventId: event.id,
        toolId,
        toolName,
        status: 'pending',
        requestedAt: event.timestamp,
        agentId: event.agent_id,
        taskId: event.task_id,
        riskLabels: stringArrayValue(payload.risk_labels),
        localPrivilegedExecution: payload.local_privileged_execution === true,
        argumentsPayload,
        source: 'event',
      });
      continue;
    }

    if (event.event_type !== 'approval.granted' && event.event_type !== 'approval.rejected') {
      continue;
    }

    const matchingActivity =
      [...activities]
        .reverse()
        .find((activity) => activity.toolId === toolId && activity.status === 'pending') ??
      [...activities].reverse().find((activity) => activity.toolId === toolId);
    const decisionMetadata = isRecord(payload.decision_metadata) ? payload.decision_metadata : {};
    const nextStatus: NativeApprovalStatus =
      event.event_type === 'approval.granted' ? 'approved' : 'rejected';
    const patch = {
      status: nextStatus,
      decidedAt: event.timestamp,
      decisionMode: stringValue(decisionMetadata.mode),
      delegate: stringValue(decisionMetadata.delegate),
      reason: stringValue(payload.reason),
      riskLabels: stringArrayValue(decisionMetadata.risk_labels),
    };

    if (matchingActivity) {
      matchingActivity.status = patch.status;
      matchingActivity.decidedAt = patch.decidedAt;
      matchingActivity.decisionMode = patch.decisionMode;
      matchingActivity.delegate = patch.delegate;
      matchingActivity.reason = patch.reason;
      if (patch.riskLabels.length > 0) {
        matchingActivity.riskLabels = patch.riskLabels;
      }
    } else {
      activities.push({
        id: event.id,
        toolId,
        toolName,
        status: patch.status,
        decidedAt: patch.decidedAt,
        agentId: event.agent_id,
        taskId: event.task_id,
        riskLabels: patch.riskLabels,
        localPrivilegedExecution: false,
        decisionMode: patch.decisionMode,
        delegate: patch.delegate,
        reason: patch.reason,
        argumentsPayload: null,
        source: 'event',
      });
    }
  }

  const pendingApproval = isRecord(executionMetadata?.pending_approval)
    ? executionMetadata.pending_approval
    : null;
  if (pendingApproval) {
    const toolId = stringValue(pendingApproval.tool_id);
    const approvalMetadata = isRecord(pendingApproval.approval_metadata)
      ? pendingApproval.approval_metadata
      : {};
    if (
      toolId &&
      !activities.some((activity) => activity.toolId === toolId && activity.status === 'pending')
    ) {
      activities.push({
        id: `pending-${toolId}`,
        toolId,
        toolName: stringValue(approvalMetadata.tool_name) ?? toolId,
        status: 'pending',
        agentId: stringValue(approvalMetadata.agent_id),
        taskId: stringValue(approvalMetadata.task_id),
        riskLabels: stringArrayValue(approvalMetadata.risk_labels),
        localPrivilegedExecution: approvalMetadata.local_privileged_execution === true,
        argumentsPayload: isRecord(pendingApproval.payload) ? pendingApproval.payload : null,
        source: 'metadata',
      });
    }
  }

  for (const row of persistedApprovals) {
    const requestPayload = isRecord(row.request_payload) ? row.request_payload : {};
    const responsePayload = isRecord(row.response_payload) ? row.response_payload : {};
    const approvalMetadata = isRecord(requestPayload.approval_metadata)
      ? requestPayload.approval_metadata
      : {};
    const responseMetadata = isRecord(responsePayload.metadata) ? responsePayload.metadata : {};
    const toolId =
      stringValue(row.tool_id) ??
      stringValue(approvalMetadata.tool_id) ??
      stringValue(requestPayload.tool_id) ??
      row.id;
    const toolName =
      stringValue(approvalMetadata.tool_name) ?? stringValue(requestPayload.tool_name) ?? toolId;
    const argumentsPayload = isRecord(requestPayload.arguments)
      ? requestPayload.arguments
      : isRecord(requestPayload.payload)
        ? requestPayload.payload
        : null;
    const riskLabels =
      stringArrayValue(approvalMetadata.risk_labels).length > 0
        ? stringArrayValue(approvalMetadata.risk_labels)
        : stringArrayValue(responseMetadata.risk_labels);
    const matchingActivity =
      activities.find((activity) => activity.approvalRequestId === row.id) ??
      activities.find((activity) => row.event_id && activity.requestEventId === row.event_id) ??
      [...activities].reverse().find((activity) => activity.toolId === toolId);
    const patch: NativeApprovalActivity = {
      id: row.id,
      approvalRequestId: row.id,
      requestEventId: row.event_id ?? matchingActivity?.requestEventId ?? null,
      toolId,
      toolName,
      status: nativeApprovalStatusValue(row.status),
      requestedAt: row.requested_at ?? matchingActivity?.requestedAt,
      decidedAt: row.responded_at ?? matchingActivity?.decidedAt,
      agentId: stringValue(approvalMetadata.agent_id) ?? matchingActivity?.agentId,
      taskId: stringValue(approvalMetadata.task_id) ?? matchingActivity?.taskId,
      riskLabels: riskLabels.length > 0 ? riskLabels : (matchingActivity?.riskLabels ?? []),
      localPrivilegedExecution:
        approvalMetadata.local_privileged_execution === true ||
        matchingActivity?.localPrivilegedExecution === true,
      decisionMode:
        stringValue(responseMetadata.mode) ??
        stringValue(approvalMetadata.decision_mode) ??
        matchingActivity?.decisionMode,
      delegate:
        stringValue(responseMetadata.delegate) ??
        stringValue(approvalMetadata.delegate) ??
        matchingActivity?.delegate,
      respondedBy: stringValue(row.responded_by) ?? matchingActivity?.respondedBy,
      reason: stringValue(responsePayload.reason) ?? matchingActivity?.reason,
      argumentsPayload: argumentsPayload ?? matchingActivity?.argumentsPayload ?? null,
      responsePayload: Object.keys(responsePayload).length > 0 ? responsePayload : null,
      source: 'persisted',
    };

    if (matchingActivity) {
      Object.assign(matchingActivity, patch);
    } else {
      activities.push(patch);
    }
  }

  return activities.sort((left, right) => {
    const leftTime = new Date(left.decidedAt ?? left.requestedAt ?? 0).getTime();
    const rightTime = new Date(right.decidedAt ?? right.requestedAt ?? 0).getTime();
    return rightTime - leftTime;
  });
}
