import { cn } from '@/lib/utils';
import type { GraphRuntimeEventRendererProps } from '@/modules/react-flow-graph/GraphCanvas';
import type { GraphDocument } from '@/modules/react-flow-graph/types';
import type { WorkflowGraphRunSummary } from './runtimeEvidence';
import { runtimePayloadSummary, runtimePayloadDirection } from './runtimePayload';
import { graphRuntimeTargetLabel, runtimeEventTypeLabel } from './nodeDetails';
import {
  runtimeEventSequence,
  runtimeRunId,
  runtimeRunDateTime,
  runtimeEventIsProjection,
  shortRuntimeRunId,
} from './runtimeValues';
import { runtimeEventStatusClassName } from './runtimeStatus';

export function WorkflowGraphRunSummaryStrip({ summary }: { summary: WorkflowGraphRunSummary }) {
  type SummaryItem = {
    key: string;
    label: string;
    value: number | string;
    className: string;
  };
  const summaryItems: Array<SummaryItem | null> = [
    {
      key: 'completed',
      label: 'completed',
      value: summary.completedTaskCount,
      className:
        'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-300/30 dark:bg-emerald-500/12 dark:text-emerald-100',
    },
    {
      key: 'failed',
      label: 'failed',
      value: summary.failedTaskCount,
      className:
        'border-red-200 bg-red-50 text-red-800 dark:border-red-300/30 dark:bg-red-500/12 dark:text-red-100',
    },
    {
      key: 'outputs',
      label: summary.outputCount === 1 ? 'output' : 'outputs',
      value: summary.outputCount,
      className:
        'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-300/30 dark:bg-sky-500/12 dark:text-sky-100',
    },
    {
      key: 'artifacts',
      label: summary.artifactCount === 1 ? 'artifact' : 'artifacts',
      value: summary.artifactCount,
      className:
        'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-300/30 dark:bg-violet-500/12 dark:text-violet-100',
    },
    summary.tokenLabel
      ? {
          key: 'tokens',
          label: 'tok',
          value: summary.tokenLabel,
          className:
            'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-300/30 dark:bg-blue-500/12 dark:text-blue-100',
        }
      : null,
    summary.durationLabel
      ? {
          key: 'duration',
          label: '',
          value: summary.durationLabel,
          className:
            'border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-white/10 dark:bg-white/6 dark:text-slate-200',
        }
      : null,
    {
      key: 'next',
      label: '',
      value:
        summary.followUpActions.length > 0
          ? `Next ${summary.followUpActions.join(', ')}`
          : 'Next No follow-up',
      className:
        'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-300/30 dark:bg-amber-500/12 dark:text-amber-100',
    },
  ];
  const items = summaryItems.filter((item): item is SummaryItem => item !== null);

  return (
    <div
      aria-label="Run summary"
      className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px]"
    >
      <span className="shrink-0 font-semibold uppercase tracking-[0.12em] text-neutral-500 dark:text-slate-400">
        Run summary
      </span>
      {items.map((item) => (
        <span
          key={item.key}
          className={cn(
            'inline-flex h-7 items-center rounded-full border px-2 font-medium',
            item.className
          )}
        >
          {item.value}
          {item.label ? ` ${item.label}` : null}
        </span>
      ))}
    </div>
  );
}

export function WorkflowGraphRuntimeEvent({
  event,
  document,
  isCurrent = false,
  onClick,
}: GraphRuntimeEventRendererProps & { document: GraphDocument }) {
  const payloadSummary = runtimePayloadSummary(event);
  const payloadDirection = runtimePayloadDirection(event);
  const targetLabel = graphRuntimeTargetLabel(event, document);
  const sequence = runtimeEventSequence(event);
  const runId = runtimeRunId(event);
  const runDateTime = runtimeRunDateTime(event);
  const runHref =
    runId && event.type.startsWith('run.') && !runtimeEventIsProjection(event)
      ? `/runs/${encodeURIComponent(runId)}?workflowId=${encodeURIComponent(event.graphId ?? '')}&tab=runs`
      : null;

  return (
    <div
      className={cn(
        'rounded-md border bg-white px-2 py-1.5 text-xs shadow-sm dark:bg-slate-950/80 dark:shadow-none',
        isCurrent
          ? 'border-sky-200 bg-sky-50/80 ring-1 ring-sky-100 dark:border-sky-300 dark:bg-sky-500/14 dark:ring-sky-300/20'
          : 'border-neutral-200 dark:border-white/10'
      )}
    >
      <button
        type="button"
        aria-current={isCurrent ? 'step' : undefined}
        className="block w-full text-left hover:text-sky-700"
        onClick={() => onClick?.(event)}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={cn('h-2 w-2 shrink-0 rounded-full', payloadDirection.dotClassName)}
                aria-hidden="true"
              />
              <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
                {runtimeEventTypeLabel(event)}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-neutral-500 dark:text-slate-400">
              {targetLabel}
            </div>
          </div>
          {event.status ? (
            <span
              className={cn(
                'shrink-0 rounded-full border px-2 py-0.5 text-[11px] capitalize',
                runtimeEventStatusClassName(event.status)
              )}
            >
              {event.status}
            </span>
          ) : null}
        </div>
        <div
          className={cn(
            'mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
            payloadDirection.className
          )}
        >
          {payloadDirection.label}
        </div>
        {sequence !== null || runId ? (
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-neutral-500 dark:text-slate-400">
            {sequence !== null ? <span>#{sequence}</span> : null}
            {runId ? <span>Run {runDateTime ?? shortRuntimeRunId(runId)}</span> : null}
          </div>
        ) : null}
        {payloadSummary ? (
          <div className="mt-1 truncate text-[11px] text-neutral-500 dark:text-slate-400">
            {payloadSummary}
          </div>
        ) : null}
      </button>
      {runHref ? (
        <a
          href={runHref}
          className="mt-1 inline-flex text-[11px] font-medium text-sky-700 hover:text-sky-900"
          onClick={(event) => event.stopPropagation()}
        >
          Open run
        </a>
      ) : null}
    </div>
  );
}
