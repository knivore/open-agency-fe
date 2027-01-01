import type { GraphEdgeRoute } from '@/modules/react-flow-graph/GraphCanvas';
import type { GraphDocument, GraphEdge, GraphPosition } from '@/modules/react-flow-graph/types';
import { workflowSpacing, type CardHeights } from './graphLayout';
import type { WorkflowGraphDensity } from './graphPreferences';

function rounded(points: GraphPosition[]) {
  const first = points[0],
    last = points[points.length - 1];
  let path = 'M' + first.x + ' ' + first.y;
  for (let i = 1; i < points.length - 1; i++) {
    const { x, y } = points[i],
      a = points[i - 1],
      b = points[i + 1];
    const radius = Math.min(10, Math.hypot(a.x - x, a.y - y) / 2, Math.hypot(b.x - x, b.y - y) / 2);
    const toward = (p: GraphPosition) =>
      x + Math.sign(p.x - x) * radius + ' ' + (y + Math.sign(p.y - y) * radius);
    path += ' L' + toward(a) + ' Q' + x + ' ' + y + ' ' + toward(b);
  }
  return path + ' L' + last.x + ' ' + last.y;
}

// Keep parallel branches in the same order at both ends of a gutter.
function tracks(edges: GraphEdge[], end: 'source' | 'target', y: Map<string, number>) {
  const groups = new Map<string, GraphEdge[]>();
  const other = end === 'source' ? 'target' : 'source';
  for (const edge of edges) {
    const group = groups.get(edge[end]) ?? [];
    group.push(edge);
    groups.set(edge[end], group);
  }
  const slots = new Map<string, number>();
  for (const group of groups.values()) {
    group.sort(
      (a, b) => (y.get(a[other]) ?? 0) - (y.get(b[other]) ?? 0) || a.id.localeCompare(b.id)
    );
    group.forEach((edge, i) =>
      slots.set(edge.id, (i - (group.length - 1) / 2) * Math.min(18, 72 / group.length))
    );
  }
  return slots;
}

export function workflowRoutes(
  document: GraphDocument,
  density: WorkflowGraphDensity,
  heights: CardHeights
): GraphEdgeRoute {
  const spacing = workflowSpacing(density);
  const boxes = new Map(
    document.nodes.flatMap((node) => {
      if (!node.position) return [];
      const { x, y } = node.position;
      return [
        [
          node.id,
          {
            x,
            y,
            right: x + Math.max(spacing.width, node.size?.width ?? 0),
            bottom: y + Math.max(heights.get(node.id) ?? spacing.height, node.size?.height ?? 0),
            type: node.type,
          },
        ],
      ] as const;
    })
  );
  const rows = new Map([...boxes].map(([id, box]) => [id, box.y]));
  const out = tracks(document.edges, 'source', rows);
  const into = tracks(document.edges, 'target', rows);
  const ordered = [...boxes.values()].sort((a, b) => a.y - b.y);
  const fromBottom = [...ordered].sort((a, b) => b.bottom - a.bottom);
  return (edge, { sourceX: sx, sourceY: sy, targetX: tx, targetY: ty }) => {
    const source = boxes.get(edge.source),
      target = boxes.get(edge.target);
    if (!source || !target || edge.sourceHandle || edge.targetHandle) return;
    const start = { x: sx, y: sy },
      end = { x: tx, y: ty };
    const shift = out.get(edge.id) ?? 0,
      join = into.get(edge.id) ?? 0;
    const gap = spacing.column - spacing.width;
    const exit = Math.max(sx + 14, source.right + gap / 2 + shift);
    const entry = Math.min(tx - 14, target.x - gap / 2 + join);
    if (tx - sx >= 36 && target.x - source.x <= spacing.column + 1) {
      const bend = Math.max(
        sx + 16,
        Math.min(tx - 16, (source.right + target.x) / 2 + shift + join)
      );
      return [rounded([start, { x: bend, y: sy }, { x: bend, y: ty }, end]), bend, (sy + ty) / 2];
    }
    // A skip, return or cross-lane link travels in the nearest horizontal
    // corridor clear of all intervening cards, including user-positioned ones.
    const left = Math.min(exit, entry),
      right = Math.max(exit, entry);
    const mid = (sy + ty) / 2 + shift + join;
    let above = mid,
      below = mid;
    for (const box of ordered) {
      if (box.right + 12 < left || box.x - 12 > right) continue;
      if (below > box.y - 28 && below < box.bottom + 28) below = box.bottom + 28;
    }
    for (const box of fromBottom) {
      if (box.right + 12 < left || box.x - 12 > right) continue;
      if (above > box.y - 28 && above < box.bottom + 28) above = box.y - 28;
    }
    const y = mid - above < below - mid ? above : below;
    return [
      rounded([
        start,
        { x: exit, y: sy },
        { x: exit, y },
        { x: entry, y },
        { x: entry, y: ty },
        end,
      ]),
      (exit + entry) / 2,
      y,
    ];
  };
}
