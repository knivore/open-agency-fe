import type { GraphNode, GraphRuntimeEvent, GraphDocument } from '@/modules/react-flow-graph/types';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import { shortPersonaVersionId } from '@/lib/workflows/personaVersioning';
import { readDataStringArray, readDataString, readDataNumber, readDataBoolean } from './graphData';

export function workflowGraphNodeTypeLabel(node: GraphNode) {
  if (node.type === workflowGraphNodeTypes.task) {
    return 'Task';
  }

  if (node.type === workflowGraphNodeTypes.agent) {
    return 'Agent';
  }

  if (node.type === workflowGraphNodeTypes.tool) {
    return 'Tool';
  }

  if (node.type === workflowGraphNodeTypes.memory) {
    return 'Memory';
  }

  if (node.type === workflowGraphNodeTypes.artifact) {
    return 'Artifact';
  }

  if (node.type === workflowGraphNodeTypes.approval) {
    return 'Approval';
  }

  return 'Node';
}

export function graphRuntimeTargetLabel(event: GraphRuntimeEvent, document: GraphDocument) {
  const workflowLabel = document.title?.trim() || 'Workflow';

  if (event.nodeId) {
    const node = document.nodes.find((candidate) => candidate.id === event.nodeId);
    if (node) {
      return node.label;
    }
  }

  if (event.edgeId) {
    const edge = document.edges.find((candidate) => candidate.id === event.edgeId);
    if (edge) {
      const source = document.nodes.find((node) => node.id === edge.source);
      const target = document.nodes.find((node) => node.id === edge.target);
      if (source?.label && target?.label) {
        return `${source.label} -> ${target.label}`;
      }
    }
  }

  if (event.graphId && (!event.nodeId || event.graphId === document.id)) {
    return workflowLabel;
  }

  return event.nodeId ?? event.edgeId ?? workflowLabel;
}

export function runtimeEventTypeLabel(event: GraphRuntimeEvent) {
  const [, action] = event.type.split('.');
  const normalizedAction = action ?? event.type;

  if (event.type.startsWith('task.')) {
    return `Task ${normalizedAction}`;
  }

  if (event.type.startsWith('agent.')) {
    return `Agent ${normalizedAction}`;
  }

  if (event.type.startsWith('assignment.')) {
    return `Assignment ${normalizedAction}`;
  }

  if (event.type.startsWith('dependency.')) {
    return `Dependency ${normalizedAction}`;
  }

  if (event.type.startsWith('approval.')) {
    return `Approval ${normalizedAction}`;
  }

  if (event.type.startsWith('run.')) {
    return `Run ${normalizedAction}`;
  }

  return event.type;
}

export function connectorColorForNode(type: string, direction: 'input' | 'output') {
  if (type === workflowGraphNodeTypes.agent) {
    return direction === 'input'
      ? 'var(--workflow-connector-agent-input)'
      : 'var(--workflow-connector-agent-output)';
  }

  if (type === workflowGraphNodeTypes.tool) {
    return direction === 'input'
      ? 'var(--workflow-connector-tool-input)'
      : 'var(--workflow-connector-tool-output)';
  }

  if (type === workflowGraphNodeTypes.memory) {
    return direction === 'input'
      ? 'var(--workflow-connector-memory-input)'
      : 'var(--workflow-connector-memory-output)';
  }

  if (type === workflowGraphNodeTypes.artifact) {
    return direction === 'input'
      ? 'var(--workflow-connector-task-input)'
      : 'var(--workflow-connector-task-output)';
  }

  if (type === workflowGraphNodeTypes.approval) {
    return direction === 'input'
      ? 'var(--workflow-connector-approval-input)'
      : 'var(--workflow-connector-approval-output)';
  }

  if (type === workflowGraphNodeTypes.task) {
    return direction === 'input'
      ? 'var(--workflow-connector-task-input)'
      : 'var(--workflow-connector-task-output)';
  }

  return direction === 'input'
    ? 'var(--workflow-connector-default-input)'
    : 'var(--workflow-connector-default-output)';
}

function formatCount(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function nodeFacts(node: GraphNode) {
  const toolCount = readDataStringArray(node, 'toolIds').length;
  const memoryCount = readDataStringArray(node, 'memoryIds').length;

  if (node.type === workflowGraphNodeTypes.agent) {
    const modelProfileId = readDataString(node, 'modelProfileId');
    const modelProfileName = readDataString(node, 'modelProfileName');
    const handoffCount = readDataStringArray(node, 'handoffAgentIds').length;
    const personaSlug = readDataString(node, 'personaSlug');
    const personaVersionStatus = readDataString(node, 'personaVersionStatus');
    const personaVersionId = readDataString(node, 'personaVersionId');
    return [
      personaSlug
        ? `Persona: @${personaSlug}${
            personaVersionStatus === 'outdated' ? ' has newer version' : ''
          }`
        : null,
      personaVersionId ? `Persona version: ${shortPersonaVersionId(personaVersionId)}` : null,
      modelProfileId ? `Model: ${modelProfileName || modelProfileId}` : 'No model selected',
      toolCount > 0 ? formatCount(toolCount, 'tool') : 'No tools',
      memoryCount > 0 ? formatCount(memoryCount, 'memory', 'memories') : 'No memories',
      handoffCount > 0 ? `${formatCount(handoffCount, 'handoff')} enabled` : null,
    ].filter((fact): fact is string => Boolean(fact));
  }

  if (node.type === workflowGraphNodeTypes.task) {
    const agentName = readDataString(node, 'agentName');
    const agentId = readDataString(node, 'agentId');
    const dependencyCount = readDataNumber(node, 'dependencyCount');
    const downstreamCount = readDataNumber(node, 'downstreamCount');
    const humanApprovalRequired = readDataBoolean(node, 'humanApprovalRequired');
    return [
      agentName ?? (agentId ? 'Agent assigned' : 'No agent assigned'),
      dependencyCount > 0 ? `${formatCount(dependencyCount, 'dependency', 'dependencies')}` : null,
      downstreamCount > 0 ? `${formatCount(downstreamCount, 'next task')}` : null,
      toolCount > 0 ? formatCount(toolCount, 'tool') : 'No tools',
      memoryCount > 0 ? formatCount(memoryCount, 'memory', 'memories') : 'No memories',
      humanApprovalRequired ? 'Needs approval' : null,
    ].filter((fact): fact is string => Boolean(fact));
  }

  if (node.type === workflowGraphNodeTypes.tool) {
    const explicitToolCount = readDataNumber(node, 'toolCount');
    const aggregateToolCount = explicitToolCount > 0 ? explicitToolCount : toolCount;
    const toolNames = readDataStringArray(node, 'toolNames');
    const toolIds = readDataStringArray(node, 'toolIds');
    const toolCues = readDataStringArray(node, 'toolCues');
    const displayToolNames = toolNames.length > 0 ? toolNames : toolIds;
    const visibleToolNames = displayToolNames.slice(0, 3);
    return [
      ...visibleToolNames,
      displayToolNames.length > visibleToolNames.length
        ? `+${displayToolNames.length - visibleToolNames.length} more`
        : null,
      ...toolCues.slice(0, 3),
      aggregateToolCount > 0 ? formatCount(aggregateToolCount, 'tool') : 'No tools',
    ].filter((fact): fact is string => Boolean(fact));
  }

  if (node.type === workflowGraphNodeTypes.memory) {
    const memoryType = readDataString(node, 'memoryType');
    const scope = readDataString(node, 'scope');
    const catalogRefType = readDataString(node, 'catalogRefType');
    const catalogMemoryType = readDataString(node, 'catalogMemoryType');
    const catalogMode = readDataString(node, 'catalogMode');
    const catalogSensitive = readDataBoolean(node, 'catalogSensitive');
    const catalogEmbedded = readDataBoolean(node, 'catalogEmbedded');
    const backendMemoryLinkCount = readDataNumber(node, 'backendMemoryLinkCount');
    return [
      memoryType ? `${memoryType} memory` : 'Workflow memory',
      scope ? `${scope} scope` : null,
      catalogRefType ? catalogRefType.replace(/_/g, ' ') : null,
      catalogMemoryType ? catalogMemoryType.replace(/_/g, ' ') : null,
      catalogMode ? catalogMode.replace(/_/g, ' ') : null,
      catalogSensitive ? 'Sensitive' : null,
      catalogEmbedded ? 'Embedded' : null,
      backendMemoryLinkCount > 0
        ? formatCount(backendMemoryLinkCount, 'backend link')
        : 'No backend links',
    ].filter((fact): fact is string => Boolean(fact));
  }

  if (node.type === workflowGraphNodeTypes.artifact) {
    const artifactType = readDataString(node, 'artifactType');
    const mediaType = readDataString(node, 'mediaType');
    const producerTaskName = readDataString(node, 'producerTaskName');
    const producerTaskId = readDataString(node, 'producerTaskId');
    return [
      artifactType ? `${artifactType} artifact` : 'Workflow artifact',
      mediaType || null,
      producerTaskName || producerTaskId
        ? `Produced by: ${producerTaskName || producerTaskId}`
        : 'No producer task',
    ].filter((fact): fact is string => Boolean(fact));
  }

  if (node.type === workflowGraphNodeTypes.router) {
    const edgeType = readDataString(node, 'edgeType');
    const condition = readDataString(node, 'condition');
    return [condition ? 'Conditional route' : edgeType ? `${edgeType} route` : 'Route'];
  }

  if (node.type === workflowGraphNodeTypes.approval) {
    const taskName = readDataString(node, 'taskName');
    const taskId = readDataString(node, 'taskId');
    return [
      taskName || taskId ? `For task: ${taskName || taskId}` : null,
      'Human approval gate',
      'Task-owned setting',
    ].filter((fact): fact is string => Boolean(fact));
  }

  return [];
}

export function nodeToolSummary(node: GraphNode) {
  if (node.type !== workflowGraphNodeTypes.tool) {
    return null;
  }

  const toolNames = readDataStringArray(node, 'toolNames');
  const toolIds = readDataStringArray(node, 'toolIds');
  const displayToolNames = toolNames.length > 0 ? toolNames : toolIds;
  const visibleToolNames = displayToolNames.slice(0, 4);

  if (visibleToolNames.length === 0) {
    return null;
  }

  return `${visibleToolNames.join(', ')}${
    displayToolNames.length > visibleToolNames.length ? '...' : ''
  }`;
}
