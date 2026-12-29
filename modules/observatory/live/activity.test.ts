import { describe, it, expect } from 'vitest';
import type { ApprovalRequest } from '@/types/conversations';
import type { AgentRun, ExecutionEventRecord } from '@/types/runtime';
import { advance, applyProgress, officeActivity, executionReviews } from './activity';
import { readExecutionFeed } from './executionFeed';

const roster = [
  { id: 'a', name: 'Ada' },
  { id: 'b', name: 'Bea' },
];
const run: AgentRun = { id: 'r', status: 'running', workflowId: 'flow' };
const workflow = {
  id: 'flow',
  name: 'Client brief',
  nodes: [{ id: 'n', name: 'Check', node_type: 'task', task_id: 'draft' }],
  task_definitions: [{ id: 'draft', name: 'Draft', description: '', agent_id: 'b' }],
};
const request = {
  id: 'req',
  status: 'pending',
  summary: 'Publish report',
  requested_by_agent_id: 'a',
} as ApprovalRequest;
const event: ExecutionEventRecord = {
  id: 'e',
  execution_id: 'r',
  sequence: 2,
  event_type: 'agent.step.started',
  agent_id: 'a',
};

describe('live activity', () => {
  it('keeps unknown work visible without using the catalog order as attribution', () => {
    const { work } = officeActivity(
      roster,
      [workflow],
      [run, { ...run, id: 'second', currentNodeId: 'n' }],
      [],
      new Map()
    );
    expect(work.map((w) => w.agentId)).toEqual([undefined, 'b']);
    expect(work[0].title).toBe('Client brief');
  });
  it('uses explicit identities, ignores foreign events and does not carry an old agent across tasks', () => {
    const point = advance('r', undefined, event)!;
    expect(advance('r', point, { ...event, execution_id: 'wrong', sequence: 4 })).toBe(point);
    expect(advance('r', point, { ...event, agent_id: 'b', sequence: 1 })).toBe(point);
    const work = officeActivity(roster, [workflow], [run], [], new Map([['r', point]])).work;
    expect(work[0].agentId).toBe('a');
    expect(
      advance('r', point, { ...event, sequence: 3, event_type: 'task.started', agent_id: null })
        ?.agentId
    ).toBeUndefined();
  });
  it('tracks a request, its resolution and completion in both summary and floor data', () => {
    const waiting = advance('r', undefined, { ...event, event_type: 'approval.requested' })!;
    const events = new Map([['r', waiting]]);
    const runs = applyProgress([run], events);
    expect(runs[0].status).toBe('waiting_for_approval');
    expect(executionReviews(runs, [])).toHaveLength(1);
    const linked = { ...request, metadata: { execution_id: 'r' } };
    expect(executionReviews(runs, [linked])).toHaveLength(0);
    expect(
      officeActivity(roster, [workflow], runs, [linked], events).work.filter((w) => w.approval)
    ).toHaveLength(1);
    events.set(
      'r',
      advance('r', waiting, { ...event, sequence: 3, event_type: 'approval.granted' })!
    );
    expect(applyProgress(runs, events)[0].status).toBe('running');
    events.set(
      'r',
      advance('r', events.get('r'), { ...event, sequence: 4, event_type: 'execution.completed' })!
    );
    expect(officeActivity(roster, [], runs, [], events).work).toEqual([]);
  });
  it('ignores resolved reviews and keeps pending reviews even without a run', () => {
    const { work } = officeActivity(
      roster,
      [],
      [],
      [request, { ...request, id: 'old', status: 'approved' }],
      new Map()
    );
    expect(work).toMatchObject([{ agentId: 'a', title: 'Publish report', approval: true }]);
  });
  it('includes the active main profile once and resolves workflow-only review requesters', () => {
    const { people } = officeActivity(
      roster,
      [{ ...workflow, agent_definitions: [{ id: 'c', name: 'Casey' }] }],
      [],
      [{ ...request, requested_by_agent_id: 'c' }],
      new Map(),
      { agent_id: 'a', name: 'Updated name' }
    );
    expect(people.map((p) => p.name)).toEqual(['Updated name', 'Bea', 'Casey']);
  });
  it('uses newer snapshots over replayed approvals', () => {
    const events = new Map([
      ['r', { sequence: 2, approval: true, approvalAt: '2026-06-20T12:01:00Z' }],
    ]);
    expect(applyProgress([{ ...run, updatedAt: '2026-06-20T12:02:00Z' }], events)[0].status).toBe(
      'running'
    );
  });
  it('decodes named SSE frames across UTF-8 and network boundaries', async () => {
    const line =
      'id: 2\r\nevent: agent.step.started\r\ndata: ' +
      JSON.stringify({ ...event, agent_id: 'Zoë' }) +
      '\r\n\r\n';
    const bytes = new TextEncoder().encode(line + line);
    const stream = new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.from([byte]));
        controller.close();
      },
    });
    const output: ExecutionEventRecord[] = [];
    await readExecutionFeed(
      new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
      (e) => output.push(e)
    );
    expect(output.map((e) => e.agent_id)).toEqual(['Zoë', 'Zoë']);
  });
});
it('ties the visible step to the same assignment as the task owner, without exposing workflow instructions', () => {
  const tasks = [
    ...workflow.task_definitions,
    {
      id: 'send',
      name: 'Send brief',
      agent_id: 'a',
      description: 'private notes',
      instructions: 'private prompt',
    },
  ];
  const flow = { ...workflow, task_definitions: tasks };
  const snapshot = {
    ...run,
    currentNodeId: 'n',
    triggerType: 'schedule',
    updatedAt: '2026-04-02T12:15:00Z',
  };
  const data = (timestamp: string) =>
    officeActivity(
      roster,
      [flow],
      [snapshot],
      [],
      new Map([['r', { timestamp, sequence: 1, taskId: 'send' }]])
    ).work[0];
  expect(data('2026-04-02T12:14:59Z')).toMatchObject({ agentId: 'b', step: 'Draft' });
  expect(data('2026-04-02T12:15:01Z')).toMatchObject({
    agentId: 'a',
    step: 'Send brief',
    origin: 'Scheduled run',
  });
  expect(JSON.stringify(data('2026-04-02T12:15:01Z'))).not.toContain('private');
});

it('drops the previous step when a handoff has a new owner and no matching task', () => {
  const data = officeActivity(
    roster,
    [workflow],
    [{ ...run, currentNodeId: 'n' }],
    [],
    new Map([['r', { sequence: 2, agentId: 'a', timestamp: '2026-04-02T12:15:01Z' }]])
  ).work[0];
  expect(data.agentId).toBe('a');
  expect(data.step).toBeUndefined();
});

it('clears the previous task on live transfer and respects a newer snapshot with an implicit owner', () => {
  const prev = advance('r', undefined, { ...event, agent_id: 'b', task_id: 'draft' });
  const reassigned = advance('r', prev, {
    ...event,
    sequence: 3,
    event_type: 'handoff.requested',
    agent_id: 'a',
    timestamp: '2026-04-02T12:15:00Z',
    payload: { source_agent_id: 'b', target_agent_id: 'a' },
  })!;
  const assigned = (updatedAt: string) =>
    officeActivity(
      roster,
      [workflow],
      [{ ...run, currentNodeId: 'n', updatedAt }],
      [],
      new Map([['r', reassigned]])
    ).work[0];
  expect(assigned('2026-04-02T12:14:59Z').step).toBeUndefined();
  expect(assigned('2026-04-02T12:14:59Z').agentId).toBe('a');
  expect(assigned('2026-04-02T12:15:01Z')).toMatchObject({ agentId: 'b', step: 'Draft' });
});

it('preserves the reviewer’s own role and hides unrelated step details on a linked approval', () => {
  const { work } = officeActivity(
    roster,
    [workflow],
    [{ ...run, currentNodeId: 'n' }],
    [{ ...request, metadata: { execution_id: 'r' } }],
    new Map()
  );
  expect(work[0]).toMatchObject({ agentId: 'a', approval: true });
  expect(work[0].step).toBeUndefined();
  expect(work[1]).toMatchObject({ agentId: 'b', step: 'Draft' });
});

it('keeps a task started before its first agent step arrives', () => {
  const started = advance('r', undefined, {
    ...event,
    event_type: 'task.started',
    task_id: 'draft',
    agent_id: undefined,
  });
  const step = advance('r', started, {
    ...event,
    sequence: 3,
    event_type: 'agent.step.started',
    task_id: undefined,
    agent_id: 'b',
  });
  expect(step).toMatchObject({ taskId: 'draft', agentId: 'b' });
});
