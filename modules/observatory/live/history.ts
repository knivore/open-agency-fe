import { deskTaskTitle } from '@/lib/runs/runPresentation';
import { safeRecordId } from '@/lib/executionLinks';
import type { ExecutionEventRecord, AgentRun } from '@/types/runtime';
import type { Workflow } from '@/types/workflows';
import type { Progress, Work } from './activity';

const labels = new Map(
  Object.entries({
    'execution.started': 'Run started',
    'execution.completed': 'Run completed',
    'execution.failed': 'Run failed',
    'execution.cancelled': 'Run cancelled',
    'execution.resumed': 'Run resumed',
    'task.started': 'Task started',
    'agent.step.completed': 'Step completed',
    'agent.step.failed': 'Step failed',
    'handoff.requested': 'Handoff',
    'handoff.completed': 'Handoff complete',
    'approval.requested': 'Approval requested',
    'approval.granted': 'Approved',
    'approval.rejected': 'Rejected',
  })
);
export const historyTypes = [...labels.keys()];
export type Milestone = {
  source?: { run: string; event: string };
  sequence: number;
  label: string;
  at?: string;
  agent?: string;
  from?: string;
};
const limit = 32;

// Store a short, display-only timeline. The source record can contain tool
// arguments, model output or approval evidence. Those stay in the run workspace.
export function milestone(event: ExecutionEventRecord): Milestone | undefined {
  const label = labels.get(event.event_type);
  if (!label || !Number.isSafeInteger(event.sequence)) return;
  const agent = typeof event.agent_id === 'string' ? event.agent_id : undefined;
  const from = event.payload?.source_agent_id,
    to = event.payload?.target_agent_id;
  const handoff =
    event.event_type.startsWith('handoff.') &&
    typeof from === 'string' &&
    typeof to === 'string' &&
    from !== to &&
    (!agent || agent === to);
  const at =
    event.timestamp && Number.isFinite(Date.parse(event.timestamp)) ? event.timestamp : undefined;
  return {
    // Sequence is only an ordering hint. Never use it to reconstruct a replay URL.
    source:
      safeRecordId(event.execution_id) && safeRecordId(event.id)
        ? { run: event.execution_id, event: event.id }
        : undefined,
    sequence: event.sequence,
    label,
    at,
    agent: handoff ? to : agent,
    from: handoff ? from : undefined,
  };
}

export function mergeHistory(previous: Milestone[] = [], fresh: Milestone[] = []) {
  const unique = new Map([...previous, ...fresh].map((item) => [item.sequence, item]));
  return [...unique.values()].sort((a, b) => b.sequence - a.sequence).slice(0, limit);
}

export function officeRunTitle(run: AgentRun, workflowName?: string) {
  return deskTaskTitle(run) || workflowName || run.workflowId || 'Run ' + run.id;
}

export function recentWork(
  runs: AgentRun[],
  workflows: Workflow[],
  events: ReadonlyMap<string, Progress>
) {
  const names = new Map(workflows.map((w) => [w.id, w.name]));
  return runs
    .flatMap((run): Work[] => {
      const stream = events.get(run.id);
      const status = stream?.terminal ?? run.status;
      if (!['completed', 'failed', 'cancelled'].includes(status)) return [];
      return [
        {
          key: 'run:' + run.id,
          runId: run.id,
          title: officeRunTitle(run, names.get(run.workflowId ?? '')),
          status,
          approval: false,
          endedAt: run.completedAt || stream?.timestamp || run.updatedAt || undefined,
          history: stream?.history,
        },
      ];
    })
    .sort((a, b) => (Date.parse(b.endedAt ?? '') || 0) - (Date.parse(a.endedAt ?? '') || 0))
    .slice(0, 8);
}
