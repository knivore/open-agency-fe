import type { GraphDocument, GraphPosition } from '@/modules/react-flow-graph/types';
import {
  workflowGraphNodeTypes,
  workflowGraphEdgeTypes,
} from '@/lib/workflows/workflowGraphAdapter';
import type { WorkflowDefinition } from '@/types/workflows';
import type { WorkflowGraphDensity } from './graphPreferences';
import { readDataString } from './graphData';

export type CardHeights = ReadonlyMap<string, number>;

export function workflowSpacing(density: WorkflowGraphDensity) {
  // Clean cards can expand to 24rem on inspection. Reserve the complete width
  // so selecting a step never moves its neighbors into the connector gutter.
  return density === 'detailed'
    ? { width: 448, height: 340, column: 580, lane: 400, row: 440 }
    : { width: 384, height: 190, column: 526, lane: 200, row: 278 };
}

export function layoutWorkflowExecutionPath<TDocument extends GraphDocument>(
  document: TDocument,
  density: WorkflowGraphDensity = 'clean',
  heights: CardHeights = new Map()
): TDocument {
  const executionNodeTypes = new Set<string>([
    workflowGraphNodeTypes.task,
    workflowGraphNodeTypes.router,
    workflowGraphNodeTypes.approval,
    workflowGraphNodeTypes.artifact,
  ]);
  const executionNodes = document.nodes.filter((node) => executionNodeTypes.has(node.type));
  const executionNodeIds = new Set(executionNodes.map((node) => node.id));
  const agentNodes = document.nodes.filter((node) => node.type === workflowGraphNodeTypes.agent);
  const toolNodes = document.nodes.filter((node) => node.type === workflowGraphNodeTypes.tool);
  const resourceNodes = document.nodes.filter(
    (node) =>
      !executionNodeTypes.has(node.type) &&
      node.type !== workflowGraphNodeTypes.agent &&
      node.type !== workflowGraphNodeTypes.tool
  );
  const incomingCount = new Map(executionNodes.map((node) => [node.id, 0]));
  const outgoing = new Map(executionNodes.map((node) => [node.id, [] as string[]]));
  const levels = new Map(executionNodes.map((node) => [node.id, 0]));

  document.edges.forEach((edge) => {
    if (!executionNodeIds.has(edge.source) || !executionNodeIds.has(edge.target)) {
      return;
    }
    outgoing.get(edge.source)?.push(edge.target);
    incomingCount.set(edge.target, (incomingCount.get(edge.target) ?? 0) + 1);
  });

  const queue = executionNodes
    .filter((node) => (incomingCount.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  const visited = new Set<string>();

  while (queue.length > 0) {
    const nodeId = queue.shift();
    if (!nodeId || visited.has(nodeId)) {
      continue;
    }
    visited.add(nodeId);
    const nextLevel = (levels.get(nodeId) ?? 0) + 1;

    outgoing.get(nodeId)?.forEach((targetId) => {
      levels.set(targetId, Math.max(levels.get(targetId) ?? 0, nextLevel));
      const nextIncomingCount = (incomingCount.get(targetId) ?? 1) - 1;
      incomingCount.set(targetId, nextIncomingCount);
      if (nextIncomingCount === 0) {
        queue.push(targetId);
      }
    });
  }

  const highestResolvedLevel = Math.max(0, ...levels.values());
  executionNodes.forEach((node, index) => {
    if (!visited.has(node.id)) {
      levels.set(node.id, highestResolvedLevel + 1 + index);
    }
  });

  const nodesByLevel = new Map<number, string[]>();
  executionNodes.forEach((node) => {
    const level = levels.get(node.id) ?? 0;
    nodesByLevel.set(level, [...(nodesByLevel.get(level) ?? []), node.id]);
  });
  // Median-neighbor sweeps reduce crossings while retaining the original order
  // for ties. Only the display lists change, never task or edge order in the draft.
  const inputs = new Map(executionNodes.map((n) => [n.id, [] as string[]]));
  for (const [source, targets] of outgoing) {
    for (const target of targets) inputs.get(target)?.push(source);
  }
  const columns = [...nodesByLevel.entries()].sort(([a], [b]) => a - b).map(([, ids]) => ids);
  const ranks = new Map<string, number>();
  function rank(ids: string[]) {
    ids.forEach((id, i) => ranks.set(id, (i + 0.5) / ids.length));
  }
  columns.forEach(rank);
  function sweep(groups: string[][], links: Map<string, string[]>) {
    for (const ids of groups) {
      const scores = new Map(
        ids.map((id) => {
          const values = (links.get(id) ?? [])
            .map((other) => ranks.get(other)!)
            .sort((a, b) => a - b);
          const middle = Math.floor(values.length / 2);
          const score = !values.length
            ? ranks.get(id)!
            : values.length % 2
              ? values[middle]
              : (values[middle - 1] + values[middle]) / 2;
          return [id, score];
        })
      );
      ids.sort((a, b) => scores.get(a)! - scores.get(b)!);
      rank(ids);
    }
  }
  sweep(columns, inputs);
  sweep([...columns].reverse(), outgoing);

  const spacing = workflowSpacing(density);
  // Sort the supporting columns by their first assignment. The stored node and
  // edge arrays remain in author order, including workflows with shared agents.
  const taskOrder = new Map(columns.flat().map((id, index) => [id, index]));
  const ownerRank = new Map<string, number>();
  for (const edge of document.edges) {
    const order = taskOrder.get(edge.target);
    if (order !== undefined)
      ownerRank.set(edge.source, Math.min(order, ownerRank.get(edge.source) ?? Infinity));
  }
  agentNodes.sort((a, b) => (ownerRank.get(a.id) ?? Infinity) - (ownerRank.get(b.id) ?? Infinity));
  const agentIndexByDefinitionId = new Map(
    agentNodes.map((node, index) => [readDataString(node, 'agentId') || node.id, index])
  );
  const agentDefinitionIdByNodeId = new Map(
    agentNodes.map((node) => [node.id, readDataString(node, 'agentId') ?? node.id])
  );
  const linkedAgentIdByToolNodeId = new Map(
    document.edges.flatMap((edge) =>
      edge.type === workflowGraphEdgeTypes.tool
        ? [[edge.source, agentDefinitionIdByNodeId.get(edge.target) ?? null]]
        : []
    )
  );
  // Reserve an owner's row before placing extra tools so a second tool
  // cannot take the space belonging to the next agent.
  const tools = new Map<number, string>();
  const extras: string[] = [];
  for (const node of toolNodes) {
    const owner = readDataString(node, 'agentId') ?? linkedAgentIdByToolNodeId.get(node.id);
    const slot = owner ? agentIndexByDefinitionId.get(owner) : undefined;
    if (slot === undefined || tools.has(slot)) extras.push(node.id);
    else tools.set(slot, node.id);
  }
  let slot = 0;
  for (const id of extras) {
    while (tools.has(slot)) slot++;
    tools.set(slot++, id);
  }
  const measured = new Map(
    document.nodes.map((n) => [n.id, Math.max(heights.get(n.id) ?? 0, n.size?.height ?? 0)])
  );
  const height = (id: string) => measured.get(id) || spacing.height;
  const positions = new Map<string, GraphPosition>();
  const toolX = 96;
  const agentX = toolX + (tools.size ? spacing.column : 0);
  const executionX = agentX + (agentNodes.length ? spacing.column : 0);
  const supportRows = Math.max(tools.size, agentNodes.length);
  let y = 96;
  for (let row = 0; row < supportRows; row++) {
    const tool = tools.get(row);
    const agent = agentNodes[row]?.id;
    if (tool) positions.set(tool, { x: toolX, y });
    if (agent) positions.set(agent, { x: agentX, y });
    y += Math.max(spacing.lane, (tool ? height(tool) : 0) + 60, (agent ? height(agent) : 0) + 60);
  }

  // Anchor the execution path to the original row grid. Late runtime details
  // can stretch a tool or agent without displacing the task under the camera.
  if (resourceNodes.length) columns.push(resourceNodes.map((node) => node.id));
  const step = (id: string) => Math.max(spacing.row, height(id) + 88);
  const spans = columns.map((ids) => ids.reduce((sum, id) => sum + step(id), 0));
  const span = Math.max(supportRows * spacing.lane, ...spans);
  columns.forEach((ids, index) => {
    let top = 96 + (span - spans[index]) / 2;
    for (const id of ids) {
      positions.set(id, { x: executionX + index * spacing.column, y: top });
      top += step(id);
    }
  });

  return {
    ...document,
    nodes: document.nodes.map((node) => ({ ...node, position: positions.get(node.id) })),
  };
}

export function graphPositionsForDocument(document: GraphDocument) {
  return Object.fromEntries(
    document.nodes.flatMap((node) => (node.position ? [[node.id, node.position]] : []))
  ) as Record<string, GraphPosition>;
}

export function workflowEntrypointTaskId(workflow: WorkflowDefinition) {
  const entrypoint = workflow.entrypoint?.trim();
  if (!entrypoint) {
    return null;
  }

  const referencedNode = workflow.nodes?.find((node) => node.id === entrypoint);
  if (referencedNode?.task_id) {
    return referencedNode.task_id;
  }

  return entrypoint.startsWith('node-') ? entrypoint.slice('node-'.length) : entrypoint;
}
