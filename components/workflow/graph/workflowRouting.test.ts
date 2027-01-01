import { expect, it } from 'vitest';
import { workflowEdgeLabelPresentation } from './edgeLabels';
import { workflowRoutes } from './workflowRouting';

const nodes = ['a', 'b', 'c', 'd'].map((id, i) => ({
  id,
  label: id,
  type: 'workflow.task',
  position: { x: [0, 540, 1080, 540][i], y: i === 3 ? 340 : 0 },
}));
const edges = ['b', 'c', 'd'].map((target) => ({
  id: target,
  source: 'a',
  target,
  type: 'workflow.dependency',
}));
const doc = { schemaVersion: '1.0' as const, nodes, edges };

it('routes a long link outside an intervening card and separates parallel exits', () => {
  const route = workflowRoutes(doc, 'clean', new Map([['b', 300]]));
  const coords = { sourceX: 400, sourceY: 120, targetX: 1064, targetY: 120 };
  const long = route(edges[1], coords)!;
  expect(long[0]).toMatch(/^M400 120/);
  expect(long[0]).toMatch(/1064 120$/);
  expect(long[2] < 0 || long[2] > 300).toBe(true);
  const a = route(edges[0], { ...coords, targetX: 524, targetY: 100 })!;
  const b = route(edges[2], { ...coords, targetX: 524, targetY: 440 })!;
  expect(a[1]).not.toBe(b[1]);
  expect(a[1]).toBeGreaterThan(400);
  expect(b[1]).toBeLessThan(524);
});

it('leaves custom ports and incomplete geometry to the native route', () => {
  const route = workflowRoutes(doc, 'clean', new Map());
  const coords = { sourceX: 400, sourceY: 120, targetX: 1064, targetY: 120 };
  expect(route({ ...edges[0], target: 'missing' }, coords)).toBeUndefined();
  expect(route({ ...edges[0], sourceHandle: 'custom' }, coords)).toBeUndefined();
});

it('keeps repeated assignments quiet until the operator inspects them', () => {
  const link = {
    edge: { ...edges[0], type: 'workflow.assignment' },
    edgeCount: 6,
    selected: false,
    showAllLabels: false,
    validationIssueCount: 0,
  };
  expect(workflowEdgeLabelPresentation(link).hidden).toBe(true);
  expect(workflowEdgeLabelPresentation({ ...link, selected: true }).label).toBe('Assignment');
  expect(workflowEdgeLabelPresentation({ ...link, showAllLabels: true }).hidden).toBeFalsy();
});

it('routes tools from the right port to the left of the agent column', () => {
  const pair = ['tool', 'agent'].map((kind, i) => ({
    id: kind,
    label: kind,
    type: 'workflow.' + kind,
    position: { x: i * 580, y: 0 },
  }));
  const link = { id: 'tool-access', source: 'tool', target: 'agent', type: 'workflow.tool' };
  const route = workflowRoutes({ ...doc, nodes: pair, edges: [link] }, 'detailed', new Map());
  const result = route(link, { sourceX: 448, sourceY: 120, targetX: 580, targetY: 210 });
  expect(result?.[1]).toBeGreaterThan(448);
  expect(result?.[1]).toBeLessThan(580);
});
