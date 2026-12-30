export const denseWorkflowEdgeLabelThreshold = 12;

const workflowGraphDensityStorageKeyPrefix = 'agency.workflowGraphDensity';

export type WorkflowGraphDensity = 'clean' | 'detailed';

export function workflowGraphDensityStorageKey(workflowId: string) {
  return `${workflowGraphDensityStorageKeyPrefix}:${workflowId || 'unknown'}`;
}

export function readStoredWorkflowGraphDensity(workflowId: string): WorkflowGraphDensity {
  if (typeof window === 'undefined') {
    return 'clean';
  }

  const storedDensity = window.localStorage.getItem(workflowGraphDensityStorageKey(workflowId));
  return storedDensity === 'detailed' ? 'detailed' : 'clean';
}
