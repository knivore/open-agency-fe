import { deskTaskTitle } from '@/lib/runs/runPresentation';
import { milestone, mergeHistory, officeRunTitle, type Milestone } from './history';
import type { Agent, AgentDefinition } from '@/types/agents';
import { departmentFor, type Department } from './departments';
import type { ApprovalRequest } from '@/types/conversations';
import type { AgentRun, ExecutionEventRecord } from '@/types/runtime';
import type { Workflow, WorkflowNode } from '@/types/workflows';

export interface Handoff {
  from: string;
  to: string;
  sequence: number;
  timestamp: string;
  completed: boolean;
}

export interface Progress {
  history?: Milestone[];
  handoff?: Handoff;
  sequence: number;
  agentId?: string;
  taskId?: string;
  timestamp?: string;
  approval?: boolean;
  terminal?: 'completed' | 'failed' | 'cancelled';
  approvalAt?: string;
}

// Keep only attribution and lifecycle data. Event payloads may include prompts or tool output.
export function advance(
  runId: string,
  previous: Progress | undefined,
  event: ExecutionEventRecord
) {
  if (
    event?.execution_id !== runId ||
    !Number.isSafeInteger(event.sequence) ||
    event.sequence <= (previous?.sequence ?? -1) ||
    typeof event.event_type !== 'string'
  )
    return previous;
  const type = event.event_type;
  const next: Progress = { ...previous, sequence: event.sequence };
  const entry = milestone(event);
  if (entry) next.history = mergeHistory(previous?.history, [entry]);
  // The native emitter uses the sender's display name as actor and the recipient
  // ID as agent_id. Only the explicit edge can identify both participants.
  const transfer = type === 'handoff.requested' || type === 'handoff.completed';
  const from = event.payload?.source_agent_id,
    to = event.payload?.target_agent_id;
  if (
    transfer &&
    typeof from === 'string' &&
    typeof to === 'string' &&
    from &&
    to &&
    from !== to &&
    (!event.agent_id || event.agent_id === to) &&
    event.timestamp &&
    Number.isFinite(Date.parse(event.timestamp))
  ) {
    next.handoff = {
      from,
      to,
      sequence: event.sequence,
      timestamp: event.timestamp,
      completed: type === 'handoff.completed',
    };
  } else if (transfer) delete next.handoff;
  const agent = event.agent_id || (transfer ? next.handoff?.to : undefined);
  if (next.handoff && agent && agent !== next.handoff.to) delete next.handoff;
  if (type === 'task.started' || type === 'agent.step.started' || agent || event.task_id) {
    const changedTask =
      type === 'task.started' || (event.task_id && event.task_id !== previous?.taskId);
    next.agentId = agent || (changedTask ? undefined : previous?.agentId);
    const changedOwner = agent && (transfer || previous?.agentId) && previous?.agentId !== agent;
    next.taskId = event.task_id || (changedTask || changedOwner ? undefined : previous?.taskId);
    next.timestamp = event.timestamp;
  }
  if (type.startsWith('approval.') || type === 'execution.resumed')
    next.approvalAt = event.timestamp;
  if (type === 'approval.requested') next.approval = true;
  if (type === 'approval.granted' || type === 'approval.rejected' || type === 'execution.resumed')
    next.approval = false;
  if (type === 'execution.completed') next.terminal = 'completed';
  if (type === 'execution.failed') next.terminal = 'failed';
  if (type === 'execution.cancelled') next.terminal = 'cancelled';
  // Completion can be emitted by the runner without an actor. The previous
  // step timestamp would make a freshly completed long run look historical.
  if (next.terminal && !previous?.terminal) next.timestamp = event.timestamp;
  return next;
}

export type FlowStep = { name: string; agentId?: string };
export type Flow = { before: FlowStep[]; current: FlowStep; after: FlowStep[] };

export interface Work {
  flow?: Flow;
  step?: string;
  origin?: string;
  workflowId?: string;
  project?: { floor: string; room: string };
  history?: Milestone[];
  endedAt?: string;
  reviewId?: string;
  key: string;
  title: string;
  status: string;
  agentId?: string;
  runId?: string;
  handoff?: Handoff;
  approval: boolean;
}

export type Person = Pick<Agent, 'id' | 'name' | 'role' | 'description'> &
  Pick<AgentDefinition, 'objective' | 'metadata'> & { config?: Agent['config']; enabled?: boolean };
export type Resident = { id: string; department: Department; main?: true };
export interface OfficeActivity {
  people: Person[];
  residents: Resident[];
  work: Work[];
}

export function approvalRunId(request: ApprovalRequest) {
  const id =
    request.metadata?.execution_id ??
    request.proposed_payload?.execution_id ??
    (request.target_type === 'execution' ? request.target_id : undefined);
  return typeof id === 'string' ? id : undefined;
}

// Use the same live state for the dashboard totals, review links, and sprites.
export function applyProgress(runs: AgentRun[], events: ReadonlyMap<string, Progress>) {
  return runs.map((run): AgentRun => {
    const event = events.get(run.id);
    if (!event) return run;
    if (event.terminal) return { ...run, status: event.terminal };
    if (
      event.approval === undefined ||
      Date.parse(event.approvalAt ?? '') < Date.parse(run.updatedAt ?? '')
    )
      return run;
    if (event.approval) return { ...run, status: 'waiting_for_approval' };
    return run.status === 'waiting_for_approval' ? { ...run, status: 'running' } : run;
  });
}

export function executionReviews(runs: AgentRun[], pending: ApprovalRequest[]) {
  const linked = new Set(
    pending
      .filter((a) => a.status === 'pending')
      .map(approvalRunId)
      .filter(Boolean)
  );
  return runs.filter((r) => r.status === 'waiting_for_approval' && !linked.has(r.id));
}

// Resolve the label and owner together. A newer task can precede the next node snapshot.
function assignment(run: AgentRun, workflow?: Workflow | null, progress?: Progress) {
  const node = workflow?.nodes?.find((n) => n.id === run.currentNodeId);
  const snapshotTask = node?.task_id
    ? workflow?.task_definitions?.find((t) => t.id === node.task_id)
    : undefined;
  const snapshotOwner = node?.agent_id || snapshotTask?.agent_id;
  // A newer node snapshot wins over a replay from an earlier task in the same execution.
  const previousTask =
    node &&
    progress &&
    ((node.task_id && progress.taskId && node.task_id !== progress.taskId) ||
      (snapshotOwner && snapshotOwner !== progress.agentId)) &&
    // A missing snapshot timestamp is not evidence against a dated live event.
    (!Number.isFinite(Date.parse(progress.timestamp ?? '')) ||
      Date.parse(progress.timestamp ?? '') <= Date.parse(run.updatedAt ?? ''));
  const live = previousTask ? undefined : progress;
  const sameTask = !live?.taskId || node?.task_id === live.taskId;
  const task = sameTask
    ? snapshotTask
    : workflow?.task_definitions?.find((t) => t.id === live?.taskId);
  const owner = (sameTask ? node?.agent_id : undefined) || task?.agent_id;
  // Only server-created desk tasks have a single guaranteed assignee before
  // the first task.started event. General workflow membership is ambiguous.
  const ids = run.metadata?.agent_ids;
  const deskOwner = deskTaskTitle(run) && Array.isArray(ids) && ids.length === 1 &&
    typeof ids[0] === 'string' ? ids[0] : undefined;
  const agentId = live?.agentId || owner || deskOwner;
  // A handoff event can change the owner without identifying the recipient's task.
  const differentOwner = live?.agentId && owner !== live.agentId;
  const step =
    differentOwner && !live.taskId
      ? undefined
      : task?.name?.trim() || (sameTask ? node?.name?.trim() : undefined);
  const matching =
    !sameTask && live?.taskId
      ? workflow?.nodes?.filter((n) => n.task_id === live.taskId)
      : undefined;
  const current =
    differentOwner && !live?.taskId
      ? undefined
      : sameTask
        ? node
        : matching?.length === 1
          ? matching[0]
          : undefined;
  return { agentId, step, current };
}

// Edges are possibilities, never proof that a node ran. Do not walk through
// conditions or expose configuration, expressions or unrelated branches.
function flowFor(
  workflow: Workflow | undefined,
  current?: WorkflowNode,
  agentId?: string
): Flow | undefined {
  if (!workflow?.edges?.length || !current) return;
  const before = new Set<string>(),
    after = new Set<string>();
  for (const { source_node_id: a, target_node_id: b } of workflow.edges) {
    if (a === b) continue;
    if (b === current.id) before.add(a);
    if (a === current.id) after.add(b);
  }
  if (!before.size && !after.size) return;
  const result: Flow = { before: [], after: [], current: { name: current.name, agentId } };
  const tasks = new Map(workflow.task_definitions?.map((t) => [t.id, t]));
  for (const node of workflow.nodes ?? []) {
    if (!before.has(node.id) && !after.has(node.id) && node.id !== current.id) continue;
    const task = node.task_id ? tasks.get(node.task_id) : undefined;
    const step = {
      name: task?.name?.trim() || node.name?.trim() || 'Workflow step',
      agentId: node.agent_id || task?.agent_id || undefined,
    };
    if (before.has(node.id)) result.before.push(step);
    if (after.has(node.id)) result.after.push(step);
    if (node.id === current.id) result.current = { ...step, agentId };
  }
  if (result.before.length || result.after.length) return result;
}

export function assignedAgent(run: AgentRun, workflow?: Workflow | null, progress?: Progress) {
  return assignment(run, workflow, progress).agentId;
}

const deskOrigin = 'Assigned at desk';

// Keep the full title on run links, but avoid repeating the assignee on the wall.
export function workDetail(work: Work, assignee: string) {
  if (work.step) return work.step;
  const prefix = assignee + ' · ';
  return assignee && work.origin === deskOrigin && work.title.startsWith(prefix)
    ? work.title.slice(prefix.length) || work.title
    : work.title;
}

function runOrigin(trigger: AgentRun['triggerType']) {
  switch (trigger) {
    case 'scheduled':
    case 'schedule':
      return 'Scheduled run';
    case 'desk_task':
      return deskOrigin;
    case 'manual':
      return 'Started manually';
    case 'webhook':
      return 'Webhook triggered';
    case 'event':
      return 'Event triggered';
    case 'api':
      return 'API request';
  }
}

export function residentRoster(agents: Person[], profile?: Record<string, unknown> | null) {
  const people = new Map(agents.filter((a) => a.enabled !== false).map((a) => [a.id, a]));
  const mainId = profile?.enabled === false ? undefined : profile?.agent_id;
  // The monitor can identify the main agent even when the catalog omits that profile.
  if (
    profile?.enabled !== false &&
    typeof profile?.agent_id === 'string' &&
    profile.agent_id &&
    typeof profile.name === 'string'
  ) {
    const id = profile.agent_id;
    people.set(id, { ...people.get(id), id, name: profile.name });
  }
  // Workflow-local agents and reviewers come and go with their runs. Only
  // catalog staff and the enabled main profile should own permanent desks.
  const residents = [...people.values()]
    .map((person) => ({
      id: person.id,
      department: departmentFor(person, person.id === mainId),
      ...(person.id === mainId && { main: true as const }),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { people, residents };
}

export function officeActivity(
  agents: Person[],
  workflows: Workflow[],
  runs: AgentRun[],
  requests: ApprovalRequest[],
  events: ReadonlyMap<string, Progress>,
  profile?: Record<string, unknown> | null
): OfficeActivity {
  const { people, residents } = residentRoster(agents, profile);
  const definitions = new Map(workflows.map((w) => [w.id, w]));
  const pending = requests.filter((a) => a.status === 'pending');
  const work: Work[] = [];
  const waiting = new Set(executionReviews(runs, pending).map((r) => r.id));
  for (const run of runs) {
    const progress = events.get(run.id);
    if (progress?.terminal || ['completed', 'failed', 'cancelled'].includes(run.status)) continue;
    const workflow = definitions.get(run.workflowId ?? '');
    const { agentId, step, current } = assignment(run, workflow, progress);
    const assigned = workflow?.agent_definitions?.find((a) => a.id === agentId);
    if (assigned && !people.has(assigned.id)) people.set(assigned.id, assigned);
    if (agentId && progress?.agentId === agentId && !people.has(agentId)) {
      people.set(agentId, { id: agentId, name: agentId });
    }
    const approval = waiting.has(run.id);
    const handoff = progress?.handoff?.to === agentId ? progress?.handoff : undefined;
    if (handoff && !people.has(handoff.from)) {
      const source = workflow?.agent_definitions?.find((a) => a.id === handoff.from);
      people.set(handoff.from, source ?? { id: handoff.from, name: handoff.from });
    }
    work.push({
      flow: flowFor(workflow, current, agentId),
      history: progress?.history,
      handoff,
      key: 'run:' + run.id,
      step,
      origin: runOrigin(run.triggerType),
      workflowId: run.workflowId ?? undefined,
      title: officeRunTitle(run, workflow?.name),
      status: approval ? 'Awaiting approval' : run.status.replaceAll('_', ' '),
      agentId,
      runId: run.id,
      approval,
    });
  }
  for (const request of pending) {
    const linked = work.find((w) => w.runId && w.runId === approvalRunId(request));
    // Keep a linked run selected as its review opens. The request itself owns
    // the review action, even if a workflow agent has since moved on.
    if (linked && !linked.reviewId) linked.reviewId = request.id;
    const related =
      !request.requested_by_agent_id || request.requested_by_agent_id === linked?.agentId
        ? linked
        : undefined;
    work.push({
      reviewId: request.id,
      flow: related?.flow,
      history: linked?.history,
      step: related?.step,
      runId: linked?.runId,
      workflowId: linked?.workflowId,
      key: 'approval:' + request.id,
      title: request.summary || request.approval_type.replaceAll('_', ' '),
      status: 'Awaiting approval',
      approval: true,
      agentId: request.requested_by_agent_id || linked?.agentId,
    });
  }
  // An approval may outlive its execution and refer to a workflow-only agent.
  const requesters = new Set(pending.map((request) => request.requested_by_agent_id));
  for (const workflow of workflows) {
    for (const agent of workflow.agent_definitions ?? []) {
      if (requesters.has(agent.id) && !people.has(agent.id)) people.set(agent.id, agent);
    }
  }
  work.sort(
    (a, b) =>
      Number(b.approval) - Number(a.approval) ||
      Number(b.key.startsWith('approval:')) - Number(a.key.startsWith('approval:'))
  );
  return { residents, people: [...people.values()].sort((a, b) => a.id.localeCompare(b.id)), work };
}
