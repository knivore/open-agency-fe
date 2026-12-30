import { useId, useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import type { ApprovalRequest } from '@/types/conversations';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import { approvalPayloadHighlights } from './approvalDetails';
import { approvalBadgeVariant, approvalLabel } from '../chat/conversationLabels';
import { ApprovalSourceBadge } from './ApprovalSourceBadge';
import { DataBlock } from '../chat/DataBlock';
import { ApprovalDiffTable, ApprovalInspectionPanel } from './ApprovalDiff';
import { ApprovalActions } from './ApprovalCards';

export function PendingApprovalsPanel({
  approvals,
  mainAgentName,
  isPending,
  isPopup,
  voiceFirst = false,
  onDecision,
}: {
  approvals: ApprovalRequest[];
  mainAgentName: string;
  isPending: boolean;
  isPopup: boolean;
  voiceFirst?: boolean;
  onDecision: (approvalRequestId: string, action: 'approve' | 'reject') => Promise<void> | void;
}) {
  const approvalsListId = useId();
  const [isExpanded, setIsExpanded] = useState(true);
  const pendingApprovals = approvals
    .filter((approval) => approval.status === 'pending')
    .sort(
      (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime()
    );

  if (pendingApprovals.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Pending approvals"
      className={
        voiceFirst
          ? 'mx-auto my-4 w-[calc(100%-2rem)] max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3'
          : isPopup
            ? 'border-b border-amber-200 bg-amber-50 px-4 py-3'
            : 'border-b border-amber-200 bg-amber-50 px-6 py-4'
      }
    >
      <div className="mx-auto flex max-w-4xl min-h-0 flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-700">
              Pending approvals
            </p>
            <p className="mt-1 text-sm text-amber-900">
              {mainAgentName} is waiting for a human decision before applying these actions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{pendingApprovals.length} pending</Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={isExpanded}
              aria-controls={approvalsListId}
              onClick={() => setIsExpanded((current) => !current)}
            >
              {isExpanded ? (
                <>
                  <ChevronUp className="mr-2 h-4 w-4" />
                  Collapse approvals
                </>
              ) : (
                <>
                  <ChevronDown className="mr-2 h-4 w-4" />
                  Expand approvals
                </>
              )}
            </Button>
          </div>
        </div>

        {isExpanded ? (
          <div
            id={approvalsListId}
            data-testid="pending-approvals-list"
            className={
              isPopup
                ? 'max-h-[min(36vh,22rem)] overflow-y-auto pr-1'
                : 'max-h-[min(44vh,28rem)] overflow-y-auto pr-1'
            }
          >
            <div className="grid gap-3">
              {pendingApprovals.map((approval) => {
                const highlights = approvalPayloadHighlights(approval);
                return (
                  <article
                    key={approval.id}
                    className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-slate-900">{approval.summary}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {approval.approval_type.replace(/_/g, ' ')} · {approval.target_type}
                          {approval.target_id ? ` · ${approval.target_id}` : ''}
                        </p>
                      </div>
                      <Badge variant={approvalBadgeVariant(approval)}>
                        {approvalLabel(approval)}
                      </Badge>
                    </div>
                    <ApprovalSourceBadge approval={approval} />

                    {approval.diff_summary ? (
                      <div className="mt-3">
                        <DataBlock title="Proposed Change Summary" value={approval.diff_summary} />
                      </div>
                    ) : null}
                    <ApprovalDiffTable approval={approval} />
                    {highlights.length > 0 ? (
                      <dl className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2">
                        {highlights.map((item) => (
                          <div key={`${approval.id}-${item.label}`}>
                            <dt className="font-semibold uppercase tracking-[0.12em] text-slate-500">
                              {item.label}
                            </dt>
                            <dd className="mt-1 wrap-break-word text-slate-800">{item.value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}

                    <ApprovalInspectionPanel approval={approval} />
                    <ApprovalActions
                      approval={approval}
                      isPending={isPending}
                      onDecision={onDecision}
                    />
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-sm text-amber-900/80">
            {pendingApprovals.length} pending approval
            {pendingApprovals.length === 1 ? '' : 's'} hidden. Expand to review and act on them.
          </p>
        )}
      </div>
    </section>
  );
}
