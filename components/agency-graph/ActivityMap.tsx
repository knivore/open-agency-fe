'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Layers3, Play, LocateFixed } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { activityGroups, type ActivityRun } from '@/lib/agency-graph/activity';
import { timelineHref, safeRecordId, eventTask } from '@/lib/executionLinks';
import type { SigmaGraphDocument } from '@/modules/sigma-graph/types';
import { workflowDefinitionToGraphDocument } from '@/lib/workflows/workflowGraphAdapter';
import { isFlow, recordedTransfer } from '@/components/workflow/graph/flowTrace';
import { useGraphMotion } from '@/lib/useGraphMotion';
import {
  graphEvents,
  ReplayStrip,
  useRecording,
  useTraceQuery,
} from '@/components/workflow/graph/RecordedRun';
import { ActivitySky, Cluster, FocusScene } from './ActivityScene';
import { activityLinks, clusterLinks, isGate, pointName } from './activityLinks';
import styles from './activity.module.css';

export type MapState = {
  group?: string;
  run?: string;
  event?: string;
  overhead?: boolean;
  replay?: boolean;
  isolate?: string;
};
type Props = {
  graph: SigmaGraphDocument;
  names: Map<string, { name: string }>;
  summaries?: Parameters<typeof activityGroups>[1];
  state: MapState;
  set: (state: MapState) => void;
  coverage: string;
  refreshing?: boolean;
};
const stamp = (time?: string) =>
  time && Number.isFinite(Date.parse(time)) ? new Date(time).toLocaleString() : 'Time unavailable';
function ReplayScene({
  record,
  overhead,
}: {
  record: ReturnType<typeof useRecording>;
  overhead?: boolean;
}) {
  const { definition, player, event } = record;
  const motion = useGraphMotion();
  const diagram = useMemo(
    () =>
      definition
        ? workflowDefinitionToGraphDocument(definition, {
            includeAgents: false,
            includeTools: false,
            includeMemories: false,
          })
        : undefined,
    [definition]
  );
  // Accept only a receipt matched to a real flow in the recorded revision.
  // Event order, parenthood and the current editor's definitions are insufficient.
  const projected = event && definition ? graphEvents([event], definition)[0] : undefined;
  const receipt =
    projected && recordedTransfer({ ...projected, status: event?.status ?? projected.status });
  const edge = receipt ? diagram?.edges.find((e) => e.id === receipt && isFlow(e)) : undefined;
  const source = edge && diagram?.nodes.find((n) => n.id === edge.source);
  const target = edge && diagram?.nodes.find((n) => n.id === edge.target);
  const transfer = source && target && edge ? { source, target, edge } : undefined;
  const gate =
    !!event && /approval.*(?:requested|pending|required)|waiting.*approval/i.test(event.event_type);
  const task = definition?.task_definitions?.find((t) => t.id === eventTask(event));
  const center =
    transfer?.target.label ??
    (gate
      ? 'Approval'
      : (task?.name ?? eventTask(event) ?? event?.event_type ?? 'Before first event'));
  const label = transfer
    ? 'Recorded transfer from ' + transfer.source.label + ' to ' + center
    : gate
      ? 'Approval requested'
      : (event?.event_type ?? 'Before first event');
  // A late definition, refresh or motion preference change cannot replay a past tick.
  const token =
    player.arrival && event ? JSON.stringify([event.execution_id, event.id, player.arrival]) : '';
  const [tick, setTick] = useState({ token: '', edge: '', speed: 1 });
  if (tick.token !== token)
    setTick({ token, edge: motion && transfer ? transfer.edge.id : '', speed: player.speed });
  else if (tick.edge && (!motion || tick.edge !== transfer?.edge.id))
    setTick({ ...tick, edge: '' });
  return (
    <div role="group" aria-label={label}>
      <FocusScene
        center={center}
        gate={gate}
        overhead={overhead}
        links={
          transfer
            ? [
                {
                  event: transfer.edge.id,
                  name: transfer.source.label,
                  direction: 'Incoming',
                  kind: 'input',
                },
              ]
            : []
        }
        arrival={token && token === tick.token && motion && tick.edge ? tick : undefined}
      />
    </div>
  );
}

function EmbeddedReplay({
  run,
  event,
  overhead,
  back,
}: {
  run: ActivityRun;
  event?: string;
  overhead?: boolean;
  back: () => void;
}) {
  const query = useTraceQuery(run.id);
  const record = useRecording(run.id, query.isError ? undefined : query.data, event, run.workflow);
  const current = record.event;
  const taskNames = useMemo(
    () => new Map(record.definition?.task_definitions?.map((t) => [t.id, t.name])),
    [record.definition]
  );
  return (
    <div className="space-y-4 p-4">
      <Button type="button" size="sm" variant="outline" onClick={back}>
        <ArrowLeft size={14} /> Back to map
      </Button>
      {record.run ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <strong className="text-base">{record.definition?.name ?? 'Run replay'}</strong>
            <span>
              {record.label} · {record.run.status}
            </span>
          </div>
          <div className={styles.replay}>
            <ReplayScene record={record} overhead={overhead} />
            <div className={styles.controls}>
              <ReplayStrip {...record} focus={event} run={record.run} />
            </div>
            <div className={styles.detail}>
              <strong>Event evidence</strong>
              {current ? (
                <>
                  <p>
                    {current.event_type} · {current.status ?? 'Recorded'}
                  </p>
                  <p>{stamp(current.timestamp)}</p>
                  <p>
                    Source ·{' '}
                    {current.source ?? current.actor ?? current.agent_id ?? 'Execution log'}
                  </p>
                  {current.parent_event_id && <p>Parent · {current.parent_event_id}</p>}
                  {current.metadata?.attempt != null && (
                    <p>Attempt · {String(current.metadata.attempt)}</p>
                  )}
                  <p
                    className={
                      /approval.*(requested|required|pending)/i.test(current.event_type)
                        ? styles.hold
                        : undefined
                    }
                  >
                    {/pending|waiting|approval.requested/i.test(
                      current.event_type + ' ' + current.status
                    )
                      ? 'Waiting for a recorded decision. No delivery confirmed.'
                      : /fail|error/.test(current.event_type)
                        ? 'Failure recorded. Inspect Run details for recovery options.'
                        : 'Read-only replay'}
                  </p>
                </>
              ) : (
                <p>Select an event to inspect its source.</p>
              )}
            </div>
          </div>
          <div>
            <div
              className="relative max-h-72 overflow-auto rounded-xl border border-(--agency-shell-border)"
              aria-label="Execution steps"
            >
              {record.events.map((e, i) => (
                <button
                  type="button"
                  key={e.id}
                  ref={(el) => {
                    if (el && current?.id === e.id && el.parentElement) {
                      const list = el.parentElement;
                      if (
                        el.offsetTop < list.scrollTop ||
                        el.offsetTop > list.scrollTop + list.clientHeight - 52
                      )
                        list.scrollTop = el.offsetTop - 42;
                    }
                  }}
                  aria-current={current?.id === e.id ? 'step' : undefined}
                  onClick={() => record.player.seek(i + 1)}
                  className="flex w-full items-center gap-3 border-b border-border px-3 py-2 text-left text-xs last:border-0 hover:bg-muted aria-current:bg-primary/10"
                >
                  <span className="tabular-nums text-muted-foreground">{e.sequence}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {taskNames.get(eventTask(e) ?? '') ?? eventTask(e) ?? e.agent_id ?? 'Execution'}
                  </span>
                  <span className="max-w-1/2 truncate">{e.event_type}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <p role="status">
          {query.isFetching
            ? 'Loading recorded timeline…'
            : 'Run unavailable. Return to the map to inspect another run.'}
        </p>
      )}
    </div>
  );
}

export function ActivityMap({ graph, names, summaries, state, set, coverage, refreshing }: Props) {
  const panel = useRef<HTMLElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
    if (field.current) field.current.scrollTop = 0;
    if (side.current) side.current.scrollTop = 0;
  }, [state.run, state.event, state.group, state.replay]);
  const groups = useMemo(() => activityGroups(graph, summaries), [graph, summaries]);
  const connections = useMemo(() => clusterLinks(groups, graph.edges), [groups, graph.edges]);
  const runs = groups.flatMap((g) => g.runs);
  const eventCount = runs.reduce((sum, r) => sum + r.events.length, 0);
  const run = runs.find((r) => r.id === state.run);
  const selected = run
    ? groups.find((g) => g.runs.includes(run))
    : groups.find((g) => g.id === state.group);
  const pin = run?.events.find((p) => p.id === state.event);
  const links = useMemo(
    () => (run && pin ? activityLinks(graph, run, pin) : []),
    [graph, run, pin]
  );
  const inputs = links.filter((l) => l.kind === 'input' && l.direction === 'Incoming').length;
  const isolate = links.find((l) => l.event === state.isolate)?.event;
  const toggle = (id: string) => set({ ...state, isolate: id === isolate ? undefined : id });
  const [hovered, setHover] = useState<{ text: string; graph: SigmaGraphDocument }>();
  const preview = (text: string) => setHover(text ? { text, graph } : undefined);
  const hover = hovered?.graph === graph ? hovered.text : '';
  const label = (id: string) =>
    id === 'unassigned'
      ? 'Unassigned'
      : (names.get(id.slice(id.indexOf(':') + 1))?.name ?? id.slice(id.indexOf(':') + 1));
  const choose = (group?: string, run?: string, event?: string) => {
    preview('');
    set({ overhead: state.overhead, group, run, event });
  };
  useEffect(() => {
    if (refreshing) return;
    if ((state.run && !run) || (state.event && !pin) || (state.group && !selected))
      set({ overhead: state.overhead });
    else if (state.isolate && !isolate) set({ ...state, isolate: undefined });
  }, [run, pin, state, selected, set, refreshing, isolate]);
  const displayed = selected ? [selected] : groups;
  return (
    <section
      ref={panel}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && isolate && !state.replay) {
          e.stopPropagation();
          toggle(isolate);
        }
      }}
      className={styles.map}
      aria-label="Activity map"
      data-graph-overlay=""
      data-assistant-private=""
    >
      {state.replay && run && (!state.event || pin) ? (
        <EmbeddedReplay
          overhead={state.overhead}
          run={run}
          event={pin?.id}
          back={() => set({ ...state, replay: false })}
        />
      ) : (
        <>
          <div className={styles.bar}>
            <span className="mr-auto flex items-center gap-2">
              <Layers3 size={15} />
              <strong>Activity map</strong> · {runs.length} {runs.length === 1 ? 'run' : 'runs'} ·{' '}
              {eventCount} {eventCount === 1 ? 'event' : 'events'}
            </span>
            {['Tilted', 'Overhead'].map((name, i) => (
              <Button
                type="button"
                key={name}
                size="sm"
                variant={!!i === !!state.overhead ? 'secondary' : 'ghost'}
                aria-pressed={!!i === !!state.overhead}
                onClick={() => set({ ...state, overhead: !!i })}
              >
                {name}
              </Button>
            ))}
          </div>
          <div className={styles.split}>
            <div className={styles.field} ref={field}>
              <ActivitySky />
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3 text-xs text-muted-foreground">
                <span>{coverage} · Visible records only</span>
                {selected && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => choose()}>
                    <ArrowLeft size={13} /> All clusters
                  </Button>
                )}
              </div>
              {!groups.length ? (
                <p className="p-6 text-sm">
                  No identifiable runs in this selection. Choose a run root or broaden the filters.
                </p>
              ) : null}
              {pin && run ? (
                <>
                  <FocusScene
                    center={pointName(pin)}
                    gate={isGate(pin)}
                    links={links}
                    isolate={isolate}
                    overhead={state.overhead}
                    onToggle={toggle}
                    onFollow={(id) => choose(selected?.id, run.id, id)}
                  >
                    <div className={styles.context} data-dim={!!isolate}>
                      {groups
                        .filter((g) => g !== selected)
                        .slice(0, 5)
                        .map((g) => (
                          <Cluster
                            key={g.id}
                            name={label(g.id)}
                            index={groups.indexOf(g)}
                            overhead={!!state.overhead}
                            group={g}
                            compact
                            onSelect={choose}
                          />
                        ))}
                    </div>
                  </FocusScene>
                  <div className={styles.legend}>
                    <span>Input</span>
                    <span>Selected</span>
                    <span>Approval</span>
                    <span>Association</span>
                  </div>
                </>
              ) : (
                groups.length > 0 && (
                  <>
                    <div className={styles.clusters} data-single={displayed.length === 1}>
                      {displayed.map((g) => (
                        <Cluster
                          key={g.id}
                          name={label(g.id)}
                          index={groups.indexOf(g)}
                          overhead={!!state.overhead}
                          group={g}
                          onSelect={choose}
                          connections={connections}
                          active={run?.id}
                          preview={preview}
                        />
                      ))}
                    </div>
                    <p className="truncate px-3 pb-3 text-center text-xs text-muted-foreground">
                      {hover || 'Select a cluster, a run or an event to inspect its links'}
                    </p>
                  </>
                )
              )}
            </div>
            <aside ref={side} className={styles.side} aria-label="Activity records">
              {run && (
                <div className={styles.detail}>
                  <div className="flex items-center gap-1">
                    <LocateFixed size={14} />
                    <strong>{pin ? pointName(pin) : run.id}</strong>
                  </div>
                  <p>
                    {pin ? 'Run links' : 'Run'} · {run.id} · {run.status ?? 'Status unknown'}
                  </p>
                  <p>{stamp(pin?.time ?? run.time)}</p>
                  {pin && (
                    <>
                      <p>
                        Source ·{' '}
                        {String(
                          pin.node.data?.source ?? pin.node.data?.event_type ?? pin.node.type
                        )}{' '}
                        · {pin.id}
                        {pin.node.data?.attempt != null &&
                          ' · Attempt ' + String(pin.node.data.attempt)}
                      </p>
                      {isGate(pin) && (
                        <p className={styles.hold}>
                          Approval requested · No delivery confirmed by this event.
                        </p>
                      )}
                      {inputs > 0 && (
                        <strong>
                          {inputs} {inputs === 1 ? 'input' : 'inputs'}
                        </strong>
                      )}
                      {links.length ? (
                        links.map((l) => (
                          <button
                            key={l.event}
                            className={styles.row}
                            data-kind={l.kind}
                            type="button"
                            aria-pressed={isolate === l.event}
                            onClick={() => toggle(l.event)}
                          >
                            <span className={styles.linkName}>
                              <strong>{l.name}</strong>
                              <span>{l.event === isolate ? 'Show all' : 'Isolate'}</span>
                            </span>
                            <span className="block text-muted-foreground">
                              {l.direction} · {l.event} · {l.type}
                            </span>
                          </button>
                        ))
                      ) : (
                        <p>No confirmed links in this selection.</p>
                      )}
                    </>
                  )}
                  <Button size="sm" type="button" onClick={() => set({ ...state, replay: true })}>
                    <Play size={12} />
                    {pin ? 'Replay from here' : 'Replay run'}
                  </Button>
                  <div className="flex flex-wrap gap-3 text-primary">
                    <Link className="underline" href={timelineHref(run.id, pin?.id)}>
                      Run details
                    </Link>
                    {safeRecordId(run.workflow) && names.has(run.workflow) && (
                      <Link
                        className="underline"
                        href={
                          '/workflows/' +
                          encodeURIComponent(run.workflow) +
                          '?' +
                          new URLSearchParams({ run: run.id })
                        }
                      >
                        Open workflow
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => choose(selected?.id)}
                      className="underline"
                    >
                      Clear pin
                    </button>
                  </div>
                </div>
              )}
              {displayed.map((g) => (
                <div key={g.id}>
                  <button
                    type="button"
                    className="my-2 text-left font-semibold"
                    onClick={() => choose(g.id)}
                  >
                    {label(g.id)} · {g.runs.length}
                  </button>
                  {g.runs.map((r) => (
                    <div key={r.id}>
                      <button
                        type="button"
                        className={styles.row}
                        aria-pressed={run === r}
                        onClick={() => choose(g.id, r.id)}
                      >
                        <strong>{r.id}</strong> · {r.status ?? 'Status unknown'}
                        <br />
                        {stamp(r.time)} · {r.events.length} events
                      </button>
                      {r.events.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onFocus={() => preview(p.node.label)}
                          onBlur={() => preview('')}
                          aria-pressed={pin === p}
                          className={styles.row}
                          aria-label={'Pin ' + p.id + ' in ' + r.id}
                          onClick={() => choose(g.id, r.id, p.id)}
                        >
                          ↳ {String(p.node.data?.sequence ?? '')} {p.node.label}
                          {p.node.data?.task_id ? ' · ' + String(p.node.data.task_id) : ''}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </aside>
          </div>
        </>
      )}
    </section>
  );
}
