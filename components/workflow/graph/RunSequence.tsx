'use client';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, CornerDownLeft, LockKeyhole } from 'lucide-react';
import type { GraphNode } from '@/modules/react-flow-graph/types';
import type { graphEvents, useRecording } from './RecordedRun';
import { projectRun, type RunProjection } from './runProjection';
import styles from './runExplorer.module.css';
import { recordedExchange, sequenceWindow } from './sequenceData';
import { Button } from '@/components/library/shadcn/button';
import { nodeTone } from './runtimeStatus';

type Props = {
  data: RunProjection;
  selected?: GraphNode;
  inspect: (node: GraphNode) => void;
  position: number;
  seek: (n: number) => void;
  focusId?: string;
  peer?: string;
  nearby?: boolean;
};
function elapsed(start?: string, time?: string) {
  if (!start || !time) return;
  const delta = Date.parse(time) - Date.parse(start);
  return Number.isFinite(delta) && delta >= 0 ? '+' + (delta / 1000).toFixed(2) + 's' : undefined;
}

export function StepRecording({
  id,
  peer,
  record,
  mapped,
  jump,
}: {
  id: string;
  peer?: string;
  record: ReturnType<typeof useRecording>;
  mapped: ReturnType<typeof graphEvents>;
  jump: (id: string) => void;
}) {
  const { definition, events, player } = record;
  const [all, setAll] = useState(false);
  const data = useMemo(() => projectRun(definition, events, mapped), [definition, events, mapped]);
  return (
    <div className={styles.explorer} data-assistant-private="">
      <div className={styles.stepNav}>
        <Button size="sm" type="button" variant="outline" onClick={() => setAll(!all)}>
          {all ? 'Nearby steps' : 'All connections'}
        </Button>
        <span>{data.byId.get(id)?.label}</span>
      </div>
      <RunSequence
        data={data}
        selected={data.byId.get(id)}
        inspect={(n) => jump(n.id)}
        position={player.position}
        seek={player.seek}
        focusId={id}
        peer={all ? undefined : peer}
        nearby={!all}
      />
    </div>
  );
}

export function RunSequence({
  data,
  position,
  seek,
  selected,
  inspect,
  focusId,
  peer,
  nearby,
}: Props) {
  const scope = useMemo(
    () =>
      focusId && (nearby || peer)
        ? sequenceWindow(
            focusId,
            peer,
            data.edges,
            new Set(data.rows.flatMap((r) => (r.transfer ? [r.transfer.edge.id] : [])))
          )
        : undefined,
    [data, focusId, peer, nearby]
  );
  const from = data.rows[0]?.event.timestamp;
  const messages = data.rows.map(({ event, node, transfer, gate }, index) => {
    const name = transfer
      ? transfer.source.label + ' → ' + transfer.target.label
      : (node?.label ?? event.actor ?? event.agent_id ?? 'Execution');
    const label = event.event_type.replace(/[._]/g, ' ');
    const attempt = event.metadata?.attempt;
    return {
      id: event.id,
      cursor: index + 1,
      summary: recordedExchange(event, !!transfer),
      source: transfer?.source.id ?? node?.id,
      target: transfer?.target.id,
      name,
      label:
        label +
        (attempt != null ? ' · attempt ' + String(attempt) : '') +
        (event.status ? ' · ' + event.status : ''),
      gate,
      marker: event.sequence ?? '–',
      time: elapsed(from, event.timestamp),
      title: [name, label, event.timestamp, event.status, event.id].filter(Boolean).join(' · '),
      activate: () => seek(index + 1),
    };
  });
  // Keep the absolute cursor even when the focused node skips earlier events.
  const visible = focusId
    ? messages.filter(({ source, target }) => {
        if (!scope) return source === focusId || target === focusId;
        return !!source && scope.ids.has(source) && (!target || scope.ids.has(target));
      })
    : messages;
  if (focusId && !visible.length) return <p>No events recorded for this step.</p>;
  const ids = new Set(visible.flatMap((m) => [m.source, m.target]));
  const actors = data.dense && focusId ? data.nodes : data.layers.flat();
  const lanes = scope
    ? [...scope.ids].flatMap((id) => data.byId.get(id) ?? [])
    : focusId
      ? actors.filter((n) => ids.has(n.id))
      : actors;
  const hasPairReceipt = visible.some(
    (m) =>
      m.target &&
      ((m.source === focusId && m.target === peer) || (m.target === focusId && m.source === peer))
  );
  return (
    <>
      {peer && !hasPairReceipt && <p role="status">No recorded transfer between these steps.</p>}
      <SequenceDiagram
        actors={lanes}
        context={scope?.context}
        messages={visible}
        selected={selected}
        inspect={inspect}
        position={position}
      />
    </>
  );
}

type Message = {
  id: string;
  summary?: string;
  cursor?: number;
  source?: string;
  target?: string;
  name: string;
  label: string;
  title: string;
  gate?: boolean;
  marker: ReactNode;
  time?: string;
  activate: () => void;
};

// Configured links and recorded events share drawing and keyboard interaction
// only. An authored relationship has no cursor, timestamps or receipt status.
export function SequenceDiagram({
  actors,
  context,
  messages,
  selected,
  inspect,
  position,
}: {
  actors: GraphNode[];
  context?: Map<string, string>;
  messages: Message[];
  selected?: GraphNode;
  inspect: (node: GraphNode) => void;
  position?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const lanes = new Map(actors.map((n, i) => [n.id, i]));
  const lane = (n: number) => ((n + 0.5) / Math.max(1, actors.length)) * 100;
  const nearby = !!context;
  // Scroll only the sequence viewport, leaving the graph camera and page alone.
  // Keep the active arrow (or focused pair in Design) clear of the sticky time column.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const center = () => {
      const row = el.querySelector<HTMLElement>('[aria-current=step]');
      if (
        row &&
        (row.offsetTop < el.scrollTop + 90 ||
          row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight)
      )
        el.scrollTop = row.offsetTop - el.clientHeight / 2;
      if (el.scrollWidth <= el.clientWidth) return;
      const mark = row?.querySelector('strong');
      const headings = el.querySelectorAll<HTMLElement>(
        nearby ? '[data-sequence-node]:not([data-context])' : 'button[aria-pressed=true]'
      );
      const first = mark ?? headings[0];
      if (!first) return;
      const last = mark ?? headings[headings.length - 1];
      const middle = (first.getBoundingClientRect().left + last.getBoundingClientRect().right) / 2;
      const gutter = el.querySelector<HTMLElement>('[data-sequence-marker]')?.offsetWidth ?? 0;
      // Leave a glimpse of both outer lanes even on narrow touch screens.
      el.scrollLeft += middle - el.getBoundingClientRect().left - el.clientWidth / 2 - gutter / 4;
    };
    center();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(center);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [selected?.id, actors.length, nearby, position]);
  return (
    <div
      className={styles.sequence}
      data-sequence-scroll=""
      ref={box}
      role="group"
      aria-label={position === undefined ? 'Configured sequence' : 'Recorded sequence'}
    >
      <div
        className={styles.lanes}
        style={{ minWidth: `calc(var(--gutter) + ${actors.length} * var(--lane-width))` }}
      >
        <div className={styles.guides} aria-hidden="true">
          {actors.map((actor, i) => (
            <i key={actor.id} data-accent={i % 4} />
          ))}
        </div>
        {actors.length > 0 && (
          <div className={styles.participants}>
            {actors.map((n, index) => (
              <button
                type="button"
                key={n.id}
                aria-pressed={n.id === selected?.id}
                data-sequence-node={n.id}
                data-accent={index % 4}
                data-context={context?.get(n.id)}
                onClick={() => inspect(n)}
                title={n.description || n.label}
                aria-label={n.label}
              >
                <span className={styles.actorName}>
                  {nodeTone(n.type).icon}
                  <b>{n.label}</b>
                </span>
                <small>
                  {nodeTone(n.type).badge}
                  {context?.has(n.id) ? ' · ' + context.get(n.id) : ''}
                </small>
              </button>
            ))}
          </div>
        )}
        {messages.map(
          (
            {
              id,
              cursor,
              source,
              target,
              name,
              label,
              summary,
              gate,
              marker,
              time,
              title,
              activate,
            },
            index
          ) => {
            const origin = lanes.get(source ?? '');
            const destination = lanes.get(target ?? '');
            const x = origin === undefined ? 50 : lane(origin);
            const end = destination === undefined ? x : lane(destination);
            return (
              <button
                key={id}
                type="button"
                aria-label={`${marker} · ${name} · ${label}${summary ? ' · ' + summary : ''}`}
                aria-current={cursor !== undefined && position === cursor ? 'step' : undefined}
                className={styles.message}
                data-future={position !== undefined && cursor !== undefined && position < cursor}
                data-preview={summary ? '' : undefined}
                data-accent={(origin ?? 0) % 4}
                data-return={end < x || undefined}
                title={summary ? title + ' · ' + summary : title}
                onClick={activate}
              >
                <span data-sequence-marker="">
                  {cursor === undefined ? String(index + 1).padStart(2, '0') : marker}
                  <small>{time}</small>
                </span>
                <span className={styles.lifelines}>
                  <strong
                    style={{
                      left: (x + end) / 2 + '%',
                      maxWidth:
                        Math.min(
                          94,
                          x === end
                            ? 94 / Math.max(1, actors.length)
                            : 170 / Math.max(1, actors.length),
                          Math.max(22, Math.abs(x - end) + 6)
                        ) + '%',
                    }}
                  >
                    {gate ? (
                      <LockKeyhole size={13} />
                    ) : x === end ? (
                      <CornerDownLeft size={13} />
                    ) : null}
                    <span>
                      {origin === undefined ? name + ' · ' : ''}
                      {label}
                      {summary && <small className={styles.preview}>{summary}</small>}
                    </span>
                  </strong>
                  {x !== end && (
                    <i
                      style={{
                        left: Math.min(x, end) + '%',
                        width: Math.abs(x - end) + '%',
                        transform: end < x ? 'scaleX(-1)' : undefined,
                      }}
                    >
                      <ArrowRight size={15} />
                    </i>
                  )}
                </span>
              </button>
            );
          }
        )}
      </div>
    </div>
  );
}
