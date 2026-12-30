type WorkflowExecutionHost = 'local' | 'docker';

export type WorkflowAutoSaveStatus = 'idle' | 'saving' | 'saved' | 'blocked' | 'error';

export type WorkflowScopedState<T> = {
  workflowId: string;
  value: T;
};

export interface SelectedGraphEdgeReference {
  id: string;
  agentId: string | null;
  taskId: string | null;
  toolId: string | null;
  toolIds: string[];
  memoryId: string | null;
  sourceTaskId: string | null;
  targetTaskId: string | null;
}

export interface WorkflowUpdateOverrides {
  defaultRuntimeAdapterId?: string;
  allowedRuntimeAdapterIds?: string[];
  executionHost?: WorkflowExecutionHost;
  keepEditing?: boolean;
}
