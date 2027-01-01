import type { GraphEdge } from '@/modules/react-flow-graph/types';
import { workflowGraphEdgeTypes } from '@/lib/workflows/workflowGraphAdapter';
import { denseWorkflowEdgeLabelThreshold } from './graphPreferences';

export function workflowEdgeLabel(edge: GraphEdge) {
  const edgeType = typeof edge.data?.edgeType === 'string' ? edge.data.edgeType : null;
  const condition = typeof edge.label === 'string' ? edge.label.trim() : '';

  if (edge.type === workflowGraphEdgeTypes.assignment) {
    return 'Assignment';
  }

  if (edge.type === workflowGraphEdgeTypes.condition || edgeType === 'conditional') {
    return condition ? 'Conditional' : 'No condition';
  }

  if (edgeType === 'success') {
    return 'Success';
  }

  if (edgeType === 'failure') {
    return 'Failure';
  }

  if (edge.type === workflowGraphEdgeTypes.dataFlow) {
    return 'Data flow';
  }

  if (edge.type === workflowGraphEdgeTypes.tool) {
    return 'Tool access';
  }

  if (edge.type === workflowGraphEdgeTypes.memory) {
    return 'Memory access';
  }

  if (edge.type === workflowGraphEdgeTypes.approval) {
    return condition || 'Requires approval';
  }

  if (edge.type === workflowGraphEdgeTypes.handoff) {
    return 'Handoff';
  }

  return 'Dependency';
}

export function workflowEdgeLabelClassName(edge: GraphEdge) {
  const edgeType = typeof edge.data?.edgeType === 'string' ? edge.data.edgeType : null;

  if (edge.type === workflowGraphEdgeTypes.assignment) {
    return 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-500';
  }

  if (edge.type === workflowGraphEdgeTypes.condition || edgeType === 'conditional') {
    return 'border-violet-300 bg-violet-50 text-violet-800 hover:border-violet-500';
  }

  if (edgeType === 'success') {
    return 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-500';
  }

  if (edgeType === 'failure') {
    return 'border-red-300 bg-red-50 text-red-800 hover:border-red-500';
  }

  if (edge.type === workflowGraphEdgeTypes.dataFlow) {
    return 'border-sky-300 bg-sky-50 text-sky-800 hover:border-sky-500';
  }

  if (edge.type === workflowGraphEdgeTypes.memory) {
    return 'border-cyan-300 bg-cyan-50 text-cyan-800 hover:border-cyan-500';
  }

  if (edge.type === workflowGraphEdgeTypes.approval) {
    return 'border-blue-300 bg-blue-50 text-blue-800 hover:border-blue-500 dark:border-blue-300/40 dark:bg-blue-500/12 dark:text-blue-100 dark:hover:border-blue-200/70';
  }

  return 'border-neutral-200 bg-white text-neutral-600 hover:border-sky-300 hover:text-sky-700 dark:border-white/10 dark:bg-slate-950/78 dark:text-slate-300 dark:hover:border-sky-300/40 dark:hover:text-sky-200';
}

function compactWorkflowEdgeLabel(edge: GraphEdge) {
  const edgeType = typeof edge.data?.edgeType === 'string' ? edge.data.edgeType : null;

  if (edge.type === workflowGraphEdgeTypes.assignment) {
    return 'Agent';
  }

  if (edge.type === workflowGraphEdgeTypes.dataFlow) {
    return 'Data';
  }

  if (edge.type === workflowGraphEdgeTypes.tool) {
    return 'Tool';
  }

  if (edge.type === workflowGraphEdgeTypes.memory) {
    return 'Memory';
  }

  if (edge.type === workflowGraphEdgeTypes.approval) {
    return 'Approval';
  }

  if (edge.type === workflowGraphEdgeTypes.handoff) {
    return 'Handoff';
  }

  if (!edgeType || edgeType === 'dependency') {
    return 'Dep';
  }

  return null;
}

export function workflowEdgeLabelPresentation({
  edge,
  edgeCount,
  selected,
  showAllLabels,
  validationIssueCount,
}: {
  edge: GraphEdge;
  edgeCount: number;
  selected: boolean;
  showAllLabels: boolean;
  validationIssueCount: number;
}) {
  const label = workflowEdgeLabel(edge);
  const edgeType = typeof edge.data?.edgeType === 'string' ? edge.data.edgeType : null;
  const isBranchingEdge =
    edge.type === workflowGraphEdgeTypes.condition ||
    edgeType === 'conditional' ||
    edgeType === 'success' ||
    edgeType === 'failure';
  const isApprovalEdge = edge.type === workflowGraphEdgeTypes.approval;

  // Dense canvases hide routine labels until the relationship is selected, but keep
  // approval, branching, and invalid edges visible because those states are operational cues.
  if (
    showAllLabels ||
    (edgeCount < denseWorkflowEdgeLabelThreshold &&
      edge.type !== workflowGraphEdgeTypes.assignment) ||
    selected ||
    validationIssueCount > 0 ||
    isBranchingEdge ||
    isApprovalEdge
  ) {
    return { label, fullLabel: label, compact: false };
  }

  return { label: compactWorkflowEdgeLabel(edge), fullLabel: label, compact: true, hidden: true };
}
