import { expect, it } from 'vitest';
import { layoutWorkflowExecutionPath } from './graphLayout';
import type { GraphDocument } from '@/modules/react-flow-graph/types';

const task = (id: string) => ({ id, label: id, type: 'workflow.task' });
const edge = (source: string, target: string) => ({
  id: source + target,
  source,
  target,
  type: 'workflow.dependency',
});

it('untangles reversed parallel branches without changing workflow order or connectors', () => {
  const doc: GraphDocument = {
    schemaVersion: '1.0',
    nodes: ['a', 'b', 'd', 'c', 'join'].map(task),
    edges: [edge('a', 'c'), edge('b', 'd'), edge('c', 'join'), edge('d', 'join')],
  };
  const { nodes, edges } = layoutWorkflowExecutionPath(doc, 'detailed');
  const [a, b, d, c, join] = nodes.map((n) => n.position!);
  expect(a.y).toEqual(c.y);
  expect(b.y).toEqual(d.y);
  expect(join.y).toBeGreaterThan(Math.min(c.y, d.y));
  expect(join.y).toBeLessThan(Math.max(c.y, d.y));
  expect(edges).toEqual(doc.edges);
  expect(doc.nodes[0].position).toBeUndefined();
});

it('leaves room for expanded cards and two tools linked to the same agent', () => {
  const doc: GraphDocument = {
    schemaVersion: '1.0',
    nodes: [
      ...['x', 'y'].map((id) => ({
        ...task(id),
        type: 'workflow.tool',
        data: { agentId: 'owner' },
      })),
      { ...task('owner'), type: 'workflow.agent' },
      task('first'),
      task('second'),
    ],
    edges: [],
  };
  const [x, y, agent, first, second] = layoutWorkflowExecutionPath(
    doc,
    'clean',
    new Map([['first', 475]])
  ).nodes.map((n) => n.position!);
  expect(x).not.toEqual(y);
  expect(agent.x).toBeGreaterThan(Math.max(x.x, y.x));
  expect(first.x).toBeGreaterThan(agent.x);
  expect(second.y - first.y).toBeGreaterThan(500);
});

it('reads the teacher workflow left to right with the two tools beside their owners', () => {
  const tool = (id: string) => ({ ...task(id), type: 'workflow.tool' });
  const agent = (id: string) => ({ ...task(id), type: 'workflow.agent' });
  const doc: GraphDocument = {
    schemaVersion: '1.0',
    nodes: [
      tool('http'),
      tool('read'),
      agent('teacher'),
      agent('sender'),
      task('lesson'),
      task('deliver'),
    ],
    edges: [
      { ...edge('read', 'teacher'), type: 'workflow.tool' },
      { ...edge('http', 'sender'), type: 'workflow.tool' },
      { ...edge('teacher', 'lesson'), type: 'workflow.assignment' },
      { ...edge('sender', 'deliver'), type: 'workflow.assignment' },
      edge('lesson', 'deliver'),
    ],
  };
  const [http, read, teacher, sender, lesson, deliver] = layoutWorkflowExecutionPath(
    doc,
    'detailed'
  ).nodes.map((n) => n.position!);
  expect(read.y).toBe(teacher.y);
  expect(http.y).toBe(sender.y);
  expect(read.x).toBeLessThan(teacher.x);
  expect(teacher.x).toBeLessThan(lesson.x);
  expect(lesson.x).toBeLessThan(deliver.x);
  expect(lesson.y).toEqual(deliver.y);

  // Late tool and runtime details should never push the entrypoint off screen.
  const expanded = layoutWorkflowExecutionPath(
    doc,
    'detailed',
    new Map([['teacher', 612], ['http', 580]])
  ).nodes;
  expect(expanded[4].position).toEqual(lesson);
  expect(expanded[3].position!.y - expanded[2].position!.y).toBeGreaterThan(612);
});
