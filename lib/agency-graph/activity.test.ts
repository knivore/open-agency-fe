import { expect, it } from 'vitest';
import { activityGroups, runLinks, inputEdges } from './activity';
const event = (execution_id: string, id: string, parent_event_id: string | null = null) => ({
  id: execution_id + id,
  label: 'Check',
  type: 'ExecutionEvent',
  data: {
    execution_id,
    event_id: id,
    workflow_id: 'flow',
    parent_event_id,
    trace_id: 'same',
    event_type: 'task.started',
  },
});
const nodes = [
  event('277', 'same'),
  event('277', 'next', 'same'),
  event('284', 'same'),
  event('284', 'other', 'same'),
];
const doc = { schemaVersion: '1', nodes, edges: [] };
it('requires a unique visible run owner for projected events without an execution id', () => {
  const projection = {
    ...doc,
    nodes: [
      { id: 'run:a', type: 'Run', label: 'A' },
      { id: 'run:b', type: 'Run', label: 'B' },
      { id: 'local', type: 'ExecutionEvent', label: 'Sent', data: { source_record_id: 'event' } },
    ],
    edges: [{ id: 'emits', type: 'EMITTED_EVENT', source: 'run:a', target: 'local' }],
  };
  expect(activityGroups(projection)[0].runs[0].events.map((p) => p.id)).toEqual(['event']);
  projection.edges.push({ ...projection.edges[0], source: 'run:b', id: 'ambiguous' });
  expect(activityGroups(projection)[0].runs.flatMap((r) => r.events)).toHaveLength(0);
});
it('counts unique filtered runs and events, ignoring aggregates and duplicates', () => {
  const groups = activityGroups({
    ...doc,
    nodes: [
      ...nodes,
      nodes[0],
      { id: 'run:277', type: 'Run', label: 'Old', data: { workflow_id: 'flow', event_count: 50 } },
    ],
  });
  expect(groups).toHaveLength(1);
  expect(groups[0].runs).toHaveLength(2);
  expect(groups[0].runs.flatMap((r) => r.events)).toHaveLength(4);
  expect(activityGroups({ ...doc, nodes: [] })).toEqual([]);
});
it('does not follow repeated local ids or a shared trace into another execution', () => {
  expect(runLinks(doc, '277', 'same').map((l) => l.event)).toEqual(['next']);
  expect(runLinks({ ...doc, nodes: nodes.slice(1) }, '277', 'same')).toEqual([]);
});
it('only animates the selected directed inputs, leaving assignment and gate edges still', () => {
  const edges = [
    'DEPENDS_ON',
    'INPUT_TO',
    'DATA_FLOW',
    'ASSIGNED_TO',
    'REQUIRES_APPROVAL',
    'RELATED_TO',
  ].map((type, i) => ({
    id: String(i),
    type,
    source: i === 0 ? 'final' : 'other',
    target: i === 0 ? 'other' : 'final',
  }));
  expect(inputEdges(edges, 'final').map((e) => [e.id, e.reverse])).toEqual([
    ['0', true],
    ['1', false],
    ['2', false],
  ]);
});
