import { useState } from 'react';
import { UsersRound, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { AgentRun, ExecutionEventRecord } from '@/types/runtime';
import { recordedTransfer } from '@/components/workflow/graph/flowTrace';
import type { Workflow } from '@/types/workflows';
import { orderedEvents, safeRecordId } from '@/lib/executionLinks';
import { runPath } from '@/components/workspace/dashboard';
import styles from './console.module.css';
import { AgentSignal, signalColors } from './AgentSignal';
import type { VoiceMeters } from './VoiceRing';
import type { InsightRequest } from './voiceWindowState';

// These are workflow rosters, not claims that each member is executing the current step.
export function teamDestinations(
  workflows: Workflow[] = [],
  runs: AgentRun[] = []
) {
  const active = new Map<string, AgentRun[]>();
  for (const run of runs) {
    if (
      !safeRecordId(run.id) ||
      !run.workflowId ||
      ['completed', 'cancelled', 'failed'].includes(run.status)
    )
      continue;
    const group = active.get(run.workflowId) ?? [];
    group.push(run);
    active.set(run.workflowId, group);
  }
  return workflows
    .flatMap((workflow) => {
      const roster =
        workflow.agent_definitions?.filter((a) => a.name?.trim()) ?? [];
      const members = roster.map((a) => a.name.trim());
      if (!members.length || !safeRecordId(workflow.id)) return [];
      return [
        {
          id: workflow.id,
          name: workflow.name || workflow.id,
          members,
          roles: roster.map((a) => a.role?.trim()),
          ids: roster.map((a) => a.id),
          colors: signalColors(roster.map((a) => a.id)),
          runs: active.get(workflow.id) ?? [],
        },
      ];
    })
    .sort(
      (a, b) => b.runs.length - a.runs.length || a.name.localeCompare(b.name)
    );
}

function recordedHandoff(
  group: Pick<Team, 'ids'>,
  runId: string,
  event: ExecutionEventRecord
) {
  const data = event.payload;
  if (
    !data ||
    typeof data.source_agent_id !== 'string' ||
    typeof data.target_agent_id !== 'string' ||
    typeof data.edge_id !== 'string'
  )
    return;
  const from = group.ids.indexOf(data.source_agent_id);
  const to = group.ids.indexOf(data.target_agent_id);
  if (
    from < 0 ||
    to < 0 ||
    from === to ||
    new Set(group.ids).size !== group.ids.length
  )
    return;
  if (
    !recordedTransfer({
      id: event.id,
      type: event.event_type,
      timestamp: event.timestamp ?? '',
      edgeId: data.edge_id,
      status: event.status ?? undefined,
      payload: { status: typeof data.status === 'string' ? data.status : null },
      metadata: {
        recorded: true,
        executionId: runId,
        sequence: event.sequence,
      },
    })
  )
    return;
  return { key: runId + ':' + event.id, from, to };
}

export type Team = ReturnType<typeof teamDestinations>[number];
type Handoff = ReturnType<typeof recordedHandoff>;
type Activity = {
  speaking?: number;
  handoff?: Handoff;
  current?: { index: number; label: string };
};

export function latestHandoff(
  group: Team,
  runId: string,
  events: ExecutionEventRecord[]
) {
  for (const event of orderedEvents(runId, events).reverse()) {
    if (event.workflow_id && event.workflow_id !== group.id) continue;
    const pair = recordedHandoff(group, runId, event);
    if (pair) return { ...pair, event };
  }
}

export function recordedActivity(
  group: Pick<Team, 'id' | 'ids'>,
  run: Pick<AgentRun, 'id' | 'status'>,
  events: ExecutionEventRecord[]
): Activity {
  const event = orderedEvents(run.id, events).at(-1);
  if (!event || (event.workflow_id && event.workflow_id !== group.id))
    return {};
  if (/^handoff[._]/i.test(event.event_type)) {
    return { handoff: recordedHandoff(group, run.id, event) };
  }
  // Only the latest event can describe present work. Never infer the speaker
  // from the current workflow definition, which may have changed since dispatch.
  const id = event.agent_id;
  if (!id) return {};
  const index = group.ids.indexOf(id);
  if (index < 0 || index !== group.ids.lastIndexOf(id)) return {};
  if (
    run.status === 'waiting_for_approval' &&
    event.event_type === 'approval.requested'
  )
    return { current: { index, label: 'Awaiting approval' } };
  if (
    run.status === 'running' &&
    (!event.status || event.status === 'running') &&
    /^(task|agent|step)[._]started$/.test(event.event_type)
  )
    return { current: { index, label: 'Working' } };
  return {};
}

// Keep each name in a fixed slot as the timeline updates. Only displace
// a visible participant when a recorded event concerns someone off screen.
function participants(count: number, { handoff, current, speaking }: Activity) {
  const slots = Array.from({ length: Math.min(count, 6) }, (_, i) => i);
  const pinned = handoff
    ? [handoff.from, handoff.to]
    : current
      ? [current.index]
      : [];
  if (speaking !== undefined) pinned.push(speaking);
  for (const index of pinned) {
    if (!slots.includes(index))
      slots[slots.findLastIndex((i) => !pinned.includes(i))] = index;
  }
  return slots.map((index, i) => {
    const angle =
      (2 * Math.PI * i) / slots.length +
      (slots.length === 4
        ? -Math.PI / 4
        : slots.length % 2 && slots.length > 1
          ? -Math.PI / 2
          : 0);
    const state =
      index === speaking
        ? 'Speaking'
        : index === handoff?.from
          ? 'Sent'
          : index === handoff?.to
            ? 'Received'
            : index === current?.index
              ? current.label
              : 'Assigned';
    return {
      index,
      state,
      x: 50 + 36 * Math.cos(angle),
      y: 50 + 39 * Math.sin(angle),
    };
  });
}

export function VoiceConstellation({
  group,
  handoff,
  current,
  speaking,
  meters,
  onInspect,
}: Activity & {
  group: Team;
  meters?: VoiceMeters;
  onInspect?: (request: InsightRequest) => void;
}) {
  const [selected, setSelected] = useState<string>();
  const points = participants(group.members.length, {
    handoff,
    current,
    speaking,
  });
  const chosen = points.find((p) => group.ids[p.index] === selected);
  const from = points.findIndex((p) => p.index === handoff?.from);
  const to = points.findIndex((p) => p.index === handoff?.to);
  const sweep =
    (to - from + points.length) % points.length <= points.length / 2;
  const remaining = group.members.flatMap((name, i) =>
    points.some((p) => p.index === i)
      ? []
      : [{ name, id: group.ids[i], role: group.roles[i] }]
  );
  // Route the transfer inside the orbit so it clears other agents and labels.
  const pathPoint = (i: number, scale = 1) => {
    const { x, y } = points[i];
    return [50 + (x - 50) * scale, 50 + (y - 50) * scale].join(' ');
  };
  const inset = 0.71;
  return (
    <>
      <div
        className={styles.constellation}
        role="group"
        aria-label={group.name + ' agents'}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
          fill="none"
        >
          <ellipse cx="50" cy="50" rx="36" ry="39" strokeDasharray="1 6" />
          {points.map((p) => (
            <line key={p.index} x1="50" y1="50" x2={p.x} y2={p.y} />
          ))}
          {handoff && from >= 0 && to >= 0 && (
            <path
              key={handoff.key}
              className={styles.arc}
              pathLength="1"
              d={`M${pathPoint(from)} L${pathPoint(from, inset)} A${36 * inset} ${39 * inset} 0 0 ${sweep ? 1 : 0} ${pathPoint(to, inset)} L${pathPoint(to)}`}
            />
          )}
        </svg>
        {points.map(({ index, state, x, y }) => {
          const name = group.members[index];
          const id = group.ids[index];
          return (
            <button
              key={index}
              type="button"
              className={styles.member}
              data-active={state !== 'Assigned' || undefined}
              aria-pressed={selected === id}
              data-above={y < 49 || undefined}
              title={[name, group.roles[index], state]
                .filter(Boolean)
                .join(' · ')}
              aria-label={
                name +
                ' · ' +
                state +
                (group.roles[index] ? ' · ' + group.roles[index] : '')
              }
              style={{ left: x + '%', top: y + '%' }}
              onClick={() => setSelected(selected === id ? undefined : id)}
            >
              <AgentSignal
                color={group.colors[index]}
                role={group.roles[index]}
                state={state}
                meters={meters}
              />
              <span className={styles.identity}>
                <strong>{name}</strong>
                <small>
                  {state === 'Assigned' ? group.roles[index] || state : state}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      <div className={styles.readout}>
        <p aria-live="polite">
          {chosen ? (
            <>
              <strong>{group.members[chosen.index]}</strong>
              {group.roles[chosen.index] &&
                ' · ' + group.roles[chosen.index]} · {chosen.state}
            </>
          ) : handoff ? (
            <>
              Recorded handoff ·{' '}
              <strong>
                {group.members[handoff.from]} → {group.members[handoff.to]}
              </strong>
            </>
          ) : (
            <>
              <strong>{group.name}</strong> · {group.members.length}{' '}
              {group.members.length === 1 ? 'agent' : 'agents'}
            </>
          )}
        </p>
        {onInspect && (chosen || handoff || group.runs.length > 0) && (
          <button
            type="button"
            className={styles.inspect}
            onClick={() =>
              onInspect(
                chosen
                  ? { kind: 'agent', name: group.members[chosen.index] }
                  : { kind: handoff ? 'handoff' : 'progress' }
              )
            }
          >
            {chosen ? 'View agent' : handoff ? 'View handoff' : 'View progress'}
            <ArrowUpRight size={14} aria-hidden />
          </button>
        )}
        {remaining.length > 0 && (
          <details>
            <summary>
              {remaining.length} more{' '}
              {remaining.length === 1 ? 'agent' : 'agents'}
            </summary>
            <ul>
              {remaining.map(({ name, id, role }) => (
                <li key={id}>
                  <strong>{name}</strong>
                  {role && ' · ' + role}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </>
  );
}

export function VoiceTeams({
  groups,
  focus,
  onSelect,
}: {
  groups: Team[];
  focus?: Team;
  onSelect: (id: string) => void;
}) {
  return (
    <ul className={styles.teams} aria-label="Teams by workflow">
      {groups.map(({ id, name, members, runs }) => (
        <li key={id}>
          {groups.length > 1 && (
            <button
              type="button"
              aria-pressed={focus?.id === id}
              onClick={() => onSelect(id)}
            >
              <UsersRound size={16} aria-hidden />
              {name}
            </button>
          )}
          {runs.length ? (
            runs.map((run) => (
              <Link
                key={run.id}
                href={runPath(run.id)}
                aria-label={name + ' · ' + members.join(', ') + ' · ' + run.id}
              >
                <span>{groups.length > 1 ? run.id : name}</span>
                <small>
                  {run.status.replaceAll('_', ' ')}{' '}
                  <ArrowUpRight size={14} aria-hidden />
                </small>
              </Link>
            ))
          ) : (
            <Link
              href={'/workflows/' + encodeURIComponent(id)}
              aria-label={
                name + ' · ' + members.join(', ') + ' · Open workflow'
              }
            >
              <span>{groups.length > 1 ? members.join(' · ') : name}</span>
              <small>
                Open workflow <ArrowUpRight size={14} aria-hidden />
              </small>
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
