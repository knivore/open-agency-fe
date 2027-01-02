import type {
  SigmaGraphDocument,
  SigmaGraphNode,
  SigmaGraphEdge,
} from '@/modules/sigma-graph/types';
import { safeRecordId } from '@/lib/executionLinks';

export type Point = { id: string; node: SigmaGraphNode; parent?: string; time?: string };
export type ActivityRun = {
  id: string;
  workflow?: string;
  agent?: string;
  status?: string;
  time?: string;
  events: Point[];
};

export function eventsShown(count: number) {
  return `${count} ${count === 1 ? 'event' : 'events'} shown`;
}

export function activitySummary(runs: ActivityRun[]) {
  const count = runs.reduce((sum, run) => sum + run.events.length, 0);
  return `${runs.length} ${runs.length === 1 ? 'run' : 'runs'} · ${eventsShown(count)}`;
}

const str = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);
export function identity(node: SigmaGraphNode) {
  const d = node.data;
  const record = str(node.metadata?.source_record_id) ?? str(d?.source_record_id) ?? str(d?.id);
  const isRun = ['Run', 'WorkflowRun', 'Execution'].includes(node.type);
  const run =
    str(d?.execution_id) ??
    str(d?.executionId) ??
    (isRun ? (record ?? node.id.replace(/^run:/, '')) : undefined);
  const event =
    str(d?.event_id) ??
    str(d?.eventId) ??
    (['ExecutionEvent', 'ContainerEvent'].includes(node.type) ? record : undefined);
  return { run, event, isRun };
}

// Only count individually addressable executions in this filtered projection.
// A sampled window's total and its child events describe different units.
type Summary = {
  id: string;
  workflow_id?: string | null;
  started_at?: string | null;
  status?: string;
};
export function activityGroups(document: SigmaGraphDocument, summaries: Summary[] = []) {
  const byId = new Map(summaries.map((r) => [r.id, r]));
  const owners = new Map<string, string | null>();
  const visible = new Map(document.nodes.map((n) => [n.id, identity(n)]));
  for (const edge of document.edges) {
    if (edge.type !== 'EMITTED_EVENT') continue;
    const source = visible.get(edge.source);
    if (!source?.isRun || !source.run) continue;
    const previous = owners.get(edge.target);
    owners.set(edge.target, previous === undefined || previous === source.run ? source.run : null);
  }
  const runs = new Map<string, ActivityRun>();
  const seen = new Set<string>();
  for (const node of document.nodes) {
    const { run: explicit, event, isRun } = identity(node);
    const owner = owners.get(node.id);
    if (event && (owner === null || (owner && explicit && owner !== explicit))) continue;
    const id = explicit ?? owner;
    if (!safeRecordId(id) || (!event && !isRun)) continue;
    const d = node.data;
    const run: ActivityRun = runs.get(id) ?? { id, events: [] };
    runs.set(id, run);
    run.workflow ??= str(d?.workflow_id) ?? str(d?.workflowId);
    if (isRun) {
      run.status = str(d?.status);
      run.time = node.startedAt ?? str(d?.started_at) ?? str(d?.created_at);
      run.agent = str(d?.agent_id);
    }
    const key = JSON.stringify([id, event]);
    if (!safeRecordId(event) || seen.has(key)) continue;
    seen.add(key);
    run.events.push({
      id: event,
      node,
      parent: str(d?.parent_event_id),
      time: node.startedAt ?? str(d?.timestamp),
    });
  }
  const clusters = new Map<string, ActivityRun[]>();
  for (const run of runs.values()) {
    // The recent list can fill labels for visible runs, never add an invisible run.
    const summary = byId.get(run.id);
    if (summary) {
      run.workflow = summary.workflow_id ?? undefined;
      run.status ??= summary.status;
      run.time ??= summary.started_at ?? undefined;
    }
    const group = run.workflow
      ? 'workflow:' + run.workflow
      : run.agent
        ? 'agent:' + run.agent
        : 'unassigned';
    run.events.sort(
      (a, b) =>
        Number(a.node.data?.sequence) - Number(b.node.data?.sequence) || a.id.localeCompare(b.id)
    );
    const bucket = clusters.get(group) ?? [];
    bucket.push(run);
    clusters.set(group, bucket);
  }
  return [...clusters]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, group]) => ({ id, runs: group.sort((a, b) => a.id.localeCompare(b.id)) }));
}

export function runLinks(document: SigmaGraphDocument, run: string, id: string) {
  const points =
    activityGroups(document)
      .flatMap((g) => g.runs)
      .find((r) => r.id === run)?.events ?? [];
  const pin = points.find((p) => p.id === id);
  if (!pin) return [];
  const result = new Map<string, { event: string; direction: string; type: string }>();
  const byNode = new Map(points.map((p) => [p.node.id, p]));
  for (const point of points) {
    if (point === pin) continue;
    if (point.parent === id || pin.parent === point.id)
      result.set(point.id, {
        event: point.id,
        direction: point.parent === id ? 'Outgoing' : 'Incoming',
        type: 'Parent event',
      });
  }
  for (const edge of document.edges) {
    const outgoing = edge.source === pin.node.id;
    if (!outgoing && edge.target !== pin.node.id) continue;
    const neighbor = byNode.get(outgoing ? edge.target : edge.source);
    if (!neighbor || neighbor === pin || result.has(neighbor.id)) continue;
    result.set(neighbor.id, {
      event: neighbor.id,
      direction:
        edge.data?.directed === false || edge.type === 'RELATED_TO'
          ? 'Related'
          : outgoing
            ? 'Outgoing'
            : 'Incoming',
      type: edge.type.replaceAll('_', ' '),
    });
  }
  return [...result.values()];
}

// DEPENDS_ON is stored consumer-first. Never animate membership or ownership.
export function inputEdges(edges: SigmaGraphEdge[], target: string) {
  return edges.flatMap((edge) => {
    const type = edge.type.toUpperCase().replace(/[. -]/g, '_');
    const reverse = ['DEPENDS_ON', 'CONSUMES', 'READS_FROM', 'USES_INPUT', 'HAS_INPUT'].includes(
      type
    );
    if (
      !reverse &&
      ![
        'INPUT',
        'INPUT_TO',
        'PROVIDES_INPUT',
        'FEEDS',
        'DATA_FLOW',
        'DATAFLOW',
        'OUTPUT_TO',
        'HANDOFF',
        'HANDOFF_TO',
        'PRODUCED_ARTIFACT',
        'PARENT_OF',
        'DEPENDENCY',
      ].includes(type)
    )
      return [];
    if (
      edge.data?.directed === false ||
      edge.source === edge.target ||
      (reverse ? edge.source : edge.target) !== target
    )
      return [];
    return [{ id: edge.id, reverse, source: reverse ? edge.target : edge.source, target }];
  });
}
