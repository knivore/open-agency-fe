import type { ExecutionEventRecord } from '@/types/runtime';
import { isRecord } from '@/lib/utils';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/library/shadcn/table';
import { RUN_GOVERNANCE_EVENT_TYPES } from '@/components/runs/hooks/useRunDetailData';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { ErrorAlert } from '@/components/agent-app/StatePanels';
import { Badge } from '@/components/library/shadcn/badge';
import { numberValue, stringValue, formatDate, governanceEventLabel } from './runValues';
import {
  modelFallbackFromEvent,
  modelFallbackLabel,
  type ModelFallbackRecord,
  usageBreakdownEntries,
  modelFallbackEntries,
} from './modelUsage';
import type { RunDetailData } from './runView';

export function formatTokenCount(value: unknown) {
  const count = numberValue(value);
  return count == null ? '—' : Math.round(count).toLocaleString('en-SG');
}

export function formatCost(value: unknown, currency?: unknown) {
  const amount = numberValue(value);
  if (amount == null) {
    return '—';
  }
  const currencyCode = typeof currency === 'string' && currency.trim() ? currency : 'USD';
  return new Intl.NumberFormat('en-SG', {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: amount < 0.01 ? 6 : 4,
  }).format(amount);
}

function contextBadgeVariant(status: unknown) {
  if (status === 'overflow' || status === 'critical') {
    return 'failed' as const;
  }
  if (status === 'warning') {
    return 'secondary' as const;
  }
  if (status === 'normal') {
    return 'successful' as const;
  }
  return 'outline' as const;
}

function governanceEventSummary(event: ExecutionEventRecord) {
  const payload = isRecord(event.payload) ? event.payload : {};
  const metrics = isRecord(event.metrics) ? event.metrics : {};
  const totalTokens = payload.total_tokens ?? metrics.total_tokens;
  const status = payload.status ?? event.status;
  const action = payload.action ?? payload.recommended_action;

  if (event.event_type === 'model.fallback.used') {
    const fallback = modelFallbackFromEvent(event);
    return fallback
      ? `Switched to ${modelFallbackLabel(fallback.fallbackProvider, fallback.fallbackModel)} after ${modelFallbackLabel(fallback.primaryProvider, fallback.primaryModel)} failed.`
      : 'Model fallback switched to a backup model.';
  }
  if (event.event_type === 'model.fallback.failed') {
    const attempts = Array.isArray(payload.attempts) ? payload.attempts.length : 0;
    return `${attempts} fallback attempt${attempts === 1 ? '' : 's'} failed. ${stringValue(payload.error) ?? ''}`.trim();
  }

  if (event.event_type === 'token.usage.recorded') {
    const fallback = modelFallbackFromEvent(event);
    if (fallback) {
      return `Switched to ${modelFallbackLabel(fallback.fallbackProvider, fallback.fallbackModel)} after ${modelFallbackLabel(fallback.primaryProvider, fallback.primaryModel)} failed.`;
    }
    return `Total tokens ${formatTokenCount(totalTokens)}`;
  }
  if (event.event_type === 'token.budget.warning' || event.event_type === 'token.budget.exceeded') {
    return `${stringValue(payload.scope) ?? 'run'} used ${formatTokenCount(payload.used_tokens)} / ${formatTokenCount(payload.budget_tokens)} tokens`;
  }
  if (event.event_type === 'context.health.recorded') {
    return `${stringValue(status) ?? 'unknown'} · ${formatTokenCount(payload.estimated_total_context_tokens)} / ${formatTokenCount(payload.context_window)} tokens`;
  }
  if (event.event_type === 'context.compaction.completed') {
    return `Saved ${formatTokenCount(payload.estimated_tokens_saved)} tokens`;
  }
  if (event.event_type === 'context.compaction.failed') {
    return stringValue(payload.error) ?? stringValue(payload.reason) ?? 'Compaction failed';
  }
  if (
    event.event_type === 'supervisor.steering.requested' ||
    event.event_type === 'supervisor.steering.applied'
  ) {
    return stringValue(action) ?? stringValue(payload.reason) ?? 'Supervisor steering event';
  }
  return stringValue(payload.message) ?? stringValue(status) ?? 'Recorded by runtime governance';
}

function RuntimeUsageBreakdown({
  title,
  emptyLabel,
  entries,
}: {
  title: string;
  emptyLabel: string;
  entries: Array<{ label: string; bucket: Record<string, unknown> }>;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 dark:border-white/10 dark:bg-[rgba(9,15,27,0.82)]">
      <div className="border-b border-neutral-200 px-4 py-3 dark:border-white/10">
        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{title}</p>
      </div>
      {entries.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="text-right">Prompt</TableHead>
              <TableHead className="text-right">Completion</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Cost</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map(({ label, bucket }) => (
              <TableRow key={label}>
                <TableCell className="max-w-3xs truncate font-medium text-neutral-900 dark:text-neutral-100">
                  {label}
                </TableCell>
                <TableCell className="text-right">
                  {formatTokenCount(bucket.prompt_tokens)}
                </TableCell>
                <TableCell className="text-right">
                  {formatTokenCount(bucket.completion_tokens)}
                </TableCell>
                <TableCell className="text-right">
                  {formatTokenCount(bucket.total_tokens)}
                </TableCell>
                <TableCell className="text-right">
                  {formatCost(bucket.estimated_cost, bucket.currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="px-4 py-3 text-sm text-neutral-500 dark:text-neutral-400">{emptyLabel}</p>
      )}
    </div>
  );
}

function ModelFallbackBreakdown({ entries }: { entries: ModelFallbackRecord[] }) {
  return (
    <div className="rounded-lg border border-neutral-200 dark:border-white/10 dark:bg-[rgba(9,15,27,0.82)]">
      <div className="border-b border-neutral-200 px-4 py-3 dark:border-white/10">
        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
          Model Fallbacks
        </p>
      </div>
      {entries.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Primary</TableHead>
              <TableHead>Fallback</TableHead>
              <TableHead>Agent</TableHead>
              <TableHead>Task</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((entry, index) => (
              <TableRow key={`${entry.eventId ?? entry.modelRequestId ?? 'fallback'}-${index}`}>
                <TableCell className="max-w-[14rem] truncate font-medium text-neutral-900 dark:text-neutral-100">
                  {modelFallbackLabel(entry.primaryProvider, entry.primaryModel)}
                </TableCell>
                <TableCell className="max-w-[14rem] truncate">
                  {modelFallbackLabel(entry.fallbackProvider, entry.fallbackModel)}
                </TableCell>
                <TableCell>{entry.agentId ?? '—'}</TableCell>
                <TableCell>{entry.taskId ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="px-4 py-3 text-sm text-neutral-500 dark:text-neutral-400">
          No model fallback switches recorded.
        </p>
      )}
    </div>
  );
}

export function RunGovernance({
  data,
}: {
  data: Pick<RunDetailData, 'usageQuery' | 'contextUsageQuery' | 'governanceEventsQuery'>;
}) {
  const { usageQuery, contextUsageQuery, governanceEventsQuery } = data;
  const governanceEvents = (governanceEventsQuery.data?.items ?? []).filter((event) =>
    RUN_GOVERNANCE_EVENT_TYPES.includes(event.event_type)
  );
  const tokenUsage = isRecord(usageQuery.data?.token_usage) ? usageQuery.data.token_usage : {};
  const totalTokenUsage = isRecord(tokenUsage.total) ? tokenUsage.total : {};
  const agentUsageEntries = usageBreakdownEntries(tokenUsage.by_agent);
  const taskUsageEntries = usageBreakdownEntries(tokenUsage.by_task);
  const modelUsageEntries = usageBreakdownEntries(tokenUsage.by_model);
  const modelFallbacks = modelFallbackEntries(tokenUsage, governanceEvents);
  const fallbackCount =
    numberValue(tokenUsage.fallback_count) ??
    numberValue(totalTokenUsage.fallback_count) ??
    modelFallbacks.length;
  const latestModelFallback = modelFallbacks[modelFallbacks.length - 1] ?? null;
  const budgetWarnings = usageQuery.data?.budget_warnings ?? [];
  const latestBudgetWarning = budgetWarnings[budgetWarnings.length - 1] ?? null;
  const latestContextHealth = isRecord(contextUsageQuery.data?.latest_context_health)
    ? contextUsageQuery.data.latest_context_health
    : {};
  const latestCompaction = isRecord(contextUsageQuery.data?.latest_compaction)
    ? contextUsageQuery.data.latest_compaction
    : {};
  const compactionRecords = contextUsageQuery.data?.compaction_records ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Runtime Governance</CardTitle>
        <CardDescription>
          Token usage, context health, and compaction state for this run.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {usageQuery.isError || contextUsageQuery.isError ? (
          <ErrorAlert
            title="Failed to load runtime governance"
            message={
              usageQuery.error?.message ??
              contextUsageQuery.error?.message ??
              'Runtime governance could not be loaded.'
            }
            onRetry={() => {
              void usageQuery.refetch();
              void contextUsageQuery.refetch();
            }}
          />
        ) : null}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Total Tokens
            </p>
            <p className="mt-2 text-2xl font-semibold text-neutral-950 dark:text-neutral-50">
              {usageQuery.isLoading ? 'Loading...' : formatTokenCount(totalTokenUsage.total_tokens)}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Prompt {formatTokenCount(totalTokenUsage.prompt_tokens)} · Completion{' '}
              {formatTokenCount(totalTokenUsage.completion_tokens)}
            </p>
          </div>
          <div className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Estimated Cost
            </p>
            <p className="mt-2 text-2xl font-semibold text-neutral-950 dark:text-neutral-50">
              {usageQuery.isLoading
                ? 'Loading...'
                : formatCost(totalTokenUsage.estimated_cost, totalTokenUsage.currency)}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Updated {formatDate(usageQuery.data?.updated_at)}
            </p>
          </div>
          <div className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Context Health
            </p>
            <div className="mt-2">
              <Badge variant={contextBadgeVariant(latestContextHealth.status)}>
                {typeof latestContextHealth.status === 'string'
                  ? latestContextHealth.status
                  : contextUsageQuery.isLoading
                    ? 'loading'
                    : 'unknown'}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
              {formatTokenCount(latestContextHealth.estimated_total_context_tokens)} /{' '}
              {formatTokenCount(latestContextHealth.context_window)} tokens
            </p>
          </div>
          <div className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Compaction</p>
            <div className="mt-2">
              <Badge variant={latestCompaction.compacted ? 'default' : 'outline'}>
                {latestCompaction.compacted ? 'Compacted' : 'Not compacted'}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
              {compactionRecords.length} records · Saved{' '}
              {formatTokenCount(latestCompaction.estimated_tokens_saved)} tokens
            </p>
          </div>
          <div className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Model Fallbacks
            </p>
            <p className="mt-2 text-2xl font-semibold text-neutral-950 dark:text-neutral-50">
              {usageQuery.isLoading ? 'Loading...' : formatTokenCount(fallbackCount)}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {latestModelFallback
                ? `${modelFallbackLabel(latestModelFallback.primaryProvider, latestModelFallback.primaryModel)} -> ${modelFallbackLabel(latestModelFallback.fallbackProvider, latestModelFallback.fallbackModel)}`
                : 'No switches recorded'}
            </p>
          </div>
        </div>
        {latestBudgetWarning ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-100">
            Budget warning: {stringValue(latestBudgetWarning.scope) ?? 'run'} used{' '}
            {formatTokenCount(latestBudgetWarning.used_tokens)} /{' '}
            {formatTokenCount(latestBudgetWarning.budget_tokens)} tokens.
          </div>
        ) : null}
        <div className="grid gap-4 xl:grid-cols-3">
          <RuntimeUsageBreakdown
            title="Agent Usage"
            emptyLabel="No per-agent token usage recorded."
            entries={agentUsageEntries}
          />
          <RuntimeUsageBreakdown
            title="Task Usage"
            emptyLabel="No per-task token usage recorded."
            entries={taskUsageEntries}
          />
          <RuntimeUsageBreakdown
            title="Model Usage"
            emptyLabel="No per-model token usage recorded."
            entries={modelUsageEntries}
          />
        </div>
        <ModelFallbackBreakdown entries={modelFallbacks} />
        <div className="rounded-lg border border-neutral-200 dark:border-white/10 dark:bg-[rgba(9,15,27,0.82)]">
          <div className="border-b border-neutral-200 px-4 py-3 dark:border-white/10">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Budget Warning History
            </p>
          </div>
          {budgetWarnings.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Scope</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Used</TableHead>
                  <TableHead className="text-right">Budget</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {budgetWarnings.map((warning, index) => (
                  <TableRow key={`${stringValue(warning.scope) ?? 'scope'}-${index}`}>
                    <TableCell>{stringValue(warning.scope) ?? 'run'}</TableCell>
                    <TableCell>{stringValue(warning.status) ?? 'warning'}</TableCell>
                    <TableCell className="text-right">
                      {formatTokenCount(warning.used_tokens)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatTokenCount(warning.budget_tokens)}
                    </TableCell>
                    <TableCell>{stringValue(warning.action) ?? 'warn_only'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="px-4 py-3 text-sm text-neutral-500 dark:text-neutral-400">
              No token budget warnings have been recorded.
            </p>
          )}
        </div>
        <div className="rounded-lg border border-neutral-200 dark:border-white/10 dark:bg-[rgba(9,15,27,0.82)]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-white/10">
            <div>
              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                Governance Event Timeline
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Loaded from filtered execution events for token, context, compaction, and steering
                signals.
              </p>
            </div>
            <Badge variant="outline">{governanceEvents.length} events</Badge>
          </div>
          {governanceEventsQuery.isError ? (
            <ErrorAlert
              title="Failed to load governance events"
              message={governanceEventsQuery.error.message}
              onRetry={() => governanceEventsQuery.refetch()}
            />
          ) : governanceEvents.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event</TableHead>
                  <TableHead>Summary</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead>Task</TableHead>
                  <TableHead className="text-right">Sequence</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {governanceEvents.map((event) => (
                  <TableRow key={event.id}>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="font-medium text-neutral-900 dark:text-neutral-100">
                          {governanceEventLabel(event.event_type)}
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400">
                          {formatDate(event.timestamp)}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>{governanceEventSummary(event)}</TableCell>
                    <TableCell>{event.agent_id ?? '—'}</TableCell>
                    <TableCell>{event.task_id ?? '—'}</TableCell>
                    <TableCell className="text-right">{event.sequence}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="px-4 py-3 text-sm text-neutral-500 dark:text-neutral-400">
              No governance events have been recorded.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
