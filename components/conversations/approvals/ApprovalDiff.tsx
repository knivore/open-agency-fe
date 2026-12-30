import { type ReactNode, useState, useId } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import type { ApprovalRequest } from '@/types/conversations';
import { Button } from '@/components/library/shadcn/button';
import { workflowField, workflowMetric } from './approvalDetails';
import {
  diffChangeSummary,
  buildObjectDiffRows,
  workflowDefinitionForDiff,
  approvalDiffRows,
} from './diff';
import { DetailDataBlock } from '../chat/DataBlock';

export function WorkflowReviewDiff({
  currentWorkflow,
  proposedWorkflow,
  isUpdate,
}: {
  currentWorkflow: Record<string, unknown> | null;
  proposedWorkflow: Record<string, unknown> | null;
  isUpdate: boolean;
}) {
  if (!proposedWorkflow) {
    return null;
  }

  const rows = [
    {
      label: 'Name',
      current: workflowField(currentWorkflow, 'name'),
      proposed: workflowField(proposedWorkflow, 'name'),
    },
    {
      label: 'Description',
      current: workflowField(currentWorkflow, 'description'),
      proposed: workflowField(proposedWorkflow, 'description'),
    },
    {
      label: 'Entrypoint',
      current: workflowField(currentWorkflow, 'entrypoint'),
      proposed: workflowField(proposedWorkflow, 'entrypoint'),
    },
    {
      label: 'Runtime',
      current: workflowField(currentWorkflow, 'default_runtime_adapter_id'),
      proposed: workflowField(proposedWorkflow, 'default_runtime_adapter_id'),
    },
    {
      label: 'Agents',
      current: workflowMetric(currentWorkflow, 'agent_definitions'),
      proposed: workflowMetric(proposedWorkflow, 'agent_definitions'),
    },
    {
      label: 'Tasks',
      current: workflowMetric(currentWorkflow, 'task_definitions'),
      proposed: workflowMetric(proposedWorkflow, 'task_definitions'),
    },
    {
      label: 'Tools',
      current: workflowMetric(currentWorkflow, 'tool_definitions'),
      proposed: workflowMetric(proposedWorkflow, 'tool_definitions'),
    },
  ].filter((row) => !isUpdate || String(row.current) !== String(row.proposed));

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-violet-400/20 dark:bg-[linear-gradient(180deg,rgba(30,24,56,0.52)_0%,rgba(18,23,40,0.92)_100%)]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-violet-100">
        {isUpdate ? 'Changed workflow fields' : 'Proposed workflow contents'}
      </p>
      {rows.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-130 text-left text-xs">
            <thead className="text-slate-500 dark:text-violet-100/85">
              <tr>
                <th className="w-32 py-2 font-medium">{isUpdate ? 'Where' : 'Field'}</th>
                <th className="py-2 font-medium">{isUpdate ? 'Change' : 'Proposed'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-white/10 dark:text-slate-100">
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 pr-3 font-medium text-slate-600 dark:text-violet-100/90">
                    {row.label}
                  </td>
                  <td className="py-2 pr-3 text-slate-900 dark:text-slate-100">
                    {isUpdate ? diffChangeSummary(row.current, row.proposed) : row.proposed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-500 dark:text-violet-100/75">
          No high-level workflow fields changed.
        </p>
      )}
    </div>
  );
}

export function WorkflowDetailedDiff({
  currentWorkflow,
  proposedWorkflow,
  isUpdate,
}: {
  currentWorkflow: Record<string, unknown> | null;
  proposedWorkflow: Record<string, unknown> | null;
  isUpdate: boolean;
}) {
  if (!proposedWorkflow) {
    return null;
  }

  const rows =
    isUpdate && currentWorkflow
      ? buildObjectDiffRows(
          workflowDefinitionForDiff(currentWorkflow),
          workflowDefinitionForDiff(proposedWorkflow)
        )
      : [];

  return (
    <details className="mt-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-violet-400/20 dark:bg-[linear-gradient(180deg,rgba(24,22,46,0.6)_0%,rgba(13,18,33,0.96)_100%)]">
      <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-600 dark:text-violet-100">
        Detailed Generated Diff
      </summary>
      {isUpdate ? (
        rows.length > 0 ? (
          <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-slate-100 dark:border-white/10">
            <table className="w-full min-w-160 text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 dark:bg-white/5 dark:text-violet-100/85">
                <tr>
                  <th className="w-56 px-3 py-2 font-medium">Path</th>
                  <th className="px-3 py-2 font-medium">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-white/10 dark:text-slate-100">
                {rows.map((row) => (
                  <tr key={row.path}>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-violet-100/90">
                      {row.path}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <pre className="max-w-xl whitespace-pre-wrap wrap-break-word font-medium text-slate-900 dark:text-slate-100">
                        {diffChangeSummary(row.current, row.proposed)}
                      </pre>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500 dark:text-violet-100/75">
            No field-level changes were detected.
          </p>
        )
      ) : (
        <p className="mt-3 text-xs text-slate-500 dark:text-violet-100/75">
          This is a new workflow proposal. Inspect the full proposed payload below before approval.
        </p>
      )}
    </details>
  );
}

export function ApprovalDiffTable({ approval }: { approval: ApprovalRequest }) {
  const rows = approvalDiffRows(approval).slice(0, 12);
  if (rows.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-950/70">
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
        Proposed diff
      </div>
      <div className="divide-y divide-slate-100 dark:divide-white/10">
        {rows.map((row) => (
          <div
            key={row.path}
            className="grid gap-2 px-3 py-2 text-xs md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]"
          >
            <div className="font-medium text-slate-700 dark:text-slate-200">{row.path}</div>
            <pre className="min-w-0 whitespace-pre-wrap wrap-break-word text-slate-900 dark:text-slate-50">
              {diffChangeSummary(row.current, row.proposed)}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ApprovalInspectionPanel({ approval }: { approval: ApprovalRequest }) {
  const hasMetadata = approval.metadata && Object.keys(approval.metadata).length > 0;
  const hasPayload = approval.proposed_payload && Object.keys(approval.proposed_payload).length > 0;

  if (!hasPayload && !hasMetadata) {
    return null;
  }

  return (
    <div className="mt-3 space-y-3">
      <DetailDataBlock title="Full Proposed Payload" value={approval.proposed_payload} />
      <DetailDataBlock title="Approval Metadata" value={approval.metadata} />
    </div>
  );
}

export function ApprovalInnerWorkings({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const contentId = useId();

  return (
    <section className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-950/70">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-200">
            {title}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-100/75">{description}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={isOpen}
          aria-controls={contentId}
          onClick={() => setIsOpen((current) => !current)}
        >
          {isOpen ? (
            <>
              <ChevronUp className="mr-2 h-4 w-4" />
              Hide details
            </>
          ) : (
            <>
              <ChevronDown className="mr-2 h-4 w-4" />
              Show details
            </>
          )}
        </Button>
      </div>
      {isOpen ? (
        <div
          id={contentId}
          data-testid={`${title.toLowerCase().replace(/\s+/g, '-')}-content`}
          className="max-h-[min(48vh,30rem)] space-y-3 overflow-y-auto p-3 pr-2"
        >
          {children}
        </div>
      ) : null}
    </section>
  );
}
