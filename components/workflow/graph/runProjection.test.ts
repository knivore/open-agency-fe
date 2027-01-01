import { it, expect } from 'vitest';
import { dependencyLayers, projectRun } from './runProjection';
import { graphEvents } from './RecordedRun';
import type { WorkflowDefinition } from '@/types/workflows';

it('places a gate before downstream work without changing the task that sent the input', () => {
  const def = {
    id: 'w',
    name: 'Mail',
    task_definitions: [
      { id: 'a', name: 'Review', description: 'Check', human_approval_required: true },
      { id: 'b', name: 'Deliver', description: 'Send', depends_on_task_ids: ['a'] },
    ],
  } as WorkflowDefinition;
  const events = [
    {
      id: 'e',
      sequence: 4,
      execution_id: 'r',
      task_id: 'b',
      event_type: 'task.input.received',
      payload: { source_task_id: 'a', target_task_id: 'b' },
    },
  ];
  const data = projectRun(def, events, graphEvents(events, def));
  expect(data.layers.map((l) => l.map((n) => n.label))).toEqual([
    ['Review'],
    ['Approval required'],
    ['Deliver'],
  ]);
  expect(data.rows[0].transfer?.source.label).toBe('Review');
});

it('keeps every task available on the dense fallback', () => {
  const def = {
    id: 'w',
    name: 'Dense',
    task_definitions: Array.from({ length: 70 }, (_, i) => ({
      id: String(i),
      name: 'Repeated',
      description: 'Work',
    })),
  } as WorkflowDefinition;
  const data = projectRun(def, [], []);
  expect(data.dense).toBe(true);
  expect(data.byId.size).toBe(70);
  expect(data.layers).toEqual([]);
});

it('keeps parallel inputs and cycles together without dropping their outgoing dependencies', () => {
  const ids = ['d', 'b', 'a', 'c', 'e', 'f'];
  const links = [
    ['a', 'c'],
    ['b', 'c'],
    ['c', 'd'],
    ['d', 'c'],
    ['d', 'e'],
  ].map(([source, target]) => ({ source, target }));
  expect(dependencyLayers(ids, links)).toEqual([['a', 'b', 'f'], ['c', 'd'], ['e']]);
  expect(dependencyLayers(ids.reverse(), links.reverse())).toEqual([
    ['a', 'b', 'f'],
    ['c', 'd'],
    ['e'],
  ]);
});

it('matches only receipts on the recorded graph and keeps unknown endpoints local', () => {
  const def = {
    id: 'w',
    name: 'Mail',
    task_definitions: [
      { id: 'a', name: 'Draft', description: 'Write' },
      {
        id: 'b',
        name: 'Review',
        description: 'Check',
        depends_on_task_ids: ['a'],
        human_approval_required: true,
      },
    ],
  } as WorkflowDefinition;
  const receipt = {
    id: 'e',
    sequence: 4,
    execution_id: 'r',
    task_id: 'b',
    event_type: 'task.input.received',
    payload: { source_task_id: 'a', target_task_id: 'b' },
  };
  const events = [
    receipt,
    { ...receipt, id: 'skip', status: 'failed' },
    { ...receipt, id: 'gate', event_type: 'approval.requested' },
    { ...receipt, id: 'missing', payload: { source_task_id: 'gone', target_task_id: 'b' } },
    { ...receipt, id: 'local', event_type: 'task.completed' },
  ];
  const data = projectRun(def, events, graphEvents(events, def));
  expect(data.rows.map((r) => r.transfer?.source.label)).toEqual([
    'Draft',
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expect(data.rows[0].transfer?.target.label).toBe('Review');
  expect(data.rows[2].gate).toBe(true);
  expect(data.layers.map((l) => l.map((n) => n.label))).toEqual([
    ['Draft'],
    ['Review'],
    ['Approval required'],
  ]);
});
