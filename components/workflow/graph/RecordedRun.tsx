'use client';

import { useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CirclePause, Play, StepBack, StepForward, ExternalLink } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { ContinueInChat } from '@/components/assistant/ChatSource';
import { voiceSeekEvent } from '@/lib/assistant/events';
import { NativeSelect } from '@/components/library/shadcn/select';
import { logsApi } from '@/lib/api/backend/logs';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { workflowExecutionEventToGraphRuntimeEvent } from '@/lib/workflows/workflowGraphAdapter';
import {
  eventTask,
  orderedEvents,
  recordedDefinition,
  revisionFor,
  safeRecordId,
  timelineHref,
  workflowTraceHref,
} from '@/lib/executionLinks';
import { useReplayCursor, type ReplayCursor } from '@/modules/react-flow-graph/useReplayCursor';
import type {
  ExecutionRecord,
  ExecutionEventRecord,
  ExecutionTimelineResponse,
} from '@/types/runtime';
import type { WorkflowDefinition } from '@/types/workflows';

export function useTraceQuery(runId: string) {
  return useQuery({
    queryKey: queryKeys.backendRunTimeline(runId),
    queryFn: () => logsApi.getRunTimeline(runId),
    enabled: safeRecordId(runId),
    retry: false,
    staleTime: 15000,
  });
}

export function useRecording(
  runId: string,
  data?: ExecutionTimelineResponse,
  focus?: string | null,
  workflowId?: string
) {
  const execution = data?.execution;
  const valid = execution?.id === runId && (!workflowId || execution.workflow_id === workflowId);
  const run = valid ? execution : undefined;
  const revision = revisionFor(run);
  const catalog = run?.workflow_id;
  const history = useQuery({
    queryKey: [...queryKeys.backendWorkflowVersions(catalog ?? ''), revision],
    queryFn: () => workflowsApi.getWorkflowVersion(catalog!, revision!),
    enabled: safeRecordId(catalog) && revision !== undefined,
    staleTime: 60000,
    retry: false,
  });
  const definition = run
    ? recordedDefinition(run, history.isError ? undefined : history.data)
    : undefined;
  const events = useMemo(
    () =>
      orderedEvents(
        runId,
        run
          ? (data?.events ?? []).filter((e) => !e.workflow_id || e.workflow_id === run.workflow_id)
          : []
      ),
    [data, run, runId]
  );
  const player = useReplayCursor(events, runId, focus, !!run);
  const event = events[player.position - 1];
  const label = !run
    ? 'Run unavailable'
    : !catalog
      ? run.trigger_type === 'desk_task'
        ? 'Standalone desk task'
        : 'Standalone execution'
      : definition
        ? 'Recorded workflow' +
          (definition.versioning ? ' · revision ' + definition.versioning.revision : '')
        : history.isFetching
          ? 'Loading recorded revision…'
          : 'Historical definition unavailable';
  return { run, definition, events, event, player, label };
}

export function graphEvents(events: ExecutionEventRecord[], definition: WorkflowDefinition) {
  return events.map((event) => {
    const item = workflowExecutionEventToGraphRuntimeEvent(event, definition);
    return {
      ...item,
      metadata: {
        ...item.metadata,
        executionId: event.execution_id,
        taskId: eventTask(event) ?? null,
        agentId: event.agent_id ?? null,
        runId: event.execution_id,
        sequence: event.sequence,
        recorded: true,
      },
    };
  });
}

export function ReplayStrip({
  player,
  events,
  run,
  definition,
  focus,
  showRun = true,
  showWorkflow = true,
}: {
  player: ReplayCursor;
  events: ExecutionEventRecord[];
  run: ExecutionRecord;
  definition?: WorkflowDefinition;
  focus?: string | null;
  showRun?: boolean;
  showWorkflow?: boolean;
}) {
  const event = events[player.position - 1];
  const href = workflowTraceHref(run, event, definition);
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    const seek = (request: Event) => {
      const detail = (request as CustomEvent).detail;
      if (detail?.runId !== run.id || !Number.isSafeInteger(detail.sequence)) return;
      const matches = events.filter(item => item.execution_id === run.id && item.sequence === detail.sequence);
      if (matches.length !== 1) return;
      request.preventDefault();
      player.seek(events.indexOf(matches[0]) + 1);
      node.scrollIntoView?.({block: 'nearest'});
    };
    node.addEventListener(voiceSeekEvent, seek);
    return () => node.removeEventListener(voiceSeekEvent, seek);
  }, [events, player, run.id]);
  useEffect(() => {
    if (focus && element.current) {
      element.current.focus({ preventScroll: true });
      element.current.scrollIntoView?.({ block: 'nearest' });
    }
  }, [focus, run.id]);
  const name =
    definition?.task_definitions?.find((t) => t.id === eventTask(event))?.name ?? eventTask(event);
  const step = (n: number) => player.seek(Math.max(0, Math.min(events.length, n)));
  return (
    <div
      ref={element}
      data-voice-replay={run.id}
      tabIndex={-1}
      aria-label="Run replay"
      role="group"
      className="my-2 space-y-2 rounded-xl border border-(--agency-shell-border) bg-(--agency-surface-raised) p-3 text-xs focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="flex flex-wrap items-center gap-2">
        <strong className="mr-auto break-all">Replay · {run.id}</strong>
        {event && event.execution_id === run.id && !player.missing && (
          <ContinueInChat selection={{runId:run.id,eventId:event.id}} />
        )}
        {showRun && (
          <Link
            className="inline-flex items-center gap-1 underline underline-offset-4"
            href={timelineHref(run.id, event?.id)}
          >
            Run details <ExternalLink size={12} />
          </Link>
        )}
        {showWorkflow && href && (
          <Link className="underline underline-offset-4" href={href}>
            Open workflow step
          </Link>
        )}
      </div>
      {player.missing && (
        <p role="status">This event is unavailable. Choose another recorded event.</p>
      )}
      {events.length === 0 ? (
        <p>No recorded events available.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Previous event"
              disabled={!player.position}
              onClick={() => step(player.position - 1)}
            >
              <StepBack size={14} />
            </Button>
            <Button
              type="button"
              size="sm"
              aria-label={player.playing ? 'Pause replay' : 'Play replay'}
              onClick={player.playing ? player.pause : player.play}
            >
              {player.playing ? <CirclePause size={15} /> : <Play size={15} />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Next event"
              disabled={player.position === events.length}
              onClick={() => step(player.position + 1)}
            >
              <StepForward size={14} />
            </Button>
            <Input
              type="range"
              min={0}
              max={events.length}
              value={player.position}
              aria-label="Seek recorded event"
              className="h-6 min-w-24 flex-1 border-0 bg-transparent p-0 accent-primary shadow-none"
              onChange={(e) => step(Number(e.target.value))}
            />
            <span className="tabular-nums">
              {player.position} / {events.length}
            </span>
            <NativeSelect
              aria-label="Replay speed"
              className="h-8 w-auto"
              value={player.speed}
              onChange={(e) => player.setSpeed(Number(e.target.value))}
            >
              {[0.5, 1, 2, 4].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </NativeSelect>
          </div>
          <NativeSelect
            className="w-full min-w-0 max-w-full text-xs"
            value={player.position}
            onChange={(e) => step(Number(e.target.value))}
            aria-label="Recorded events"
          >
            <option value={0}>Before first event</option>
            {events.map((e, i) => (
              <option value={i + 1} key={e.id}>
                #{e.sequence} · {e.event_type.replace(/[._]/g, ' ')} {eventTask(e) ?? ''}{' '}
                {e.timestamp ?? ''}
              </option>
            ))}
          </NativeSelect>
          {event && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 break-all text-muted-foreground">
              <strong className="text-foreground">
                {name ?? event.actor ?? event.agent_id ?? 'Execution'}
              </strong>
              <span>
                {event.event_type} · {event.status ?? 'Recorded'}
              </span>
              <span>{event.timestamp}</span>
              <span>Event {event.id}</span>
              {event.parent_event_id && <span>From {event.parent_event_id}</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
