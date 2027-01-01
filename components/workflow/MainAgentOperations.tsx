'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowUpRight, MessagesSquare, Moon, ShieldCheck } from 'lucide-react';
import { FormSection } from '@/components/app-shell/FormSection';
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

export function DailyReviewStatus({ ownerId }: { ownerId: string }) {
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
  return (
    <p className="font-medium text-foreground">
      {day} · {sources.length} {sources.length === 1 ? 'chat' : 'chats'} reviewed · {pending}{' '}
      pending {pending === 1 ? 'suggestion' : 'suggestions'}
      {items.some((item) => item.stopped) && ' · Review paused in a workspace'}
      {items.some((item) => item.running) && ' · Running'}
      {queued && ' · More to review'}
    </p>
  );
}

export function MonitoringCoverage() {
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
