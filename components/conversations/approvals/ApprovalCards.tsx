import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ApprovalRequest, ConversationMessage } from '@/types/conversations';
import { Button } from '@/components/library/shadcn/button';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { Badge } from '@/components/library/shadcn/badge';
import WorkflowRunActionButton from '@/components/workflow/WorkflowRunActionButton';
import {
  workflowSummaryFromMessage,
  workflowFromApproval,
  approvalTargetSummary,
} from './approvalDetails';
import { approvalBadgeVariant, approvalLabel } from '../chat/conversationLabels';
import { ApprovalSourceBadge } from './ApprovalSourceBadge';
import { DataBlock } from '../chat/DataBlock';
import {
  ApprovalInnerWorkings,
  ApprovalDiffTable,
  WorkflowReviewDiff,
  WorkflowDetailedDiff,
  ApprovalInspectionPanel,
} from './ApprovalDiff';

export function ApprovalActions({
  approval,
  isPending,
  onDecision,
}: {
  approval: ApprovalRequest;
  isPending: boolean;
  onDecision: (approvalRequestId: string, action: 'approve' | 'reject') => Promise<void> | void;
}) {
  if (approval.status === 'pending') {
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          className="agency-gradient text-white hover:brightness-105"
          disabled={isPending}
          onClick={() => void onDecision(approval.id, 'approve')}
        >
          Approve
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => void onDecision(approval.id, 'reject')}
        >
          Reject
        </Button>
      </div>
    );
  }

  if (approval.decision_reason) {
    return <div className="mt-3 text-xs text-slate-500">{approval.decision_reason}</div>;
  }

  return null;
}

export function WorkflowProposalCard({
  message,
  approval,
  isPending,
  onDecision,
}: {
  message: ConversationMessage;
  approval?: ApprovalRequest;
  isPending: boolean;
  onDecision: (approvalRequestId: string, action: 'approve' | 'reject') => Promise<void> | void;
}) {
  const workflow = workflowSummaryFromMessage(message);
  const isUpdate = message.message_type === 'workflow_update_proposal';
  const currentWorkflowQuery = useQuery({
    queryKey: workflow?.id
      ? queryKeys.backendWorkflow(workflow.id)
      : ['backendWorkflow', 'missing'],
    queryFn: () => workflowsApi.getWorkflow(workflow?.id || ''),
    enabled: isUpdate && Boolean(workflow?.id),
  });

  if (!workflow) {
    return null;
  }

  const proposedWorkflow = workflowFromApproval(approval);
  const currentWorkflow = currentWorkflowQuery.data
    ? (currentWorkflowQuery.data as unknown as Record<string, unknown>)
    : null;

  return (
    <div className="mr-auto ml-0 max-w-3xl rounded-2xl border border-primary-100 bg-primary-50/70 p-4 text-sm shadow-sm shadow-primary/5 dark:border-primary-400/20 dark:bg-[linear-gradient(180deg,rgba(24,24,44,0.96)_0%,rgba(18,24,42,0.98)_100%)] dark:text-slate-100 dark:shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isUpdate ? 'Workflow update proposal' : 'Workflow creation proposal'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-violet-100/80">
            Review the proposed workflow action before applying it.
          </p>
        </div>
        {approval ? (
          <Badge variant={approvalBadgeVariant(approval)}>{approvalLabel(approval)}</Badge>
        ) : null}
      </div>
      {approval ? <ApprovalSourceBadge approval={approval} /> : null}

      <div className="mt-3 grid gap-3 rounded-xl border border-primary-100 bg-white/90 p-4 dark:border-primary-400/15 dark:bg-white/4 sm:grid-cols-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-violet-100/80">
            Workflow
          </p>
          <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">{workflow.name}</p>
          {workflow.id ? (
            <p className="mt-1 text-xs text-slate-500 dark:text-violet-100/75">{workflow.id}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {workflow.version ? <Badge variant="outline">Version {workflow.version}</Badge> : null}
          {workflow.revision !== null ? (
            <Badge variant="outline">Revision {workflow.revision}</Badge>
          ) : null}
          {approval?.approval_type ? (
            <Badge variant="outline">{approval.approval_type.replace(/_/g, ' ')}</Badge>
          ) : null}
        </div>
      </div>

      {approval?.diff_summary ? (
        <DataBlock title="Diff Summary" value={approval.diff_summary} />
      ) : null}
      <ApprovalInnerWorkings
        title="Inner workings"
        description="Expanded review includes the diff, raw payload, and workflow comparison."
      >
        {approval ? <ApprovalDiffTable approval={approval} /> : null}
        {isUpdate && currentWorkflowQuery.isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-white/10 dark:bg-slate-950/70 dark:text-slate-300">
            Loading current workflow for review...
          </div>
        ) : null}
        {isUpdate && currentWorkflowQuery.isError ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-200">
            Current workflow could not be loaded. Review the proposed payload before approving.
          </div>
        ) : null}
        <WorkflowReviewDiff
          currentWorkflow={isUpdate ? currentWorkflow : null}
          proposedWorkflow={proposedWorkflow}
          isUpdate={isUpdate}
        />
        <WorkflowDetailedDiff
          currentWorkflow={isUpdate ? currentWorkflow : null}
          proposedWorkflow={proposedWorkflow}
          isUpdate={isUpdate}
        />
        {approval ? <ApprovalInspectionPanel approval={approval} /> : null}
      </ApprovalInnerWorkings>

      <div className="mt-3 flex flex-wrap gap-2">
        {workflow.id ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/workflows/${workflow.id}`}>Open workflow</Link>
          </Button>
        ) : null}
        {workflow.id ? (
          <WorkflowRunActionButton workflowId={workflow.id} label="Run workflow" />
        ) : null}
      </div>

      {approval ? (
        <ApprovalActions approval={approval} isPending={isPending} onDecision={onDecision} />
      ) : null}
    </div>
  );
}

export function GenericApprovalCard({
  approval,
  alignRight,
  isPending,
  onDecision,
}: {
  approval: ApprovalRequest;
  alignRight: boolean;
  isPending: boolean;
  onDecision: (approvalRequestId: string, action: 'approve' | 'reject') => Promise<void> | void;
}) {
  const workflowTarget =
    approval.target_type === 'workflow' && approval.target_id
      ? `/workflows/${approval.target_id}`
      : null;
  const runTarget =
    approval.target_type === 'execution' && approval.target_id
      ? `/runs/${approval.target_id}`
      : null;
  const targetSummary = approvalTargetSummary(approval);

  return (
    <div
      className={`${
        alignRight ? 'mr-0 ml-auto' : 'mr-auto ml-0'
      } max-w-3xl rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm shadow-sm dark:border-teal-400/24 dark:bg-[linear-gradient(180deg,rgba(10,49,56,0.44)_0%,rgba(13,22,38,0.98)_100%)] dark:text-slate-100 dark:shadow-none`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="font-medium text-slate-900 dark:text-slate-100">{approval.summary}</div>
        <Badge variant={approvalBadgeVariant(approval)}>{approvalLabel(approval)}</Badge>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-teal-100/80">
        <span>{approval.approval_type.replace(/_/g, ' ')}</span>
        <span>·</span>
        <span>{approval.target_type}</span>
        {approval.target_id ? (
          <>
            <span>·</span>
            <span>{approval.target_id}</span>
          </>
        ) : null}
      </div>
      <ApprovalSourceBadge approval={approval} />
      <div className="mt-3 flex flex-wrap gap-2">
        {workflowTarget ? (
          <Button asChild variant="outline" size="sm">
            <Link href={workflowTarget}>Open workflow</Link>
          </Button>
        ) : null}
        {runTarget ? (
          <Button asChild variant="outline" size="sm">
            <Link href={runTarget}>Open run</Link>
          </Button>
        ) : null}
        {approval.target_type === 'workflow' && approval.target_id ? (
          <WorkflowRunActionButton workflowId={approval.target_id} label="Run workflow" />
        ) : null}
      </div>
      {targetSummary.toolName ||
      targetSummary.runtimeAdapterId ||
      targetSummary.redactedArguments ? (
        <div className="mt-3 space-y-3">
          {targetSummary.toolName ? (
            <DataBlock title="Tool" value={targetSummary.toolName} />
          ) : null}
          {targetSummary.runtimeAdapterId ? (
            <DataBlock title="Runtime Adapter" value={targetSummary.runtimeAdapterId} />
          ) : null}
          {targetSummary.redactedArguments ? (
            <DataBlock title="Arguments" value={targetSummary.redactedArguments} />
          ) : null}
        </div>
      ) : null}
      <ApprovalInnerWorkings
        title="Inner workings"
        description="Expanded review includes the raw diff, payload, and metadata."
      >
        <ApprovalDiffTable approval={approval} />
        <ApprovalInspectionPanel approval={approval} />
      </ApprovalInnerWorkings>
      <ApprovalActions approval={approval} isPending={isPending} onDecision={onDecision} />
    </div>
  );
}
