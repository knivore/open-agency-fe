import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import type {
  ExecutionStateSnapshot,
  RunSessionSummary,
  ExecutionEventRecord,
} from '@/types/runtime';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import { isRecord } from '@/lib/utils';
import { useRunDetailData } from '@/components/runs/hooks/useRunDetailData';
import { useRunPresence } from '@/components/runs/hooks/useRunPresence';
import { stringValue } from './runValues';
import { deriveNativeApprovalActivities } from './nativeApprovals';

const EMPTY_RUN_STATE: ExecutionStateSnapshot = {
  paused: false,
  cancelled: false,
  node_outputs: {},
};

function runDisplayDateTime(run: RunSessionSummary) {
  return (
    formatRunDateTime(run.startedAt) ??
    formatRunDateTime(run.createdAt) ??
    formatRunDateTime(run.completedAt) ??
    formatRunDateTime(run.updatedAt) ??
    'Unknown time'
  );
}

function workflowNameFromRun(run: RunSessionSummary) {
  const metadata = isRecord(run.metadata) ? run.metadata : {};
  const inputPayload = isRecord(run.inputPayload) ? run.inputPayload : {};
  const outputPayload = isRecord(run.outputPayload) ? run.outputPayload : {};

  return (
    stringValue(metadata.workflowName) ??
    stringValue(metadata.workflow_name) ??
    stringValue(metadata.workflow) ??
    stringValue(metadata.office_run_title) ??
    stringValue(inputPayload.workflowName) ??
    stringValue(inputPayload.workflow_name) ??
    stringValue(inputPayload.workflow) ??
    stringValue(outputPayload.workflowName) ??
    stringValue(outputPayload.workflow_name) ??
    stringValue(outputPayload.workflow)
  );
}

function workflowNameFromEvent(event: ExecutionEventRecord) {
  const payload = isRecord(event.payload) ? event.payload : {};
  const metadata = isRecord(event.metadata) ? event.metadata : {};

  return workflowNameFromPayloadValue(metadata) ?? workflowNameFromPayloadValue(payload);
}

function workflowNameFromEvents(events: ExecutionEventRecord[]) {
  for (const event of events) {
    const workflowName = workflowNameFromEvent(event);
    if (workflowName) {
      return workflowName;
    }
  }

  return null;
}

function workflowNameFromPayloadValue(value: unknown, depth = 0): string | null {
  if (depth > 4) {
    return null;
  }

  if (typeof value === 'string') {
    try {
      return workflowNameFromPayloadValue(JSON.parse(value), depth + 1);
    } catch {
      return null;
    }
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const workflowName = workflowNameFromPayloadValue(item, depth + 1);
      if (workflowName) {
        return workflowName;
      }
    }

    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  const directName =
    stringValue(value.workflowName) ??
    stringValue(value.workflow_name) ??
    stringValue(value.workflow);
  if (directName) {
    return directName;
  }

  const nestedCandidates = [
    value.input,
    value.data,
    value.payload,
    value.arguments,
    value.messages,
    value.content,
    value.plain_text,
  ];
  for (const candidate of nestedCandidates) {
    const workflowName = workflowNameFromPayloadValue(candidate, depth + 1);
    if (workflowName) {
      return workflowName;
    }
  }

  return null;
}

function workflowNameFromMessages(messages: unknown[]) {
  for (const message of messages) {
    const record = isRecord(message) ? message : {};
    const workflowName =
      workflowNameFromPayloadValue(record.content) ??
      workflowNameFromPayloadValue(record.plain_text);
    if (workflowName) {
      return workflowName;
    }
  }

  return null;
}

export function eventStringValue(event: ExecutionEventRecord, keys: string[]) {
  const payload = isRecord(event.payload) ? event.payload : {};
  const metadata = isRecord(event.metadata) ? event.metadata : {};

  for (const key of keys) {
    const value =
      stringValue(event[key]) ?? stringValue(payload[key]) ?? stringValue(metadata[key]);
    if (value) {
      return value;
    }
  }

  return null;
}

function usableWorkflowName(name: unknown, ids: Array<string | null | undefined>) {
  const value = stringValue(name);
  if (!value) {
    return null;
  }

  return ids.some((id) => id?.trim() === value) ? null : value;
}

export type RunDetailData = ReturnType<typeof useRunDetailData>;

export type RunDetail = NonNullable<RunDetailData['runQuery']['data']>;

export function useRunDetailView(
  runId: string,
  searchParams: ReturnType<typeof useSearchParams>,
  {
    runQuery,
    eventsQuery,
    conversationContextQuery,
    workflowQuery,
    nativeApprovalsQuery,
  }: RunDetailData
) {
  const runDetail = runQuery.data;
  const workflowIdFromUrl = searchParams.get('workflowId');
  const run: RunSessionSummary = runDetail?.summary ?? {
    id: runId,
    workflowId: workflowIdFromUrl,
    runtimeAdapterId: null,
    status: 'unknown',
    container: {},
  };
  const workflowTab = searchParams.get('tab') || 'runs';
  // The URL is a navigation hint. Wait for the saved run before loading rerun options.
  const rerunWorkflowId = runDetail?.summary.workflowId ?? '';
  const workflowBackHref =
    workflowIdFromUrl || run.workflowId
      ? `/workflows/${workflowIdFromUrl || run.workflowId}?tab=${workflowTab}`
      : null;
  const linkedConversation = conversationContextQuery.data?.conversation ?? null;
  const linkedApprovals = useMemo(
    () => conversationContextQuery.data?.approvals ?? [],
    [conversationContextQuery.data?.approvals]
  );
  const linkedMessages =
    conversationContextQuery.data?.messages.filter((message) => message.execution_id === runId) ??
    [];
  const workflow = workflowQuery.data;
  const workflowMetadata = isRecord(workflow?.metadata) ? workflow.metadata : {};
  const workflowMonitoring = isRecord(workflowMetadata.main_agent_monitoring)
    ? workflowMetadata.main_agent_monitoring
    : {};
  const hitlDelegationEnabled = workflowMonitoring.delegate_hitl_to_main_agent === true;
  const executionEvents = useMemo(() => eventsQuery.data?.items ?? [], [eventsQuery.data?.items]);
  const workflowLabel =
    usableWorkflowName(workflow?.name, [workflow?.id, run.workflowId, workflowIdFromUrl]) ||
    workflowNameFromRun(run) ||
    workflowNameFromEvents(executionEvents) ||
    workflowNameFromMessages(linkedMessages) ||
    run.workflowId?.trim() ||
    workflowIdFromUrl?.trim() ||
    'Unknown workflow';
  const runHeaderDateTime = runDisplayDateTime(run);
  const runHeaderTitle = `${workflowLabel} - ${runHeaderDateTime} (${run.id})`;
  const shortRunId = run.id.length > 18 ? `${run.id.slice(0, 8)}…${run.id.slice(-4)}` : run.id;
  const persistedNativeApprovals = useMemo(
    () => nativeApprovalsQuery.data?.items ?? [],
    [nativeApprovalsQuery.data?.items]
  );
  const nativeApprovals = useMemo(
    () => deriveNativeApprovalActivities(executionEvents, run.metadata, persistedNativeApprovals),
    [executionEvents, run.metadata, persistedNativeApprovals]
  );
  const pendingApprovalCount =
    linkedApprovals.filter((approval) => approval.status === 'pending').length +
    nativeApprovals.filter((approval) => approval.status === 'pending').length;

  const { tasks: derivedTasks, agents: derivedAgents } = useRunPresence({
    run,
    workflow,
    state: runDetail?.state ?? EMPTY_RUN_STATE,
    events: executionEvents,
    approvals: linkedApprovals,
  });

  return {
    run,
    workflowIdFromUrl,
    rerunWorkflowId,
    workflowBackHref,
    linkedConversation,
    linkedApprovals,
    linkedMessages,
    workflow,
    hitlDelegationEnabled,
    executionEvents,
    workflowLabel,
    runHeaderTitle,
    shortRunId,
    nativeApprovals,
    pendingApprovalCount,
    derivedTasks,
    derivedAgents,
  };
}

export type RunDetailView = ReturnType<typeof useRunDetailView>;
