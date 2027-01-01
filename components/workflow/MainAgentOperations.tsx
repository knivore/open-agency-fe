'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowUpRight, MessagesSquare, Moon, ShieldCheck } from 'lucide-react';
import { FormSection } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { LearningSuggestions } from '@/components/memory-app/LearningSuggestions';
import type { Propose } from './graph/AgentChangeRequest';
import { memoriesApi } from '@/lib/api/backend/memory';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import type { WorkflowMonitoringOperatorPayload } from '@/types/workflows';

function OperationsLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-1 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
      <ArrowUpRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

export function DailyReviewStatus({ ownerId, propose }: { ownerId: string; propose?: Propose }) {
  const review = useQuery({
    queryKey: [...queryKeys.backendMemories(), 'workspace-daily-review', ownerId, ''],
    queryFn: () => memoriesApi.workspaceDailyReview(),
    refetchInterval: 30_000,
    retry: false,
  });
  if (review.isError) return <p>Review history is unavailable.</p>;
  if (!review.data) return <p role="status">Checking your latest review…</p>;
  const { items, target_date: day } = review.data;
  if (!items.length) return <p>No review recorded for {day}.</p>;
  const sources = items.flatMap((item) => item.sources);
  const pending =
    sources.reduce((sum, source) => sum + source.pending_suggestions, 0) +
    items.reduce((sum, item) => sum + (item.goal_monitor?.pending_suggestions ?? 0), 0);
  const queued =
    items.some((item) => item.queued_conversations || item.goal_monitor?.pending) ||
    sources.some(
      (source) =>
        source.messages.pending ||
        source.workflows.pending ||
        source.standalone_workflows?.pending ||
        source.goal_monitor?.pending
    );
  const reviews = propose
    ? items
        .flatMap((item) => [
          ...item.sources.map((s) => ({
            id: s.summary_id,
            workspace: item.workspace_id,
            title: s.title || 'Conversation',
            count: s.pending_suggestions,
          })),
          ...(item.goal_monitor
            ? [
                {
                  id: item.goal_monitor.summary_id,
                  workspace: item.workspace_id,
                  title: 'Goal monitor',
                  count: item.goal_monitor.pending_suggestions,
                },
              ]
            : []),
        ])
        .filter((s) => s.count > 0)
    : [];
  return (
    <>
      <p className="font-medium text-foreground">
        {day} · {sources.length} {sources.length === 1 ? 'chat' : 'chats'} reviewed · {pending}{' '}
        pending {pending === 1 ? 'suggestion' : 'suggestions'}
        {items.some((item) => item.stopped) && ' · Review paused in a workspace'}
        {items.some((item) => item.running) && ' · Running'}
        {queued && ' · More to review'}
      </p>
      {reviews.map((review) => (
        <div className="rounded-xl border p-3 wrap-anywhere" key={review.id}>
          <h4 className="font-medium text-foreground">
            {review.title} · {review.count} pending
          </h4>
          <LearningSuggestions
            memoryId={review.id}
            onPropose={(candidate) =>
              propose?.({
                kind:
                  candidate.kind === 'skill'
                    ? 'Skill'
                    : candidate.kind === 'instruction'
                      ? 'Agent'
                      : 'Code',
                name: 'Learning suggestion ' + candidate.id,
                workspace: review.workspace,
                goal: candidate.proposed_change,
                test: candidate.validation,
              })
            }
          />
        </div>
      ))}
    </>
  );
}

export function MonitoringCoverage({ propose }: { propose?: Propose } = {}) {
  // Use the signed-in user's workflow list. Never infer workspace-wide coverage
  // from a single workflow's self-monitoring checkbox.
  const workflows = useQuery({
    queryKey: queryKeys.backendWorkflowList(),
    queryFn: () => workflowsApi.listWorkflows(),
    refetchInterval: 30_000,
    retry: false,
  });
  if (workflows.isError) return <p>Workflow coverage is unavailable.</p>;
  if (!workflows.data) return <p role="status">Checking workflow coverage…</p>;
  const visible = workflows.data.items;
  const primary = visible.find(({ monitoring }) => monitoring?.is_main_agent_default_workflow);
  const check = primary?.monitoring?.main_agent_runtime?.last_monitor_check;
  const eligible = visible.filter(({ monitoring }) => monitoring?.monitor_eligible);
  const supervised = eligible.filter(
    ({ monitoring }) => monitoring?.controls.supervise_subagents !== false
  );
  return (
    <>
      <p className="font-medium text-foreground">
        {eligible.length} of {visible.length} visible workflows eligible · {supervised.length} with
        subagent supervision
        <span className="block">
          {check ? (
            <>
              {check.ok ? 'Last check succeeded' : 'Last check failed'} ·{' '}
              <time dateTime={check.at}>{formatRunDateTime(check.at)}</time>
            </>
          ) : (
            'No recent check recorded.'
          )}
        </span>
      </p>
      {propose &&
        visible.map((workflow) => {
          const policy = workflow.monitoring;
          const controls = policy?.controls;
          return (
            <details className="rounded-xl border px-3 wrap-anywhere" key={workflow.id}>
              <summary className="cursor-pointer py-3 font-medium text-foreground">
                {workflow.name}
                <span className="block text-xs text-muted-foreground">
                  {policy?.monitor_eligible
                    ? 'Eligible'
                    : policy?.status_label || 'Coverage unconfirmed'}
                </span>
              </summary>
              {policy?.reason && <p>{policy.reason}</p>}
              {controls && (
                <>
                  <p>Monitoring level · {policy?.level}</p>
                  <p>Agent supervision · {controls.supervise_subagents === false ? 'Off' : 'On'}</p>
                  <p>Excluded steps · {controls.excluded_task_ids?.join(', ') || 'None'}</p>
                  <p>Excluded agents · {controls.excluded_subagent_ids?.join(', ') || 'None'}</p>
                  <p>
                    Improvement proposals ·{' '}
                    {controls.allow_improvement_proposals ? 'Allowed' : 'Off'}
                  </p>
                  <p>
                    Evaluation agent · {controls.allow_evaluation_agent_review ? 'Allowed' : 'Off'}
                  </p>
                </>
              )}
              <div className="flex flex-wrap items-center justify-between">
                <OperationsLink
                  href={'/workflows/' + encodeURIComponent(workflow.id)}
                  label="Inspect graph"
                />
                {policy?.mutable_by_main_agent && controls?.allow_improvement_proposals && (
                  <Button
                    type="button"
                    variant="link"
                    className="px-0"
                    onClick={() =>
                      propose({ kind: 'Workflow', name: workflow.name + ' (' + workflow.id + ')' })
                    }
                  >
                    Propose change
                  </Button>
                )}
              </div>
            </details>
          );
        })}
    </>
  );
}

export default function MainAgentOperations({
  monitoring,
  isEditing,
}: {
  monitoring: WorkflowMonitoringOperatorPayload;
  isEditing: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { data: session } = useSession();
  const ownerId = session?.user?.id;
  const runtime = monitoring.main_agent_runtime;
  return (
    <FormSection
      advanced
      title="How the Main Agent works"
      icon={<ShieldCheck aria-hidden="true" className="size-4" />}
      advancedLabel={expanded ? 'Hide details' : 'View activity'}
      description={
        isEditing
          ? 'Edits are saved automatically. Monitoring and nightly learning have separate controls.'
          : 'Chat context, workflow monitoring and daily learning run independently of the graph below.'
      }
      onOpenChange={setExpanded}
      contentClassName="grid gap-5 text-sm leading-6 text-muted-foreground lg:grid-cols-3 lg:gap-6"
    >
      <div className="min-w-0 space-y-2">
        <h3 className="flex items-center gap-2 font-semibold text-foreground">
          <MessagesSquare aria-hidden="true" className="size-4" /> Conversation context
        </h3>
        <p>
          Continue by voice or text in the same chat. The Main Agent can ask you to confirm a likely
          detail before using a tool. Required approvals still apply.
        </p>
        {runtime &&
          (runtime.automatic_context ? (
            <p>
              Older turns are summarized after {runtime.history_message_threshold} messages
              {runtime.history_token_threshold > 0 && ' or sooner when space runs low'}. The
              transcript stays available. Start a new chat for a separate task.
            </p>
          ) : (
            <p>Automatic chat summaries are off.</p>
          ))}
        <OperationsLink href="/agents" label="Agent capabilities" />
      </div>
      <div className="min-w-0 space-y-2">
        <h3 className="flex items-center gap-2 font-semibold text-foreground">
          <Activity aria-hidden="true" className="size-4" /> Workflow monitoring
        </h3>
        {runtime?.monitor_enabled ? (
          <>
            <p>
              Checks active and recently finished runs every {runtime.monitor_interval_seconds}{' '}
              seconds. Each workflow controls which tasks and subagents it includes. The
              Capabilities graph shows independent agent health and self-review separately.
            </p>
            {expanded && <MonitoringCoverage />}
            <p>
              Full supervision of this workflow is{' '}
              {monitoring.enabled && monitoring.controls.allow_self_monitoring ? 'on' : 'off'}.
              Workflow reviews are {runtime.workflow_review_enabled ? 'enabled' : 'off'}.
            </p>
          </>
        ) : (
          <p>{runtime ? 'The background monitor is off.' : 'Monitor settings are unavailable.'}</p>
        )}
        <OperationsLink href="/operations/main-agent-monitor" label="Findings and approvals" />
      </div>
      <div className="min-w-0 space-y-2">
        <h3 className="flex items-center gap-2 font-semibold text-foreground">
          <Moon aria-hidden="true" className="size-4" /> Daily learning
        </h3>
        {runtime?.daily_learning_enabled ? (
          <>
            <p>
              Scheduled from {runtime.review_time} ({runtime.timezone}). During idle time, reviews
              the past {runtime.lookback_days} {runtime.lookback_days === 1 ? 'day' : 'days'} and
              proposes lessons for your approval.
            </p>
            {expanded && ownerId && <DailyReviewStatus ownerId={ownerId} />}
          </>
        ) : (
          <p>
            {!runtime
              ? 'Review settings are unavailable.'
              : runtime.daily_summary_enabled
                ? 'Daily summaries are on. Learning suggestions are off.'
                : 'Daily review is off.'}
          </p>
        )}
        <OperationsLink href="/operations/memory" label="Review suggestions" />
      </div>
    </FormSection>
  );
}
