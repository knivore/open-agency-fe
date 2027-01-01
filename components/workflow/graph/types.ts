import type {
  WorkflowGraphAdapterOptions,
  WorkflowGraphValidationIssue,
} from '@/lib/workflows/workflowGraphAdapter';
import type { WorkflowDefinition, WorkflowCapabilityTag } from '@/types/workflows';
import type { GraphDocument, GraphRuntimeEvent, GraphEdge } from '@/modules/react-flow-graph/types';
import type { PersonaAgentVersionNotice } from '@/lib/workflows/personaVersioning';
import type { ToolDefinition } from '@/types/tools';

export interface WorkflowGraphCanvasProps extends WorkflowGraphAdapterOptions {
  workflow: WorkflowDefinition;
  document?: GraphDocument;
  className?: string;
  readOnly?: boolean;
  showInspector?: boolean;
  onWorkflowChange?: (workflow: WorkflowDefinition) => void;
  onGraphChange?: (document: GraphDocument) => void;
  simulation?: boolean;
  /** Live can inspect configured connections. Missing snapshots must never opt in. */
  inspectConnections?: boolean;
  recordedSequence?: (id: string, jump: (id: string) => void, peer?: string) => React.ReactNode;
  runSequence?: React.ReactNode;
  onCloseRunSequence?: () => void;
  replay?: import('@/modules/react-flow-graph/useReplayCursor').ReplayCursor;
  runtimeEvents?: GraphRuntimeEvent[];
  hideRuntimeRunFilter?: boolean;
  agentObservabilityMetrics?: ObservabilityAgentMetrics[];
  personaVersionNotices?: PersonaAgentVersionNotice[];
  workflowValidationIssues?: string[];
  memoryLinkCountsByTarget?: Record<string, number>;
  onValidationIssues?: (issues: WorkflowGraphValidationIssue[]) => void;
  onSelectTask?: (taskId: string | null) => void;
  onSelectApproval?: (taskId: string | null) => void;
  onSelectAgent?: (agentId: string | null) => void;
  onSelectTool?: (toolId: string | null, toolIds?: string[], toolNodeId?: string | null) => void;
  onSelectMemory?: (memoryId: string | null) => void;
  onSelectArtifact?: (artifactId: string | null) => void;
  onSelectEdge?: (edge: GraphEdge | null) => void;
  onStartEditing?: () => void;
  onSaveWorkflow?: () => void;
  onRunWorkflow?: () => void;
  saveWorkflowDisabled?: boolean;
  runWorkflowDisabled?: boolean;
  toolDefinitions?: ToolDefinition[];
  workflowCapabilityTags?: WorkflowCapabilityTag[];
  runtimeControls?: WorkflowGraphRuntimeControls;
}

export interface WorkflowGraphRuntimeControls {
  runId?: string | null;
  status?: string | null;
  approvalToolId?: string | null;
  approvalLabel?: string | null;
  checkpointResumeTaskId?: string | null;
  canRequestSteering?: boolean;
  isPending?: boolean;
  onRequestSteering?: (target: WorkflowGraphSteeringTarget) => void;
  onResumeRun?: (runId: string) => void;
  onRetryTask?: (runId: string, taskId: string) => void;
  onResumeFromCheckpoint?: (runId: string) => void;
  onApproveTool?: (runId: string, toolId: string) => void;
  onRejectTool?: (runId: string, toolId: string) => void;
}

interface WorkflowGraphSteeringTarget {
  taskId?: string | null;
  agentId?: string | null;
}

export interface WorkflowGraphNodeRuntimeControl {
  kind: 'resume' | 'retryTask' | 'checkpointResume' | 'nativeApproval';
  runId: string;
  status: string | null;
  label: string;
  taskId?: string | null;
  toolId?: string | null;
  toolLabel?: string | null;
}

export interface ObservabilityAgentMetrics {
  agent_id: string;
  total_tokens?: number;
  context_health?: {
    latest?: Record<string, unknown> | null;
  };
}
