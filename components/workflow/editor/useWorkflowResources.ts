import { useSession } from 'next-auth/react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useMemo, useRef } from 'react';
import { useQueryClient, useQuery, useQueries } from '@tanstack/react-query';
import type { AuthUser } from '@/types/auth';
import type { MemoryTypeTabId } from '@/types/memory';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { runsApi } from '@/lib/api/backend/runs';
import { observabilityApi } from '@/lib/api/backend/observability';
import { logsApi } from '@/lib/api/backend/logs';
import { memoriesApi } from '@/lib/api/backend/memory';
import { schedulesApi } from '@/lib/api/backend/schedules';
import { behaviorProfilesApi } from '@/lib/api/backend/behaviorProfiles';
import { agentsApi } from '@/lib/api/backend/agents';
import { runtimeAdaptersApi } from '@/lib/api/backend/runtimeAdapters';
import { toolsApi } from '@/lib/api/backend/tools';
import { credentialsApi } from '@/lib/api/backend/credentials';
import type { ConnectorCapabilitiesPayload } from '@/types/integrations';
import type { SelectedGraphEdgeReference, WorkflowScopedState } from './types';
import { workflowRunTimestamp, workflowGraphRunEventLimit, workflowRunHasEnded } from './runtime';
import type { BackendWorkflowValidationSummary } from './validation';

function normalizeWorkflowTab(value: string | null) {
  void value;
  return 'graph' as const;
}

function isWorkflowMode(value: string | null): value is 'edit' {
  return value === 'edit';
}

export function useWorkflowResources({ workflowId }: { workflowId: string }) {
  const { data: session } = useSession();
  const user = session?.user as AuthUser | undefined;
  const actorUserId = user?.id || user?.email || 'web-user';
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [selectedGraphAgentId, setSelectedGraphAgentId] = useState<string | null>(null);
  const [selectedGraphToolId, setSelectedGraphToolId] = useState<string | null>(null);
  const [selectedGraphToolIds, setSelectedGraphToolIds] = useState<string[]>([]);
  const [selectedGraphToolNodeId, setSelectedGraphToolNodeId] = useState<string | null>(null);
  const [toolDrawerSearch, setToolDrawerSearch] = useState('');
  const [httpRequestSetupModeByToolId, setHttpRequestSetupModeByToolId] = useState<
    Record<string, 'binding' | 'parameters'>
  >({});
  const [selectedGraphMemoryId, setSelectedGraphMemoryId] = useState<string | null>(null);
  const [selectedGraphArtifactId, setSelectedGraphArtifactId] = useState<string | null>(null);
  const [selectedGraphApprovalTaskId, setSelectedGraphApprovalTaskId] = useState<string | null>(
    null
  );
  const [selectedMemoryTypeTab, setSelectedMemoryTypeTab] = useState<MemoryTypeTabId>('all');
  const [personaQuickCreateAgentId, setPersonaQuickCreateAgentId] = useState('');
  const [agentPromotionState, setAgentPromotionState] = useState({
    agentId: '',
    editorOpen: false,
    globalId: '',
    replaceWorkflowAgent: false,
  });
  const [selectedGraphEdgeRef, setSelectedGraphEdgeRef] =
    useState<SelectedGraphEdgeReference | null>(null);
  const queryClient = useQueryClient();
  const requestedTab = searchParams.get('tab');
  const activeTab = normalizeWorkflowTab(requestedTab);
  const shouldRefreshRuntimeActivity = activeTab === 'graph';

  const workflowQuery = useQuery({
    queryKey: queryKeys.backendWorkflow(workflowId),
    queryFn: () => workflowsApi.getWorkflow(workflowId),
  });

  const runsQuery = useQuery({
    queryKey: queryKeys.backendWorkflowRuns(workflowId),
    queryFn: () => runsApi.listRunsForWorkflow(workflowId),
    refetchInterval: shouldRefreshRuntimeActivity ? 3000 : false,
  });
  const monitoringEventsQuery = useQuery({
    queryKey: queryKeys.backendWorkflowMonitoringEvents(workflowId),
    queryFn: () => workflowsApi.listWorkflowMonitoringEvents(workflowId),
    refetchInterval: shouldRefreshRuntimeActivity ? 3000 : false,
  });
  const runtimeGovernanceQuery = useQuery({
    queryKey: queryKeys.backendWorkflowRuntimeGovernance(workflowId),
    queryFn: () => workflowsApi.getWorkflowRuntimeGovernance(workflowId),
  });
  const workflowObservabilityMetricsQuery = useQuery({
    queryKey: queryKeys.backendWorkflowObservabilityMetrics(workflowId),
    queryFn: () => observabilityApi.getWorkflowMetrics(workflowId),
    refetchInterval: shouldRefreshRuntimeActivity ? 5000 : false,
  });
  const workflowModelUsageQuery = useQuery({
    queryKey: queryKeys.backendWorkflowModelUsage(workflowId),
    queryFn: () => observabilityApi.getModelUsage({ workflowId }),
    refetchInterval: shouldRefreshRuntimeActivity ? 5000 : false,
  });
  const recentWorkflowRuns = useMemo(
    () =>
      shouldRefreshRuntimeActivity
        ? [...(runsQuery.data ?? [])]
            .sort((left, right) =>
              workflowRunTimestamp(right).localeCompare(workflowRunTimestamp(left))
            )
            .slice(0, workflowGraphRunEventLimit)
        : [],
    [runsQuery.data, shouldRefreshRuntimeActivity]
  );
  const workflowRunEventsQueries = useQueries({
    queries: recentWorkflowRuns.map((run) => ({
      queryKey: queryKeys.backendRunEvents(run.id),
      queryFn: () => logsApi.listRunEvents(run.id),
      enabled: Boolean(run.id) && shouldRefreshRuntimeActivity,
      refetchInterval: workflowRunHasEnded(run) ? false : 3000,
    })),
  });
  const sharedMemoryQuery = useQuery({
    queryKey: queryKeys.backendWorkflowSharedMemory(workflowId),
    queryFn: () => workflowsApi.getWorkflowSharedMemory(workflowId),
  });
  const workflowMemoriesQuery = useQuery({
    queryKey: queryKeys.backendWorkflowMemories(workflowId),
    queryFn: async () => {
      const response = await memoriesApi.listMemories({
        scope: 'workflow',
        workflow_id: workflowId,
        status: ['active'],
        limit: 10,
      });
      return response.items;
    },
  });
  const workflowMemoryLinksQuery = useQuery({
    queryKey: queryKeys.backendWorkflowMemoryLinks(workflowId),
    queryFn: () => workflowsApi.listWorkflowMemoryLinks(workflowId),
    enabled: activeTab === 'graph',
  });
  const memoryCatalogQuery = useQuery({
    queryKey: [
      ...queryKeys.backendMemoryCatalog(),
      workflowId,
      selectedGraphMemoryId,
      'workflow',
    ] as const,
    queryFn: () =>
      memoriesApi.listMemoryCatalog({
        workflow_id: workflowId,
        target_type: 'workflow',
        status: ['active'],
        limit_per_group: 8,
      }),
    enabled: activeTab === 'graph' && Boolean(selectedGraphMemoryId),
  });
  const agentMemoryCatalogQuery = useQuery({
    queryKey: [
      ...queryKeys.backendMemoryCatalog(),
      workflowId,
      selectedGraphAgentId,
      'agent-assignment',
    ] as const,
    queryFn: () =>
      memoriesApi.listMemoryCatalog({
        workflow_id: workflowId,
        target_type: 'agent',
        target_id: selectedGraphAgentId ?? undefined,
        status: ['active'],
        limit_per_group: 8,
      }),
    enabled: activeTab === 'graph' && Boolean(selectedGraphAgentId),
  });
  const schedulesQuery = useQuery({
    queryKey: queryKeys.backendWorkflowSchedules(workflowId),
    queryFn: async () => {
      const response = await schedulesApi.listSchedules();
      return response.items.filter((schedule) => schedule.workflow_id === workflowId);
    },
  });
  const profilesQuery = useQuery({
    queryKey: queryKeys.backendBehaviorProfiles(),
    queryFn: () => behaviorProfilesApi.listProfiles(),
  });
  const agentsQuery = useQuery({
    queryKey: queryKeys.backendAgentDefinitions(),
    queryFn: async () => {
      const response = await agentsApi.listAgents();
      return response.items;
    },
  });
  const personaVersionNoticesQuery = useQuery({
    queryKey: queryKeys.backendWorkflowPersonaVersionNotices(workflowId),
    queryFn: () => workflowsApi.listWorkflowPersonaVersionNotices(workflowId),
  });
  const runtimeAdaptersQuery = useQuery({
    queryKey: queryKeys.backendRuntimeAdapters(),
    queryFn: () => runtimeAdaptersApi.listRuntimeAdapters(),
  });
  const toolsQuery = useQuery({
    queryKey: queryKeys.tools(),
    queryFn: async () => {
      const response = await toolsApi.listTools();
      return response.items;
    },
  });
  const credentialsQuery = useQuery({
    queryKey: ['connectorCredentials', workflowId],
    queryFn: async () => {
      const response = await credentialsApi.listCredentials();
      return response.items;
    },
  });
  const connectorCapabilitiesQuery = useQuery({
    queryKey: ['connectorCapabilities', workflowId],
    queryFn: async (): Promise<ConnectorCapabilitiesPayload> =>
      credentialsApi.getConnectorCredentialCapabilities(),
  });

  const requestedMode = searchParams.get('mode');
  const activeMode: 'edit' | null = isWorkflowMode(requestedMode) ? requestedMode : null;
  const isEditModeRequested = activeMode === 'edit';
  const requestedTaskId = searchParams.get('task');
  const [autoSavePhase, setAutoSavePhase] = useState<'idle' | 'saving' | 'error'>('idle');
  const [refreshConfirmOpen, setRefreshConfirmOpen] = useState(false);
  const [backendValidationSummary, setBackendValidationSummary] =
    useState<BackendWorkflowValidationSummary>({
      errors: [],
      warnings: [],
    });
  const [lastAutoSavedState, setLastAutoSavedState] = useState<WorkflowScopedState<Date | null>>({
    workflowId,
    value: null,
  });
  const [monitoringExemptionReasonState, setMonitoringExemptionReasonState] = useState<
    WorkflowScopedState<string>
  >({
    workflowId,
    value: '',
  });
  const [monitoringDisplayPatchState, setMonitoringDisplayPatchState] = useState<
    WorkflowScopedState<Record<string, unknown>>
  >({
    workflowId,
    value: {},
  });
  const [runtimeGovernanceDisplayPatch, setRuntimeGovernanceDisplayPatch] = useState<
    Record<string, unknown>
  >({});
  const suppressEditModeStartRef = useRef(false);
  const graphEdgeConditionInputRef = useRef<HTMLInputElement | null>(null);
  return {
    workflowQuery,
    workflowId,
    monitoringExemptionReasonState,
    monitoringDisplayPatchState,
    setMonitoringExemptionReasonState,
    setMonitoringDisplayPatchState,
    activeMode,
    requestedTaskId,
    searchParams,
    router,
    pathname,
    selectedGraphAgentId,
    agentPromotionState,
    setAgentPromotionState,
    toolsQuery,
    setAutoSavePhase,
    setBackendValidationSummary,
    queryClient,
    suppressEditModeStartRef,
    setSelectedGraphAgentId,
    runtimeGovernanceDisplayPatch,
    setRuntimeGovernanceDisplayPatch,
    workflowMemoryLinksQuery,
    actorUserId,
    schedulesQuery,
    runtimeGovernanceQuery,
    shouldRefreshRuntimeActivity,
    workflowObservabilityMetricsQuery,
    workflowModelUsageQuery,
    workflowRunEventsQueries,
    runsQuery,
    monitoringEventsQuery,
    autoSavePhase,
    setLastAutoSavedState,
    isEditModeRequested,
    profilesQuery,
    agentsQuery,
    personaVersionNoticesQuery,
    runtimeAdaptersQuery,
    lastAutoSavedState,
    recentWorkflowRuns,
    selectedGraphApprovalTaskId,
    selectedGraphToolId,
    selectedGraphToolNodeId,
    selectedGraphMemoryId,
    selectedGraphArtifactId,
    activeTab,
    selectedGraphToolIds,
    selectedGraphEdgeRef,
    setSelectedGraphApprovalTaskId,
    setSelectedGraphToolId,
    setSelectedGraphToolNodeId,
    setSelectedGraphMemoryId,
    setSelectedGraphArtifactId,
    setSelectedGraphEdgeRef,
    setRefreshConfirmOpen,
    personaQuickCreateAgentId,
    setPersonaQuickCreateAgentId,
    agentMemoryCatalogQuery,
    setSelectedGraphToolIds,
    credentialsQuery,
    connectorCapabilitiesQuery,
    setHttpRequestSetupModeByToolId,
    toolDrawerSearch,
    setToolDrawerSearch,
    httpRequestSetupModeByToolId,
    memoryCatalogQuery,
    selectedMemoryTypeTab,
    workflowMemoriesQuery,
    setSelectedMemoryTypeTab,
    graphEdgeConditionInputRef,
    sharedMemoryQuery,
    refreshConfirmOpen,
    backendValidationSummary,
  };
}

export type WorkflowResourcesModel = ReturnType<typeof useWorkflowResources>;
