import { TabsContent } from '@/components/library/shadcn/tabs';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import type { NativeApprovalActivity } from './nativeApprovals';
import type { ApprovalActions } from './RunEvidence';
import type { RunDetailData, RunDetailView } from './runView';
import { formatDate } from './runValues';

function nativeApprovalDenyLabels(activity: NativeApprovalActivity) {
  const labels = new Set(activity.riskLabels);
  return [
    'browser',
    'credentials',
    'dangerous',
    'filesystem',
    'local_privileged_execution',
    'mcp',
    'mutation',
    'network',
    'shell',
  ].filter((label) => labels.has(label));
}

function nativeApprovalDecisionLabel(activity: NativeApprovalActivity, delegationEnabled: boolean) {
  if (activity.decisionMode === 'delegated') {
    return 'Main agent delegated';
  }
  if (
    delegationEnabled &&
    activity.status === 'pending' &&
    nativeApprovalDenyLabels(activity).length === 0
  ) {
    return 'Delegation eligible';
  }
  return 'Human-held';
}

export function RunApprovals({
  data,
  view,
  handleApprovalDecision,
  handleNativeApprovalDecision,
}: ApprovalActions & {
  data: Pick<
    RunDetailData,
    | 'nativeApprovalsQuery'
    | 'conversationContextQuery'
    | 'approvalDecisionMutation'
    | 'nativeApprovalDecisionMutation'
  >;
  view: RunDetailView;
}) {
  const {
    nativeApprovalsQuery,
    conversationContextQuery,
    approvalDecisionMutation,
    nativeApprovalDecisionMutation,
  } = data;
  const { linkedApprovals, hitlDelegationEnabled, nativeApprovals } = view;
  return (
    <TabsContent value="approvals">
      <Card>
        <CardHeader>
          <CardTitle>Approvals</CardTitle>
          <CardDescription>
            Native tool approvals and conversation approval requests linked to this execution.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {nativeApprovals.length > 0 ? (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  Native runtime approvals
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Approval-gated tool checkpoints from this execution event trace.
                </p>
              </div>
              {nativeApprovals.map((approval) => {
                const decisionLabel = nativeApprovalDecisionLabel(approval, hitlDelegationEnabled);
                const humanHeld = nativeApprovalDenyLabels(approval).length > 0;
                return (
                  <div
                    key={approval.id}
                    className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-neutral-900 dark:text-neutral-100">
                          {approval.toolName}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {approval.toolId}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge
                          variant={
                            approval.status === 'approved'
                              ? 'successful'
                              : approval.status === 'rejected'
                                ? 'failed'
                                : 'secondary'
                          }
                        >
                          {approval.status}
                        </Badge>
                        <Badge
                          variant={
                            approval.decisionMode === 'delegated'
                              ? 'default'
                              : humanHeld
                                ? 'secondary'
                                : 'outline'
                          }
                        >
                          {decisionLabel}
                        </Badge>
                      </div>
                    </div>
                    <div className="mt-3 space-y-1 text-sm text-neutral-600 dark:text-neutral-300">
                      <p>
                        Agent: {approval.agentId || 'unknown'} · Task:{' '}
                        {approval.taskId || 'unknown'}
                      </p>
                      <p>
                        Requested: {formatDate(approval.requestedAt)}
                        {approval.decidedAt ? ` · Decided: ${formatDate(approval.decidedAt)}` : ''}
                      </p>
                      <p>
                        Risk labels:{' '}
                        {approval.riskLabels.length > 0 ? approval.riskLabels.join(', ') : 'none'}
                      </p>
                      {approval.reason ? <p>Decision reason: {approval.reason}</p> : null}
                      {approval.respondedBy ? <p>Responded by: {approval.respondedBy}</p> : null}
                      {approval.argumentsPayload ? (
                        <details className="mt-2 rounded-md bg-neutral-50 px-3 py-2 dark:bg-white/5">
                          <summary className="cursor-pointer text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            Redacted arguments
                          </summary>
                          <pre className="mt-2 overflow-auto whitespace-pre-wrap text-xs text-neutral-600 dark:text-neutral-300">
                            {JSON.stringify(approval.argumentsPayload, null, 2)}
                          </pre>
                        </details>
                      ) : null}
                    </div>
                    {/* Event history can outlive the backend request that made the run wait.
                            Only persisted requests are safe to expose as actionable decisions. */}
                    {approval.status === 'pending' && approval.approvalRequestId ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            void handleNativeApprovalDecision(approval.toolId, 'approve')
                          }
                          disabled={nativeApprovalDecisionMutation.isPending}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void handleNativeApprovalDecision(approval.toolId, 'reject')
                          }
                          disabled={nativeApprovalDecisionMutation.isPending}
                        >
                          Reject
                        </Button>
                      </div>
                    ) : approval.status === 'pending' && !nativeApprovalsQuery.isLoading ? (
                      <div
                        role="status"
                        className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
                      >
                        This run reports a pending approval, but the backend no longer has an active
                        request to approve or reject. Refresh the run; if it remains unavailable,
                        start the run again.
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          {nativeApprovalsQuery.isLoading && nativeApprovals.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Loading native approvals...
            </p>
          ) : null}

          {conversationContextQuery.isLoading ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">Loading approvals...</p>
          ) : linkedApprovals.length === 0 && nativeApprovals.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              No linked approvals were found for this execution.
            </p>
          ) : linkedApprovals.length > 0 ? (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  Conversation approvals
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Assistant conversation approvals associated with this run.
                </p>
              </div>
              {linkedApprovals.map((approval) => (
                <div
                  key={approval.id}
                  className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-neutral-900 dark:text-neutral-100">
                        {approval.summary}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {approval.id}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge
                        variant={
                          approval.status === 'approved'
                            ? 'successful'
                            : approval.status === 'rejected' || approval.status === 'cancelled'
                              ? 'failed'
                              : 'secondary'
                        }
                      >
                        {approval.status}
                      </Badge>
                      <Badge variant="outline">{approval.approval_type}</Badge>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1 text-sm text-neutral-600 dark:text-neutral-300">
                    <p>
                      Target: {approval.target_type}
                      {approval.target_id ? ` · ${approval.target_id}` : ''}
                    </p>
                    <p>Requested by: {approval.requested_by_agent_id}</p>
                    <p>Updated: {formatDate(approval.updated_at)}</p>
                    <p>
                      {approval.diff_summary ||
                        approval.decision_reason ||
                        'No additional approval summary.'}
                    </p>
                  </div>
                  {approval.status === 'pending' ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleApprovalDecision(approval.id, 'approve')}
                        disabled={approvalDecisionMutation.isPending}
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleApprovalDecision(approval.id, 'reject')}
                        disabled={approvalDecisionMutation.isPending}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </TabsContent>
  );
}
