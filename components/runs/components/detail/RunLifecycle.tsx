import { useState } from 'react';
import { Repeat2, ShieldAlert, CheckCircle2, XCircle } from 'lucide-react';
import type { RunSessionSummary, ExecutionWaitRecord } from '@/types/runtime';
import { readRunLifecycle, describeWaitKind } from '@/lib/runs/runLifecycle';
import { Badge } from '@/components/library/shadcn/badge';
import { Textarea } from '@/components/library/shadcn/textarea';
import { Button } from '@/components/library/shadcn/button';
import { formatDate } from './runValues';
import { formatTokenCount, formatCost } from './RunGovernance';
import type { NativeApprovalActivity } from './nativeApprovals';

function formatLifecycleReason(value: string) {
  return value.replace(/_/g, ' ');
}

export function PersistentRunLifecyclePanel({
  run,
  wait,
  resolving,
  onResolveWait,
}: {
  run: RunSessionSummary;
  wait: ExecutionWaitRecord | null;
  resolving: boolean;
  onResolveWait: (payload: Record<string, unknown>) => void;
}) {
  const { activeWait, persistentCycle } = readRunLifecycle(run.metadata);
  const [inputResponse, setInputResponse] = useState('');
  if (!activeWait && !persistentCycle) {
    return null;
  }

  const wakeAt = activeWait?.wakeAt ?? persistentCycle?.nextWakeAt ?? null;
  const currentCycle = persistentCycle?.cycleNumber;
  const nextCycle = persistentCycle?.nextCycleNumber;
  const summary = activeWait
    ? describeWaitKind(activeWait.kind)
    : persistentCycle?.guardReason
      ? `Paused by guard: ${formatLifecycleReason(persistentCycle.guardReason)}`
      : 'Persistent execution lifecycle';
  const requestPayload = wait?.request_payload ?? null;
  const checkpoint = wait?.checkpoint ?? null;
  const expectedWake = wait?.correlation_key
    ? `Event correlation: ${wait.correlation_key}`
    : wait?.wake_at
      ? `Timer due ${formatDate(wait.wake_at)}`
      : wait?.deadline_at
        ? `Deadline ${formatDate(wait.deadline_at)}`
        : wait?.kind === 'approval'
          ? 'An approval decision resolves this wait.'
          : wait?.kind === 'input'
            ? 'An operator response resolves this wait.'
            : null;

  return (
    <section
      aria-label="Persistent run lifecycle"
      className="border-y border-neutral-200 bg-neutral-50/70 px-4 py-4 dark:border-white/10 dark:bg-white/4"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-700 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200">
            <Repeat2 className="size-[1.05rem] stroke-[1.75]" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-neutral-950 dark:text-slate-100">
                {persistentCycle ? 'Persistent monitor' : 'Durable wait'}
              </h2>
              {persistentCycle?.phase ? (
                <Badge variant="outline" className="capitalize">
                  {formatLifecycleReason(persistentCycle.phase)}
                </Badge>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">{summary}</p>
          </div>
        </div>
        <dl className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-5">
          <div>
            <dt className="text-xs text-neutral-500 dark:text-slate-400">Current cycle</dt>
            <dd className="mt-1 font-medium text-neutral-900 dark:text-slate-100">
              {currentCycle ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-500 dark:text-slate-400">Next cycle</dt>
            <dd className="mt-1 font-medium text-neutral-900 dark:text-slate-100">
              {nextCycle ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-500 dark:text-slate-400">Next wake</dt>
            <dd className="mt-1 whitespace-nowrap font-medium text-neutral-900 dark:text-slate-100">
              {formatDate(wakeAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-500 dark:text-slate-400">Safety signals</dt>
            <dd className="mt-1 font-medium text-neutral-900 dark:text-slate-100">
              {persistentCycle
                ? `${persistentCycle.consecutiveFailures} failures · ${persistentCycle.noProgressCycles} repeated`
                : 'None'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-500 dark:text-slate-400">Cumulative budget</dt>
            <dd className="mt-1 font-medium text-neutral-900 dark:text-slate-100">
              {persistentCycle
                ? `${formatTokenCount(persistentCycle.usage.totalTokens)} tokens · ${formatCost(persistentCycle.usage.estimatedCost)}`
                : '—'}
            </dd>
            {persistentCycle ? (
              <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                {Math.round(persistentCycle.usage.runtimeSeconds)}s active runtime
              </p>
            ) : null}
          </div>
        </dl>
      </div>
      {persistentCycle?.lastError ? (
        <p className="mt-3 text-xs text-red-700 dark:text-red-200">
          Last cycle error: {persistentCycle.lastError}
        </p>
      ) : null}
      {wait ? (
        <div className="mt-4 grid gap-3 border-t border-neutral-200 pt-4 text-sm dark:border-white/10 lg:grid-cols-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-slate-400">
              Requested work
            </p>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-white p-3 text-xs dark:bg-slate-950">
              {JSON.stringify(requestPayload ?? {}, null, 2)}
            </pre>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-slate-400">
              Expected wake condition
            </p>
            <p className="mt-2 text-neutral-800 dark:text-slate-200">
              {expectedWake ?? 'Manual resolution'}
            </p>
            {wait.policy && Object.keys(wait.policy).length > 0 ? (
              <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap rounded-md bg-white p-3 text-xs dark:bg-slate-950">
                {JSON.stringify(wait.policy, null, 2)}
              </pre>
            ) : null}
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-slate-400">
              Persisted checkpoint
            </p>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-white p-3 text-xs dark:bg-slate-950">
              {JSON.stringify(checkpoint ?? {}, null, 2)}
            </pre>
          </div>
          {wait.kind === 'input' ? (
            <div className="lg:col-span-3">
              <Textarea
                aria-label="Wait response"
                value={inputResponse}
                onChange={(event) => setInputResponse(event.target.value)}
                placeholder="Provide the requested input"
              />
              <Button
                type="button"
                className="mt-2"
                disabled={resolving || !inputResponse.trim()}
                onClick={() => onResolveWait({ response: inputResponse.trim() })}
              >
                {resolving ? 'Submitting...' : 'Submit input and resume'}
              </Button>
            </div>
          ) : wait.kind === 'event' || wait.kind === 'sleep' ? (
            <div className="lg:col-span-3">
              <Button
                type="button"
                variant="outline"
                disabled={resolving}
                onClick={() => onResolveWait({ source: 'operator_wake_now' })}
              >
                {resolving ? 'Waking...' : 'Wake now'}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {persistentCycle?.history.length ? (
        <div className="mt-4 border-t border-neutral-200 pt-4 dark:border-white/10">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-slate-400">
            Recent cycle outcomes
          </p>
          <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {persistentCycle.history.map((item, index) => (
              <li
                key={`${item.cycleNumber ?? 'cycle'}-${index}`}
                className="rounded-md border p-3 dark:border-white/10"
              >
                <span className="font-medium">
                  Cycle {item.cycleNumber ?? '—'} · {formatLifecycleReason(item.status)}
                </span>
                <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                  {item.error ?? formatDate(item.completedAt)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function ActiveApprovalCheckpointPanel({
  approval,
  waitId,
  workerReleased,
  pending,
  onDecision,
  onReview,
}: {
  approval: NativeApprovalActivity | null;
  waitId?: string | null;
  workerReleased: boolean;
  pending: boolean;
  onDecision: (toolId: string, action: 'approve' | 'reject') => void;
  onReview: () => void;
}) {
  if (!approval) {
    return null;
  }

  return (
    <section
      aria-label="Approval checkpoint"
      className="border-y border-amber-200 bg-amber-50/70 px-4 py-4 dark:border-amber-500/30 dark:bg-amber-500/8"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-white text-amber-700 dark:border-amber-500/30 dark:bg-slate-950 dark:text-amber-200">
            <ShieldAlert className="size-[1.05rem] stroke-[1.75]" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-neutral-950 dark:text-slate-100">
                Approval required for {approval.toolName}
              </h2>
              <Badge variant="secondary">Checkpoint saved</Badge>
              <Badge variant="outline">
                {workerReleased ? 'Worker released' : 'Releasing worker'}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-neutral-700 dark:text-slate-300">
              The run is suspended before this tool call. A decision wakes the run and resumes from
              this checkpoint without replaying completed steps.
            </p>
            <p className="mt-2 truncate font-mono text-xs text-neutral-500 dark:text-slate-400">
              {approval.taskId ? `Task ${approval.taskId}` : 'Current task'}
              {waitId ? ` · Wait ${waitId}` : ''}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {approval.approvalRequestId ? (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() => onDecision(approval.toolId, 'approve')}
                disabled={pending}
              >
                <CheckCircle2 data-icon="inline-start" />
                Approve and resume
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onDecision(approval.toolId, 'reject')}
                disabled={pending}
              >
                <XCircle data-icon="inline-start" />
                Reject and resume
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={onReview}>
              Review approval
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
