'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Layers3, Play, LocateFixed } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { activityGroups, runLinks, type ActivityRun } from '@/lib/agency-graph/activity';
import { timelineHref, safeRecordId, eventTask } from '@/lib/executionLinks';
import type { SigmaGraphDocument } from '@/modules/sigma-graph/types';
import { ReplayStrip, useRecording, useTraceQuery } from '@/components/workflow/graph/RecordedRun';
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
function EmbeddedReplay({
  run,
  event,
  back,
}: {
  run: ActivityRun;
  event?: string;
  back: () => void;
}) {
  const query = useTraceQuery(run.id);
  const record = useRecording(run.id, query.isError ? undefined : query.data, event);
  const current = record.event;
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
          <ReplayStrip {...record} focus={event} run={record.run} />
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(13rem,35%)]">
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
                    {eventTask(e) ?? e.agent_id ?? 'Execution'}
                  </span>
                  <span className="max-w-1/2 truncate">{e.event_type}</span>
                </button>
              ))}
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
                  <p>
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
  const side = useRef<HTMLElement>(null);
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
    if (side.current) side.current.scrollTop = 0;
  }, [state.run, state.event, state.group, state.replay]);
  const groups = useMemo(() => activityGroups(graph, summaries), [graph, summaries]);
  const runs = groups.flatMap((g) => g.runs);
  const run = runs.find((r) => r.id === state.run);
  const selected =
    groups.find((g) => g.id === state.group) ??
    groups.find((g) => g.runs.some((r) => r.id === run?.id));
  const pin = run?.events.find((p) => p.id === state.event);
  const { run: runId, event: pinId } = state;
  const links = useMemo(
    () => (runId && pinId ? runLinks(graph, runId, pinId) : []),
    [graph, runId, pinId]
  );
  const [hover, preview] = useState('');
  const label = (id: string) =>
    id === 'unassigned'
      ? 'Unassigned'
      : (names.get(id.slice(id.indexOf(':') + 1))?.name ?? id.slice(id.indexOf(':') + 1));
  const choose = (group?: string, run?: string, event?: string) =>
    set({ overhead: state.overhead, group, run, event });
  useEffect(() => {
    if (refreshing) return;
    if ((state.run && !run) || (state.event && !pin) || (state.group && !selected))
      set({ overhead: state.overhead });
  }, [run, pin, state, selected, set, refreshing]);
  const displayed = selected ? [selected] : groups;
  return (
    <section
      ref={panel}
      className={styles.map}
      aria-label="Activity map"
      data-graph-overlay=""
      data-assistant-private=""
    >
      {state.replay && run ? (
        <EmbeddedReplay run={run} event={pin?.id} back={() => set({ ...state, replay: false })} />
      ) : (
        <>
          <div className={styles.bar}>
            <span className="mr-auto flex items-center gap-2">
              <Layers3 size={15} />
              <strong>Activity map</strong> · {runs.length} runs ·{' '}
              {runs.reduce((sum, r) => sum + r.events.length, 0)} events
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
            <div className={styles.field}>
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
              <div className={styles.clusters} data-single={displayed.length === 1}>
                {displayed.map((g) => {
                  const points = g.runs.flatMap((r) =>
                    r.events.length
                      ? r.events.map((p) => ({ run: r, id: p.id, title: p.node.label }))
                      : [{ run: r, id: '', title: r.id }]
                  );
                  const radius = Math.min(96, 28 + Math.sqrt(points.length) * 6);
                  const coords = points.map((p, i) => {
                    const distance =
                      points.length === 1 ? 0 : Math.sqrt((i + 0.5) / points.length) * radius;
                    const angle = i * 2.399963;
                    return {
                      ...p,
                      x: 120 + distance * Math.cos(angle),
                      y: 110 + distance * Math.sin(angle),
                    };
                  });
                  const origin = coords.find((p) => p.run.id === run?.id && p.id === pin?.id);
                  return (
                    <div key={g.id} className={styles.cluster}>
                      <svg
                        viewBox="0 0 240 220"
                        aria-hidden="true"
                        className={styles.orbit}
                        data-flat={!!state.overhead}
                      >
                        {[30, 56, 83, 104].map((r) => (
                          <circle
                            cx={120}
                            cy={110}
                            r={r}
                            key={r}
                            fill="none"
                            stroke="currentColor"
                            strokeOpacity=".18"
                            strokeDasharray={r === 104 ? '0' : '2 4'}
                          />
                        ))}
                        {origin &&
                          coords.map((p) =>
                            p.run.id === run?.id &&
                            links.some((l) => l.event === p.id) &&
                            (!state.isolate || state.isolate === p.id) ? (
                              <line
                                key={p.id}
                                x1={origin.x}
                                x2={p.x}
                                y1={origin.y}
                                y2={p.y}
                                stroke="currentColor"
                                strokeWidth="1.8"
                              />
                            ) : null
                          )}
                        {coords.map((p) => {
                          const active = origin === p,
                            near =
                              p.run.id === run?.id &&
                              (!pin ||
                                links.some(
                                  (l) =>
                                    l.event === p.id && (!state.isolate || state.isolate === p.id)
                                ));
                          const key = p.run.id + '/' + p.id;
                          const r = points.length > 60 ? 3 : points.length > 12 ? 5 : 7;
                          return (
                            <g
                              key={key}
                              transform={'translate(' + p.x + ' ' + p.y + ')'}
                              opacity={!run || active || near ? 1 : 0.24}
                              className={styles.point}
                              onMouseEnter={() => preview(p.title)}
                              onMouseLeave={() => preview('')}
                              onClick={() => choose(g.id, p.run.id, p.id || undefined)}
                            >
                              <title>{p.title}</title>
                              <circle r={r + 5} fill="transparent" />
                              <circle
                                r={r + 3}
                                stroke="currentColor"
                                fill="currentColor"
                                fillOpacity=".14"
                                strokeOpacity={active ? 1 : 0.24}
                              />
                              <circle
                                r={r}
                                fill={
                                  /failed|error/.test(p.run.status ?? '')
                                    ? 'hsl(var(--destructive))'
                                    : 'currentColor'
                                }
                              />
                              {active && (
                                <circle
                                  r={r + 8}
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  fill="none"
                                />
                              )}
                            </g>
                          );
                        })}
                      </svg>
                      <button type="button" className={styles.label} onClick={() => choose(g.id)}>
                        {label(g.id)}{' '}
                        <span>
                          · {g.runs.length} {g.runs.length === 1 ? 'run' : 'runs'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="truncate px-3 pb-3 text-center text-xs text-muted-foreground">
                {hover || pin?.node.label || 'Select a cluster or a point to inspect its links'}
              </p>
            </div>
            <aside ref={side} className={styles.side} aria-label="Activity records">
              {run && (
                <div className={styles.detail}>
                  <div className="flex items-center gap-1">
                    <LocateFixed size={14} />
                    <strong>{pin?.node.label ?? run.id}</strong>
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
                      {links.length ? (
                        links.map((l) => (
                          <button
                            key={l.event}
                            className={styles.row}
                            type="button"
                            aria-pressed={state.isolate === l.event}
                            onClick={() =>
                              set({
                                ...state,
                                isolate: state.isolate === l.event ? undefined : l.event,
                              })
                            }
                          >
                            {l.direction} · {l.event} · {l.type}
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
