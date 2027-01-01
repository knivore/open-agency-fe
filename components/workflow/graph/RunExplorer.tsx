'use client';

import { useMemo, useState } from 'react';
import { ArrowLeftRight, Layers3, Network, Workflow } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { useGraphMotion } from '@/lib/useGraphMotion';
import type { GraphNode } from '@/modules/react-flow-graph/types';
import { eventTask } from '@/lib/executionLinks';
import { workflowEdgeLabel } from './edgeLabels';
import { graphEvents, type useRecording } from './RecordedRun';
import { neighbors, projectRun, type RunProjection } from './runProjection';
import { initialCamera, RunDiagram, type DiagramProps } from './RunDiagram';
import { RunSequence } from './RunSequence';
import styles from './runExplorer.module.css';

type Recording = ReturnType<typeof useRecording>;
type View = 'Layers' | 'Workflow' | 'Sequence';
const modes = { Layers: Layers3, Workflow, Sequence: ArrowLeftRight };

function StarMap({
  selected,
  inspect,
  links,
  receipts,
}: Pick<DiagramProps, 'selected' | 'inspect' | 'receipts'> & {
  links: ReturnType<typeof neighbors>;
}) {
  // High-degree tasks keep every connection in the equivalent list below.
  const visible = links.slice(0, 6);
  const points = visible.map((_, i) => {
    const a = (2 * Math.PI * i) / visible.length + Math.PI;
    return { x: 50 + 36 * Math.cos(a), y: 50 + 36 * Math.sin(a) };
  });
  return (
    <div className={styles.orbit}>
      <svg aria-hidden="true" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="36" />
        <circle cx="50" cy="50" r="26" strokeDasharray="1 2" />
        {visible.map(({ edge, kind }, i) => {
          const p = points[i],
            seen = receipts.has(edge.id);
          const angle = (Math.atan2(p.y - 50, p.x - 50) * 180) / Math.PI;
          return (
            <g
              key={edge.id}
              transform={'rotate(' + angle + ' 50 50)'}
              stroke={seen ? 'var(--run-mint)' : 'var(--run-line)'}
            >
              <path d="M50 50 H86" strokeDasharray={seen ? undefined : '2 2'} />
              <path d={kind === 'input' ? 'M71 48 68 50 71 52' : 'M68 48 71 50 68 52'} />
            </g>
          );
        })}
      </svg>
      <b>{selected?.label}</b>
      {visible.map(({ edge, node, kind }, i) => (
        <button
          type="button"
          key={edge.id}
          aria-label={'Explore ' + kind + ' ' + node.label}
          onClick={() => inspect(node)}
          title={node.label}
          style={{ left: points[i].x + '%', top: points[i].y + '%' }}
        >
          {node.label}
        </button>
      ))}
    </div>
  );
}

function Inspector({
  data,
  selected,
  inspect,
  receipts,
  current,
  children,
}: DiagramProps & { children?: React.ReactNode }) {
  const [stars, setStars] = useState(false);
  const links = selected ? neighbors(data, selected) : [];
  const inputs = links.filter((l) => l.kind === 'input');
  return (
    <aside className={styles.inspector} aria-label="Selected step">
      {selected && (
        <>
          <div className="flex items-center justify-between gap-2">
            <b className="break-words">{selected.label}</b>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={stars}
              onClick={() => setStars(!stars)}
            >
              <Network size={14} />
              Star map
            </Button>
          </div>
          <NativeSelect
            aria-label="Inspect recorded step"
            value={selected.id}
            onChange={(e) => inspect(data.byId.get(e.target.value)!)}
          >
            {data.nodes.map((n) => (
              <option value={n.id} key={n.id}>
                {n.label}
                {n.data?.taskName ? ' · ' + String(n.data.taskName) : ''}
              </option>
            ))}
          </NativeSelect>
          {inputs.length > 0 && (
            <small>
              {inputs.filter((l) => receipts.has(l.edge.id)).length} of {inputs.length} input links
              confirmed
            </small>
          )}
          {stars && (
            <StarMap links={links} receipts={receipts} selected={selected} inspect={inspect} />
          )}
          {links.length > 0 && (
            <div className={styles.neighbors}>
              {links.map(({ node, edge, kind }) => (
                <button
                  key={edge.id}
                  type="button"
                  onClick={() => inspect(node)}
                  aria-label={'Inspect ' + kind + ' ' + node.label}
                  data-active={edge.id === current}
                  title={workflowEdgeLabel(edge)}
                >
                  <span>
                    {kind === 'input' ? '↙' : kind === 'gate' ? '◇' : '↗'} {node.label}
                  </span>
                  <small>
                    {receipts.has(edge.id) ? 'Recorded' : kind === 'gate' ? 'Approval' : kind}
                  </small>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {children}
    </aside>
  );
}

type Props = {
  record: Recording;
  embedded?: boolean;
  children?: React.ReactNode;
  mapped?: ReturnType<typeof graphEvents>;
};
export function RunExplorer({ record, embedded = false, children, mapped }: Props) {
  const { definition, events } = record;
  const data = useMemo(
    () =>
      projectRun(definition, events, mapped ?? (definition ? graphEvents(events, definition) : [])),
    [definition, events, mapped]
  );
  const key = JSON.stringify([
    record.run?.id,
    record.run?.workflow_version_id,
    definition?.id,
    definition?.versioning?.revision,
  ]);
  return (
    <Explorer key={key} data={data} embedded={embedded} record={record}>
      {children}
    </Explorer>
  );
}

function Explorer({ data, record, embedded, children }: Props & { data: RunProjection }) {
  const { player, event } = record;
  const [view, setView] = useState<View>(embedded ? 'Layers' : 'Sequence');
  const [camera, setCamera] = useState(initialCamera);
  const [choice, choose] = useState<{ id: string; event?: string }>();
  const inspect = (node: GraphNode) => choose({ id: node.id, event: event?.id });
  const step = data.rows[player.position - 1];
  const selected =
    (choice && choice.event === event?.id ? data.byId.get(choice.id) : undefined) ??
    step?.node ??
    (!event && !player.missing ? data.nodes[0] : undefined);
  const receipts = useMemo(
    () =>
      new Set(
        data.rows.slice(0, player.position).flatMap((s) => (s.transfer ? [s.transfer.edge.id] : []))
      ),
    [data, player.position]
  );
  const transfer = step?.transfer;
  const current = transfer?.edge.id;
  const motion = useGraphMotion();
  // A receipt can animate only on the frame that advances playback. Returning
  // from Sequence, a late revision or a refetch must not replay a past tick.
  const token = player.arrival && event ? JSON.stringify([event.id, player.arrival]) : '';
  const [tick, setTick] = useState({ token, edge: '', speed: player.speed, view });
  if (tick.token !== token)
    setTick({ token, edge: motion && current ? current : '', speed: player.speed, view });
  else if (tick.edge && (!motion || tick.edge !== current || tick.view !== view))
    setTick({ ...tick, edge: '' });
  const arrival =
    embedded && token && tick.token === token && tick.edge && tick.view === view && motion
      ? tick
      : undefined;
  const diagram = { data, selected, inspect, receipts, current, arrival };
  const spatial = data.layers.length > 0;
  const active = spatial ? view : 'Sequence';
  const label = transfer
    ? 'Recorded transfer from ' + transfer.source.label + ' to ' + transfer.target.label
    : step?.gate
      ? 'Approval requested'
      : (event?.event_type ?? 'Before first event');
  return (
    <div className={styles.explorer} data-assistant-private="">
      <div className={styles.tabs} role="group" aria-label="Recording display">
        {spatial ? (
          (Object.keys(modes) as View[]).map((name) => {
            const Icon = modes[name];
            return (
              <Button
                type="button"
                key={name}
                size="sm"
                variant={active === name ? 'secondary' : 'ghost'}
                aria-pressed={active === name}
                onClick={() => setView(name)}
              >
                <Icon size={15} />
                {name}
              </Button>
            );
          })
        ) : (
          <span>
            {data.dense
              ? 'Dense workflow · Use the step list and sequence'
              : 'Event evidence only · No recorded steps available'}
          </span>
        )}
      </div>
      <div className={styles.grid}>
        <div role="group" aria-label={label} className="min-w-0">
          {active === 'Sequence' ? (
            <RunSequence
              data={data}
              inspect={inspect}
              selected={selected}
              position={player.position}
              seek={player.seek}
            />
          ) : (
            <RunDiagram
              {...diagram}
              camera={camera}
              setCamera={setCamera}
              flat={active === 'Workflow'}
            />
          )}
        </div>
        <Inspector {...diagram}>
          {children ??
            (event && (
              <div className={styles.evidence}>
                <b>{label}</b>
                <p>
                  {eventTask(event)} · {event.timestamp}
                </p>
                <p>{event.source ?? event.actor ?? 'Execution log'}</p>
                <p>{event.id}</p>
              </div>
            ))}
        </Inspector>
      </div>
    </div>
  );
}
