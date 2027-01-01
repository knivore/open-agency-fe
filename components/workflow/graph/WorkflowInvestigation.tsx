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

type Mode = 'Design' | 'Run' | 'Live' | 'Capabilities';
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
  if (runtime) modes.unshift('Capabilities');
  const scope = JSON.stringify([workflow.id, requested, focus, task, !!readOnly, !!runtime]);
  const initial = {
    scope,
    mode: (requested && readOnly
      ? 'Run'
      : runtime && readOnly && !task
        ? 'Capabilities'
        : 'Live') as Mode,
    run: requested ?? '',
  };
  const [view, setView] = useState(initial);
  if (view.scope !== scope) setView(initial);
  const active = view.scope === scope ? view : initial;
  const available = useMemo(
    () =>
      runs
        .filter((r) => r.workflowId === workflow.id && safeRecordId(r.id))
        .sort((a, b) =>
          (b.startedAt ?? b.createdAt ?? '').localeCompare(a.startedAt ?? a.createdAt ?? '')
        ),
    [runs, workflow.id]
  );
  const selected = active.run || available[0]?.id || '';
  const history = readOnly && active.mode === 'Run';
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
      : canvas;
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
                variant={active.mode === mode ? 'secondary' : 'ghost'}
                aria-pressed={active.mode === mode}
                disabled={mode === 'Run' && !selected}
                onClick={() => {
                  if (history && mode !== 'Run') player.pause();
                  setView({ ...active, mode, run: mode === 'Run' ? selected : active.run });
                }}
              >
                {mode}
              </Button>
            ))}
          </div>
          {history ? (
            <NativeSelect
              className="min-w-0 max-w-full flex-1 sm:max-w-sm"
              aria-label="Recorded run"
              value={selected}
              onChange={(e) => setView({ ...active, run: e.target.value })}
            >
              {!available.some((r) => r.id === selected) && (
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
              {active.mode === 'Capabilities'
                ? 'Select a node to inspect or change its settings.'
                : active.mode === 'Live'
                  ? 'Current monitoring'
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
      {/* Capability nodes never enter the executable draft, autosave, replay or export. */}
      {readOnly && runtime && active.mode === 'Capabilities' ? (
        <MainAgentGraph
          key={workflow.id}
          workflowId={workflow.id}
          runtime={runtime}
          onEditWorkflow={canvas.onStartEditing}
        />
      ) : (
        overlay && <WorkflowGraphCanvas {...overlay} />
      )}
    </>
  );
}
