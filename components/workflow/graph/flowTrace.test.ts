import { expect, it } from 'vitest';
import { simulationSteps, recordedTransfer } from './flowTrace';
const edge = (source: string, target: string) => ({
  source,
  target,
  id: source + target,
  type: 'workflow.dependency',
});
const edges = [edge('a', 'b'), edge('a', 'c'), edge('b', 'd'), edge('c', 'd'), edge('d', 'e')];
const nodes = 'abcde'
  .split('')
  .map((id) => ({ id, label: id, type: 'workflow.task', data: { taskId: id } }));
it('previews a split and join and halts at an approval without firing delivery', () => {
  expect(
    simulationSteps(
      nodes.map((n) =>
        n.id === 'd' ? { ...n, data: { ...n.data, humanApprovalRequired: true } } : n
      ),
      edges
    )
  ).toEqual([
    ['ab', 'ac'],
    ['bd', 'cd'],
  ]);
});
it('does not fabricate conditional, missing or cyclic transfers', () => {
  expect(
    simulationSteps(nodes, [
      { ...edge('a', 'b'), type: 'workflow.condition' },
      edge('b', 'c'),
      edge('z', 'd'),
      edge('d', 'e'),
    ])
  ).toEqual([]);
  expect(simulationSteps(nodes, [...edges, edge('d', 'a')])).toEqual([]);
});
it('requires actual transfer evidence and excludes projected, blocked and skipped events', () => {
  const e = {
    id: 'a',
    type: 'task.input.received',
    timestamp: 'now',
    edgeId: 'ab',
    metadata: { recorded: true, executionId: 'r', sequence: 2 },
  };
  expect(recordedTransfer(e)).toBe('ab');
  for (const type of [
    'approval.requested',
    'handoff.requested',
    'transfer.started',
    'task.input.received.pending',
    'task.skipped',
    'task.failed',
    'task.waiting',
    'task.started',
  ])
    expect(recordedTransfer({ ...e, type })).toBeUndefined();
  expect(recordedTransfer({ ...e, metadata: {} })).toBeUndefined();
});
