import { inputEdges, runLinks, type ActivityRun, type Point } from '@/lib/agency-graph/activity';
import type { SigmaGraphDocument } from '@/modules/sigma-graph/types';

export type ActivityGroup = { id: string; runs: ActivityRun[] };

export function isGate(point: Point) {
  return /approval[._ ](requested|pending|required)|waiting[._ ](?:for[._ ])?approval/i.test(
    [point.node.data?.event_type, point.node.data?.status, point.node.type].join(' ')
  );
}

export function pointName(point: Point) {
  const data = point.node.data;
  const name = data?.task_name ?? data?.taskName;
  if (typeof name === 'string' && name.trim()) return name;
  const task = data?.task_id;
  return typeof task === 'string' && task && task !== point.node.label
    ? point.node.label + ' · ' + task
    : point.node.label;
}

// Build the overview once per filtered projection. A parent ID is local to
// its run. Graph edges must also resolve to two visible events in that run.
export function clusterLinks(groups: ActivityGroup[], edges: SigmaGraphDocument['edges']) {
  const owner = new Map<string, string>();
  const links = new Map<string, Set<string>>();
  function connect(a: string, b: string) {
    if (a === b) return;
    const [from, to] = a < b ? [a, b] : [b, a];
    const targets = links.get(from) ?? new Set<string>();
    targets.add(to);
    links.set(from, targets);
  }
  for (const { runs } of groups)
    for (const run of runs) {
      const events = new Map(run.events.map((p) => [p.id, p.node.id]));
      for (const point of run.events) {
        owner.set(point.node.id, run.id);
        const parent = point.parent && events.get(point.parent);
        if (parent) connect(point.node.id, parent);
      }
    }
  for (const { source, target } of edges) {
    if (owner.has(source) && owner.get(source) === owner.get(target)) connect(source, target);
  }
  return links;
}

// Keep the event selector's ownership checks. Only promote an explicit data edge,
// never a shared task ID, chronological neighbor or parent relationship.
export function activityLinks(graph: SigmaGraphDocument, run: ActivityRun, pin: Point) {
  const points = new Map(run.events.map((p) => [p.id, p]));
  const inputs = new Map<string, 'Incoming' | 'Outgoing'>();
  for (const edge of graph.edges) {
    if (edge.type === 'PARENT_OF' || (edge.target !== pin.node.id && edge.source !== pin.node.id))
      continue;
    const flow = inputEdges([edge], edge.target)[0] ?? inputEdges([edge], edge.source)[0];
    if (!flow) continue;
    if (flow.target === pin.node.id) inputs.set(flow.source, 'Incoming');
    else inputs.set(flow.target, 'Outgoing');
  }
  return runLinks(graph, run.id, pin.id).flatMap((link) => {
    const point = points.get(link.event);
    if (!point) return [];
    const gate = isGate(point) || /REQUIRES APPROVAL/i.test(link.type);
    const flow = gate ? undefined : inputs.get(point.node.id);
    const direction = flow ?? link.direction;
    const kind = gate ? 'approval' : flow ? 'input' : 'association';
    return [{ ...link, direction, kind, point, name: pointName(point) }];
  });
}
export type ActivityLink = ReturnType<typeof activityLinks>[number];
