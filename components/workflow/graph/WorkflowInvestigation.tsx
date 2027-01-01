'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { eventTask, safeRecordId, timelineHref } from '@/lib/executionLinks';
import type { WorkflowRun } from '@/types/runtime';
import type { WorkflowGraphCanvasProps } from './types';
import WorkflowGraphCanvas from '../WorkflowGraphCanvas';
import MainAgentGraph from './MainAgentGraph';
import { graphEvents, ReplayStrip, useRecording, useTraceQuery } from './RecordedRun';
import { RunExplorer } from './RunExplorer';
import { StepRecording } from './RunSequence';

export type Mode = 'Design' | 'Run' | 'Live' | 'Improve';
type Props = WorkflowGraphCanvasProps & {
  runs: WorkflowRun[];
  parameters: Pick<URLSearchParams, 'get'>;
};

// Keep the editor and the live controls bound to the current workflow. Historical
// definitions never participate in the draft, validation, export or mutation callbacks.
export default function WorkflowInvestigation({ runs, parameters, ...canvas }: Props) {
  const { workflow, readOnly } = canvas;
  const requested = parameters.get('run');
  const focus = parameters.get('event');
  const task = parameters.get('task');
  const runtime = workflow.monitoring?.is_main_agent_default_workflow
    ? workflow.monitoring.main_agent_runtime
    : undefined;
  const modes: Mode[] = ['Design', 'Run', 'Live'];
  if (runtime) modes.push('Improve');
  const scope = JSON.stringify([workflow.id, requested, focus, task, !!readOnly, !!runtime]);
  const initial = {
    scope,
    mode: (requested && readOnly
      ? 'Run'
      : runtime && readOnly && !task
        ? 'Design'
        : 'Live') as Mode,
    run: requested ?? '',
    sequence: false,
  };
  const [view, setView] = useState(initial);
  if (view.scope !== scope) setView(initial);
  const active = view.scope === scope ? view : initial;
  const available = runs
    .filter((r) => r.workflowId === workflow.id && safeRecordId(r.id))
    .sort((a, b) =>
      (b.startedAt ?? b.createdAt ?? '').localeCompare(a.startedAt ?? a.createdAt ?? '')
    );
  const selected = active.run || (runtime ? '' : available[0]?.id || '');
  const history = readOnly && active.mode === 'Run' && !!selected;
  const runId = readOnly && (history || active.mode === 'Design') ? active.run : '';
  const query = useTraceQuery(runId);
  const record = useRecording(
    runId,
    query.isError ? undefined : query.data,
    requested === runId ? focus : undefined,
    workflow.id
  );
  const { run, definition, events, player } = record;
  const mapped = useMemo(
    () => (definition ? graphEvents(events, definition) : []),
    [events, definition]
  );
  const linkedEvent = events.find((e) => e.id === focus);
  const conflict =
    requested === runId &&
    task &&
    ((linkedEvent && eventTask(linkedEvent) !== task) ||
      (definition && !definition.task_definitions?.some((t) => t.id === task)));
  const revision = workflow.versioning?.revision;
  const changed = definition && definition.versioning?.revision !== revision;
  const overlay: WorkflowGraphCanvasProps | undefined = history
    ? definition
      ? {
          workflow: definition,
          includeTools: true,
          includeMemories: true,
          readOnly: true,
          className: canvas.className,
          runtimeEvents: mapped,
          replay: player,
          recordedSequence:
            active.sequence || !events.length
              ? undefined
              : (id, jump, peer) => (
                  <StepRecording id={id} peer={peer} record={record} mapped={mapped} jump={jump} />
                ),
          hideRuntimeRunFilter: true,
        }
      : {
          workflow,
          readOnly: true,
          className: canvas.className,
          includeTools: true,
          includeMemories: true,
        }
    : active.mode === 'Design'
      ? { ...canvas, simulation: true, runtimeEvents: undefined, runtimeControls: undefined }
      : { ...canvas, inspectConnections: true };
  function chooseMode(mode: Mode) {
    if (history && mode !== 'Run') player.pause();
    setView({ ...active, mode, sequence: false, run: mode === 'Run' ? selected : active.run });
  }
  const stepCanvas = overlay && (
    <WorkflowGraphCanvas
      {...overlay}
      runSequence={
        history && active.sequence && run && events.length > 0 ? (
          <RunExplorer record={record} mapped={mapped} />
        ) : undefined
      }
      onCloseRunSequence={() => setView({ ...active, sequence: false })}
    />
  );
  return (
    <>
      {readOnly && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div
            className="inline-flex flex-wrap gap-0.5 rounded-lg border border-(--agency-shell-border) p-1"
            role="group"
            aria-label="Workflow view"
          >
            {modes.map((mode) => (
              <Button
                key={mode}
                type="button"
                size="sm"
                variant={active.mode === mode ? (runtime ? 'default' : 'secondary') : 'ghost'}
                aria-pressed={active.mode === mode}
                disabled={mode === 'Run' && !selected && !runtime}
                onClick={() => chooseMode(mode)}
              >
                {mode}
              </Button>
            ))}
          </div>
          {active.mode === 'Run' ? (
            <NativeSelect
              className="min-w-0 max-w-full flex-1 sm:max-w-sm"
              aria-label="Recorded run"
              value={selected}
              onChange={(e) => setView({ ...active, sequence: false, run: e.target.value })}
            >
              {runtime && <option value="">Agent turns</option>}
              {selected && !available.some((r) => r.id === selected) && (
                <option value={selected}>Linked run · {selected}</option>
              )}
              {available.map((r) => (
                <option key={r.id} value={r.id}>
                  {[r.status, r.startedAt ?? r.createdAt, r.id].filter(Boolean).join(' · ')}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <span className="text-xs text-muted-foreground">
              {active.mode === 'Improve'
                ? 'Tests and review'
                : active.mode === 'Live'
                  ? 'Current monitoring'
                  : runtime
                    ? 'Select a node to inspect or test its behavior.'
                    : 'Current definition · preview only'}
            </span>
          )}
        </div>
      )}
      {history && (
        <div className="mb-2 text-xs">
          {run ? (
            <>
              <span>
                {record.label}
                {!definition && ' · Showing current design only'}
                {changed ? ' · differs from current revision ' + (revision ?? 'unknown') : ''}
              </span>
              {conflict && (
                <p role="alert">
                  The linked task does not match this recording. Showing the execution only.
                </p>
              )}
              <ReplayStrip
                {...record}
                run={run}
                focus={requested === runId ? focus : null}
                showWorkflow={false}
              />
              {events.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={active.sequence}
                  onClick={() => setView({ ...active, sequence: !active.sequence })}
                >
                  {active.sequence ? 'Back to workflow graph' : 'Sequence'}
                </Button>
              )}
              {!definition && (
                <Link className="underline" href={timelineHref(run.id, record.event?.id)}>
                  Inspect the recorded timeline
                </Link>
              )}
            </>
          ) : (
            <p role="status">
              {query.isFetching
                ? 'Loading run… Showing current design only.'
                : 'This run is unavailable or belongs to another workflow. Showing current design only. Choose a different run or return to Live.'}
            </p>
          )}
        </div>
      )}
      {/* One stable operating graph owns selection across modes. Native task
          editing and exact historical replay stay in its workflow branch. */}
      {readOnly && runtime ? (
        <MainAgentGraph
          key={workflow.id}
          workflowId={workflow.id}
          runtime={runtime}
          mode={active.mode}
          onMode={chooseMode}
          workflowRun={!!history}
          focusSteps={!!(requested || task)}
          stepSummary={
            history
              ? (record.event?.event_type ?? record.label)
              : active.mode === 'Live'
                ? (canvas.runtimeControls?.status ??
                  canvas.runtimeEvents?.at(-1)?.type ??
                  'No recent events')
                : (workflow.task_definitions?.length ?? 0) + ' configured tasks'
          }
          stepCanvas={stepCanvas}
          onEditWorkflow={canvas.onStartEditing}
        />
      ) : (
        stepCanvas
      )}
    </>
  );
}
