import Link from 'next/link';
import type { AgentRun } from '@/types/runtime';
import type { Workflow } from '@/types/workflows';
import { safeRecordId } from '@/lib/executionLinks';
import { runPath } from '@/components/workspace/dashboard';
import styles from './console.module.css';

// These are workflow rosters, not claims that each member is executing the current step.
export function teamDestinations(workflows: Workflow[] = [], runs: AgentRun[] = []) {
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
      const members =
        workflow.agent_definitions?.flatMap((a) => (a.name?.trim() ? [a.name.trim()] : [])) ?? [];
      if (!members.length || !safeRecordId(workflow.id)) return [];
      return [
        {
          id: workflow.id,
          name: workflow.name || workflow.id,
          members,
          runs: active.get(workflow.id) ?? [],
        },
      ];
    })
    .sort((a, b) => b.runs.length - a.runs.length || a.name.localeCompare(b.name));
}

export function VoiceTeams({
  groups,
  orbit = false,
}: {
  groups: ReturnType<typeof teamDestinations>;
  orbit?: boolean;
}) {
  if (orbit) {
    const visible = groups.slice(0, 8);
    return (
      <svg className={styles.constellation} viewBox="0 0 100 100" aria-hidden>
        <circle
          cx="50"
          cy="50"
          r="45"
          fill="none"
          stroke="currentColor"
          strokeDasharray=".35 1.4"
          strokeWidth=".3"
        />
        {visible.map((group, i) => (
          <g
            key={group.id}
            transform={`rotate(${(360 * i) / visible.length + 45} 50 50)`}
            opacity={group.runs.length ? 1 : 0.55}
          >
            <path d="M50 13V5" stroke="currentColor" strokeWidth=".25" />
            <circle cx="50" cy="5" r="3.6" fill="currentColor" opacity=".15" />
            <circle cx="50" cy="5" r="1.65" fill="currentColor" />
            {group.members.slice(0, 5).map((_, j) => (
              <circle
                key={j}
                cx="50"
                cy="1.5"
                r=".52"
                fill="currentColor"
                transform={`rotate(${j * 60 - 120} 50 5)`}
              />
            ))}
          </g>
        ))}
      </svg>
    );
  }
  return (
    <ul className={styles.teams} aria-label="Teams by workflow">
      {groups.map(({ id, name, members, runs }) => (
        <li key={id}>
          <strong>{name}</strong>
          {runs.length ? (
            runs.map((run) => (
              <Link key={run.id} href={runPath(run.id)} className={styles.run}>
                <span>{members.join(' · ')}</span>
                <small>
                  {run.status.replaceAll('_', ' ')} · {run.id}
                </small>
              </Link>
            ))
          ) : (
            <Link href={'/workflows/' + encodeURIComponent(id)} className={styles.run}>
              <span>{members.join(' · ')}</span>
              <small>Open workflow</small>
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
