'use client';
import { useEffect, useRef } from 'react';
import { ArrowRight, CornerDownLeft, LockKeyhole } from 'lucide-react';
import type { GraphNode } from '@/modules/react-flow-graph/types';
import type { RunProjection } from './runProjection';
import styles from './runExplorer.module.css';

type Props = {
  data: RunProjection;
  selected?: GraphNode;
  inspect: (node: GraphNode) => void;
  position: number;
  seek: (n: number) => void;
};
function elapsed(start?: string, time?: string) {
  if (!start || !time) return;
  const delta = Date.parse(time) - Date.parse(start);
  return Number.isFinite(delta) && delta >= 0 ? '+' + (delta / 1000).toFixed(2) + 's' : undefined;
}

export function RunSequence({ data, position, seek, selected, inspect }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const from = data.rows[0]?.event.timestamp;
  const actors = data.layers.flat();
  const lanes = new Map(actors.map((n, i) => [n.id, i]));
  const lane = (n: number) => ((n + 0.5) / Math.max(1, actors.length)) * 100;
  // Scroll only the sequence viewport. The surrounding workflow, keyboard
  // focus and the camera behind the replay stay under user control.
  useEffect(() => {
    const el = box.current;
    const row = el?.querySelector<HTMLButtonElement>('[aria-current=step]');
    if (!el || !row) return;
    if (
      row.offsetTop < el.scrollTop + 58 ||
      row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight
    )
      el.scrollTop = row.offsetTop - el.clientHeight / 2;
    const mark = row.querySelector<HTMLElement>('strong');
    if (mark && el.scrollWidth > el.clientWidth)
      el.scrollLeft = mark.offsetLeft + 78 - el.clientWidth / 2;
  }, [position]);
  return (
    <div className={styles.sequence} ref={box} role="group" aria-label="Recorded sequence">
      <div style={{ minWidth: Math.max(420, actors.length * 148 + 78) }}>
        {actors.length > 0 && (
          <div className={styles.participants}>
            {actors.map((n) => (
              <button
                type="button"
                key={n.id}
                aria-pressed={n.id === selected?.id}
                onClick={() => inspect(n)}
                title={n.label}
              >
                {n.label}
              </button>
            ))}
          </div>
        )}
        {data.rows.map(({ event, node, transfer, gate }, index) => {
          const origin = lanes.get(transfer?.source.id ?? node?.id ?? '');
          const destination = lanes.get(transfer?.target.id ?? '');
          const x = origin === undefined ? 50 : lane(origin);
          const end = destination === undefined ? x : lane(destination);
          const label = event.event_type.replace(/[._]/g, ' ');
          const name = transfer
            ? transfer.source.label + ' → ' + transfer.target.label
            : (node?.label ?? event.actor ?? event.agent_id ?? 'Execution');
          const attempt = event.metadata?.attempt;
          const time = elapsed(from, event.timestamp);
          return (
            <button
              key={event.id}
              type="button"
              aria-label={`${event.sequence ?? '–'} · ${name} · ${label}`}
              aria-current={position === index + 1 ? 'step' : undefined}
              className={styles.message}
              data-future={position < index + 1}
              title={[name, label, event.timestamp, event.status, event.id]
                .filter(Boolean)
                .join(' · ')}
              onClick={() => seek(index + 1)}
            >
              <span>
                {event.sequence ?? '–'}
                <small>{time}</small>
              </span>
              <span
                className={styles.lifelines}
                style={{ backgroundSize: 100 / Math.max(1, actors.length) + '% 100%' }}
              >
                <strong style={{ left: (x + end) / 2 + '%' }}>
                  {gate ? (
                    <LockKeyhole size={13} />
                  ) : x === end ? (
                    <CornerDownLeft size={13} />
                  ) : null}
                  <span>
                    {origin === undefined ? name + ' · ' : ''}
                    {label}
                    {attempt != null ? ' · attempt ' + String(attempt) : ''}
                    {event.status ? ' · ' + event.status : ''}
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
        })}
      </div>
    </div>
  );
}
