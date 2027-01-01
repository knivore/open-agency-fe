import type { WorkflowDefinition } from '@/types/workflows';

// Workflow names and editable metadata never determine whether deletion is allowed.
export function isProtectedWorkflow(workflow: WorkflowDefinition) {
  return (
    workflow.monitoring?.deletion_protected === true ||
    workflow.monitoring?.is_main_agent_default_workflow === true
  );
}
