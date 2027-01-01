import { useEffect } from 'react';
import { useStore } from '@xyflow/react';
import { workflowSpacing } from './graphLayout';
import type { GraphDocument } from '@/modules/react-flow-graph/types';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import { cn } from '@/lib/utils';
import type { WorkflowGraphDensity } from './graphPreferences';

export function WorkflowGraphLaneBackdrop({
  document,
  density,
  onMeasure,
}: {
  document: GraphDocument;
  density: WorkflowGraphDensity;
  onMeasure: (heights: Map<string, number>) => void;
}) {
  const spacing = workflowSpacing(density);
  // Use React Flow's own ResizeObserver data. Screen-space bounds would
  // feed zoom changes back into the layout.
  const measured = useStore(
    (state) => new Map(Array.from(state.nodeLookup, ([id, n]) => [id, n.measured.height ?? 0])),
    (a, b) => a.size === b.size && [...a].every(([id, h]) => b.get(id) === h)
  );
  useEffect(() => onMeasure(measured), [onMeasure, measured]);
  const laneDefinitions = [
    {
      id: 'tools',
      label: 'Tools',
      hint: 'Capabilities available to agents',
      nodeTypes: new Set<string>([workflowGraphNodeTypes.tool]),
      className:
        'border-violet-300/45 bg-violet-100/28 text-violet-800 dark:border-violet-300/18 dark:bg-violet-400/4 dark:text-violet-200',
    },
    {
      id: 'agents',
      label: 'Agents',
      hint: 'Runtime owners and orchestrators',
      nodeTypes: new Set<string>([workflowGraphNodeTypes.agent]),
      className:
        'border-cyan-300/45 bg-cyan-100/24 text-cyan-800 dark:border-cyan-300/18 dark:bg-cyan-400/4 dark:text-cyan-200',
    },
    {
      id: 'execution',
      label: 'Execution',
      hint: 'Tasks, decisions, approvals, and outputs',
      nodeTypes: new Set<string>([
        workflowGraphNodeTypes.task,
        workflowGraphNodeTypes.router,
        workflowGraphNodeTypes.approval,
        workflowGraphNodeTypes.artifact,
      ]),
      className:
        'border-amber-300/45 bg-amber-100/22 text-amber-800 dark:border-amber-300/18 dark:bg-amber-400/4 dark:text-amber-200',
    },
    {
      id: 'resources',
      label: 'Resources',
      hint: 'Memory and supporting workflow context',
      nodeTypes: new Set<string>([workflowGraphNodeTypes.memory]),
      className:
        'border-teal-300/45 bg-teal-100/22 text-teal-800 dark:border-teal-300/18 dark:bg-teal-400/4 dark:text-teal-200',
    },
  ];

  return (
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
      {laneDefinitions.map((lane) => {
        const nodes = document.nodes.filter(
          (node) => lane.nodeTypes.has(node.type) && node.position
        );
        if (nodes.length === 0) return null;

        const minX = Math.min(...nodes.map((node) => node.position?.x ?? 0)) - 48;
        const maxX = Math.max(
          ...nodes.map(
            (node) => (node.position?.x ?? 0) + Math.max(spacing.width, node.size?.width ?? 0)
          )
        );
        const minY = Math.min(...nodes.map((node) => node.position?.y ?? 0)) - 54;
        const maxY = Math.max(
          ...nodes.map(
            (node) => (node.position?.y ?? 0) + Math.max(spacing.height, measured.get(node.id) ?? 0)
          )
        );

        return (
          <div
            key={lane.id}
            className={cn(
              'absolute border',
              density === 'clean' ? 'rounded-2xl' : 'rounded-[28px] border-dashed',
              lane.className
            )}
            style={{
              left: minX,
              top: minY,
              width: maxX - minX + 48,
              height: maxY - minY + 34,
            }}
          >
            <div className="absolute left-5 top-4 flex items-baseline gap-2">
              <span
                className={
                  density === 'clean'
                    ? 'text-xs font-bold uppercase tracking-wider'
                    : 'text-sm font-bold tracking-tight'
                }
              >
                {lane.label}
              </span>
              <span className="text-[11px] font-medium opacity-65">{lane.hint}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
