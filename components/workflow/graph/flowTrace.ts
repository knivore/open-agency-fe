import type { GraphNode, GraphEdge, GraphRuntimeEvent } from '@/modules/react-flow-graph/types';

export const isFlow = (edge: GraphEdge) =>
  ['workflow.dependency', 'workflow.data-flow', 'workflow.handoff', 'workflow.condition'].includes(
    edge.type
  );

// Topological waves preview fan-out and joins. Unknown predicates and approval
// decisions have no outcome in Design. Never guess a branch or loop indefinitely.
export function simulationSteps(nodes: GraphNode[], edges: GraphEdge[]) {
  const flow = edges.filter(isFlow);
  const available = new Set(nodes.map((n) => n.id));
  const dependencies = new Map<string, GraphEdge[]>();
  for (const edge of flow) {
    const list = dependencies.get(edge.target) ?? [];
    list.push(edge);
    dependencies.set(edge.target, list);
  }
  const emitted = new Set<string>();
  const waves: string[][] = [];
  let ready = nodes.filter((n) => !dependencies.has(n.id));
  while (ready.length) {
    const sources = new Set(
      ready
        .filter(
          (n) =>
            !n.data?.humanApprovalRequired &&
            n.type !== 'workflow.approval' &&
            n.type !== 'workflow.router'
        )
        .map((n) => n.id)
    );
    const wave = flow.filter(
      (e) =>
        sources.has(e.source) &&
        available.has(e.target) &&
        e.type !== 'workflow.condition' &&
        !e.data?.condition &&
        !/fail|error|conditional/i.test(String(e.data?.edgeType ?? '')) &&
        !emitted.has(e.id)
    );
    if (!wave.length) break;
    waves.push(wave.map((e) => e.id));
    wave.forEach((e) => emitted.add(e.id));
    const targets = new Set(wave.map((e) => e.target));
    ready = nodes.filter(
      (n) => targets.has(n.id) && dependencies.get(n.id)?.every((e) => emitted.has(e.id))
    );
  }
  return waves;
}

export function recordedTransfer(event?: GraphRuntimeEvent) {
  if (
    !event?.metadata?.recorded ||
    !event.metadata.executionId ||
    event.metadata.sequence == null ||
    !event.edgeId
  )
    return;
  const state = [event.status, event.type, event.payload?.status].join(' ');
  if (/approval|pending|wait|hold|skip|error|fail|cancel|reject|blocked|denied/i.test(state))
    return;
  if (
    /(?:^|[._])(?:(?:handoff|transfer|data[._]flow)[._](?:completed|delivered|received|sent)|input[._](?:received|resolved)|edge[._](?:traversed|completed)|output[._](?:sent|delivered))$/i.test(
      event.type
    )
  )
    return event.edgeId;
}
