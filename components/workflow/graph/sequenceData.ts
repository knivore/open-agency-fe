import type { GraphEdge, GraphNode } from '@/modules/react-flow-graph/types';
import type { ExecutionEventRecord } from '@/types/runtime';
import { workflowGraphEdgeTypes as types } from '@/lib/workflows/workflowGraphAdapter';
import { isFlow } from './flowTrace';
import { readDataString } from './graphData';

// The outer lanes are context, never evidence of execution. Prefer the branch
// seen in this recording, then a workflow path, then a resource assignment.
export function sequenceWindow(
  focus: string,
  peer: string | undefined,
  edges: GraphEdge[],
  receipts?: Set<string>
) {
  const connects = (e: GraphEdge) =>
    (e.source === focus && e.target === peer) || (e.source === peer && e.target === focus);
  let pair = peer ? edges.find(connects) : undefined;
  // A review loop can list its return edge first. Orient the pair along the
  // surrounding path so the upstream and downstream steps stay in view.
  if (pair) {
    const { source, target } = pair;
    const reverse = edges.find((e) => e.source === target && e.target === source);
    if (reverse) {
      const outside = edges.filter((e) => !connects(e) && e.source !== e.target && isFlow(e));
      const support = (e: GraphEdge) =>
        Number(outside.some((other) => other.target === e.source)) +
        Number(outside.some((other) => other.source === e.target));
      if (support(reverse) > support(pair)) pair = reverse;
    }
  }
  const first = pair?.source ?? focus;
  const last = pair?.target ?? focus;
  function neighbor(side: 'source' | 'target', id: string, exclude?: string) {
    let best: string | undefined,
      score = -1;
    for (const edge of edges) {
      if (edge[side] !== id) continue;
      const other = side === 'source' ? edge.target : edge.source;
      if (other === first || other === last || other === exclude) continue;
      const priority = receipts?.has(edge.id) ? 2 : isFlow(edge) ? 1 : 0;
      if (priority > score) {
        best = other;
        score = priority;
      }
    }
    return best;
  }
  const before = neighbor('target', first);
  const after = neighbor('source', last, before);
  const ids = new Set([before, first, last, after].filter((id): id is string => !!id));
  const context = new Map<string, string>();
  if (before) context.set(before, 'Before');
  if (after) context.set(after, 'After');
  return { ids, context };
}

function compact(value: string, limit = 140) {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text;
}

export function plannedExchange(edge: GraphEdge, source: GraphNode, target: GraphNode) {
  const condition = edge.data?.condition;
  if (typeof condition === 'string' && condition.trim()) return 'When · ' + compact(condition);
  if (edge.type === types.assignment)
    return 'Assigned work · ' + compact(target.description || target.label);
  if (edge.type === types.approval) return 'Approval required before continuing';
  if (edge.type === types.tool || edge.type === types.memory) return 'Access to ' + source.label;
  if (edge.data?.artifactId) return 'Expected artifact · ' + target.label;
  const output = readDataString(source, 'expectedOutput')?.trim();
  if (isFlow(edge)) return output ? 'Expected output · ' + compact(output) : 'Output not specified';
}

const fields = [
  ['input', 'Input'],
  ['output', 'Output'],
  ['result', 'Result'],
  ['data', 'Data'],
  ['artifact_id', 'Artifact'],
  ['artifactId', 'Artifact'],
] as const;
const sensitive =
  /password|secret|api.?key|authorization|cookie|token|credential|private.?key|bearer\s|https?:\/\/\S+@/i;

function preview(value: unknown): string | undefined {
  if (typeof value === 'string') {
    if (sensitive.test(value) || /^\s*[\[{]/.test(value)) return;
    return compact(value) || undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.length + (value.length === 1 ? ' item' : ' items');
  if (!value || typeof value !== 'object') return;
  // Only summarize shallow fields. The diagram must never dump nested requests
  // or credentials into the canvas, tooltips, or accessible names.
  const parts: string[] = [];
  for (const [key, item] of Object.entries(value)) {
    if (sensitive.test(key) || typeof item === 'object') continue;
    const part = preview(item);
    if (part) parts.push(compact(key, 32) + ' = ' + compact(part, 48));
    if (parts.length === 3) break;
  }
  return parts.length ? compact(parts.join(' · ')) : undefined;
}

export function recordedExchange(event: ExecutionEventRecord, transfer: boolean) {
  if (event.redacted_fields?.length) return 'Payload redacted';
  for (const [key, label] of fields) {
    const value = event.payload?.[key];
    if (value == null) continue;
    const text = preview(value);
    return text ? label + ' · ' + text : 'Payload preview unavailable';
  }
  return transfer ? 'No payload recorded' : undefined;
}
