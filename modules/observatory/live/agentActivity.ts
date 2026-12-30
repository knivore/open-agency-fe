import type { AgentRun } from '@/types/runtime';
import type { Workflow } from '@/types/workflows';
import { assignedAgent, type Progress, type Work } from './activity';
import { recentWork } from './history';

export function agentActivity(
  id: string,
  runs: AgentRun[],
  workflows: Workflow[],
  events: ReadonlyMap<string, Progress>,
  work: Work[]
) {
  const definitions = new Map(workflows.map((w) => [w.id, w]));
  // Filter before the office-wide limit. Workflow membership alone does not
  // mean an agent actually participated in a run.
  const related = runs.filter((run) => {
    const progress = events.get(run.id);
    const participants = run.metadata?.agent_ids;
    return (
      (Array.isArray(participants) && participants.includes(id)) ||
      progress?.history?.some((h) => h.agent === id || h.from === id) ||
      assignedAgent(run, definitions.get(run.workflowId ?? ''), progress) === id
    );
  });
  const finished = recentWork(related, workflows, events);
  const milestones = work.flatMap((item): Work[] => {
    if (!item.runId || item.key.startsWith('approval:')) return [];
    return (item.history ?? [])
      .filter((h) => h.agent === id || h.from === id)
      .map((h) => ({
        key: item.key + ':' + h.sequence,
        runId: item.runId,
        title: item.title,
        status: h.label,
        endedAt: h.at,
        approval: false,
      }));
  });
  return [...milestones, ...finished]
    .sort(
      (a, b) =>
        (Date.parse(b.endedAt ?? '') || 0) - (Date.parse(a.endedAt ?? '') || 0)
    )
    .slice(0, 5);
}
