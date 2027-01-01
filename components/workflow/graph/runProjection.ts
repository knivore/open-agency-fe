import { eventTask } from '@/lib/executionLinks';
import {
  workflowDefinitionToGraphDocument,
  workflowGraphEdgeTypes,
  workflowGraphNodeTypes as types,
} from '@/lib/workflows/workflowGraphAdapter';
import type { GraphEdge, GraphNode, GraphRuntimeEvent } from '@/modules/react-flow-graph/types';
import type { ExecutionEventRecord } from '@/types/runtime';
import type { WorkflowDefinition } from '@/types/workflows';
import { isFlow, recordedTransfer } from './flowTrace';

// Collapse cycles for placement only. All original edges remain inspectable.
// This runs on the bounded visual subset, never on the full event stream.
export function dependencyLayers(ids: string[], edges: Pick<GraphEdge, 'source' | 'target'>[]) {
  const parents = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const { source, target } of edges) parents.get(target)?.add(source);
  const ancestors = new Map<string, Set<string>>();
  for (const id of ids) {
    const seen = new Set(parents.get(id));
    for (const p of seen) parents.get(p)?.forEach((q) => seen.add(q));
    ancestors.set(id, seen);
  }
  const remaining = new Set([...ids].sort());
  const layers: string[][] = [];
  while (remaining.size) {
    // A prerequisite still in this layer is allowed only inside a mutual cycle.
    const ready = [...remaining].filter(
      (id) => ![...ancestors.get(id)!].some((p) => remaining.has(p) && !ancestors.get(p)?.has(id))
    );
    layers.push(ready);
    for (const id of ready) remaining.delete(id);
  }
  return layers;
}

export type RunProjection = ReturnType<typeof projectRun>;
export type RecordedStep = RunProjection['rows'][number];

export function projectRun(
  definition: WorkflowDefinition | undefined,
  events: ExecutionEventRecord[],
  mapped: GraphRuntimeEvent[]
) {
  const doc =
    definition &&
    workflowDefinitionToGraphDocument(definition, {
      includeAgents: false,
      includeTools: false,
      includeMemories: false,
    });
  const nodes = (doc?.nodes ?? []).filter(
    (n) => n.type === types.task || n.type === types.router || n.type === types.approval
  );
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const tasks = new Map(nodes.filter((n) => n.type === types.task).map((n) => [n.data?.taskId, n]));
  const edges = (doc?.edges ?? []).filter(
    (e) =>
      byId.has(e.source) &&
      byId.has(e.target) &&
      (isFlow(e) || e.type === workflowGraphEdgeTypes.approval)
  );
  const flows = new Map(edges.filter(isFlow).map((e) => [e.id, e]));
  const rows = events.map((event, i) => {
    const item = mapped[i];
    const gate = /approval.*(?:requested|pending|required)|waiting.*approval/i.test(
      event.event_type
    );
    // Only the already authorized recording can supply receipts. No adjacency,
    // timestamps, current draft, assignments or generic task completion.
    const receipt =
      item && item.id === event.id && item.metadata?.executionId === event.execution_id
        ? recordedTransfer({ ...item, status: event.status ?? item.status })
        : undefined;
    const edge = receipt ? flows.get(receipt) : undefined;
    const transfer = edge
      ? { edge, source: byId.get(edge.source)!, target: byId.get(edge.target)! }
      : undefined;
    const task = eventTask(event);
    const node =
      transfer?.target ?? (task ? tasks.get(task) : undefined) ?? byId.get(item?.nodeId ?? '');
    return { event, transfer, node, gate };
  });
  // A derived gate constrains the outgoing path. Route through its glyph for
  // layout only, keeping the real task-to-task edge for evidence and selection.
  const gates = new Map(
    edges.filter((e) => e.type === workflowGraphEdgeTypes.approval).map((e) => [e.source, e.target])
  );
  const paths = edges.map((edge) => ({
    edge,
    source: isFlow(edge) ? (gates.get(edge.source) ?? edge.source) : edge.source,
    target: edge.target,
  }));
  const dense = nodes.length > 60 || edges.length > 120;
  const layers = dense
    ? []
    : dependencyLayers([...byId.keys()], paths).map((layer) => layer.map((id) => byId.get(id)!));
  return { nodes, edges, paths, byId, layers, rows, dense };
}

export function neighbors(data: RunProjection, node: GraphNode) {
  return data.edges
    .filter((e) => e.target === node.id || e.source === node.id)
    .map((edge) => {
      const incoming = edge.target === node.id;
      const gate = edge.type === workflowGraphEdgeTypes.approval;
      return {
        edge,
        node: data.byId.get(incoming ? edge.source : edge.target)!,
        kind: gate ? 'gate' : incoming ? 'input' : 'output',
      };
    });
}
