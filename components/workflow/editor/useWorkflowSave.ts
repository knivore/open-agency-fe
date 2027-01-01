import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { normalizeWorkflowAgentDefinition } from '@/lib/workflows/executionPayload';
import { rebuildWorkflowGraph } from '@/lib/workflows/workflowDefinitionMutations';
import { workflowMemoryDefinitionsFor } from '@/types/workflows';
import { applyEdgeDraftMetadata } from '@/components/workflow/useWorkflowEditorDraft';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { PersonaAgentVersionNotice } from '@/lib/workflows/personaVersioning';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowUpdateOverrides } from './types';
import { toolDefinitionsForAssignedAgents, mergeToolDefinitions } from './workflowTools';

export function useWorkflowSave(draft: WorkflowDraftStateModel, resources: WorkflowResourcesModel) {
  const { workflowPreview, workflow, applyWorkflowDefinition } = draft;
  const {
    toolsQuery,
    workflowId,
    setAutoSavePhase,
    setBackendValidationSummary,
    queryClient,
    suppressEditModeStartRef,
    setSelectedGraphAgentId,
  } = resources;

  const updateMutation = useMutation({
    mutationFn: async (overrides?: WorkflowUpdateOverrides) => {
      const nextDefaultRuntimeAdapterId =
        overrides?.defaultRuntimeAdapterId ?? draft.defaultRuntimeAdapterId;
      const nextAllowedRuntimeAdapterIds = nextDefaultRuntimeAdapterId
        ? [nextDefaultRuntimeAdapterId]
        : (overrides?.allowedRuntimeAdapterIds ?? draft.allowedRuntimeAdapterIds);
      const nextExecutionHost = overrides?.executionHost ?? draft.executionHost;
      const normalizedAgentDefinitions = draft.agentDefinitions.map((agent) => {
        const agentDefinition = { ...agent };
        delete agentDefinition.objective;
        return normalizeWorkflowAgentDefinition({
          ...agentDefinition,
          name: agent.name?.trim() || agent.id,
          description: agent.description?.trim() || null,
          instructions: agent.instructions?.trim() || null,
          system_prompt: agent.system_prompt?.trim() || null,
          role: agent.role?.trim() || null,
          backstory: agent.backstory?.trim() || null,
        });
      });
      const normalizedTaskDefinitions = draft.taskDefinitions.map((task) => ({
        ...task,
        name: task.name?.trim() || task.id,
        description: task.description?.trim() || '',
        instructions: task.instructions?.trim() || task.description?.trim() || '',
        expected_output: task.expected_output?.trim() || null,
      }));
      const assignedToolDefinitions = toolDefinitionsForAssignedAgents(
        normalizedAgentDefinitions,
        workflowPreview?.tool_definitions ?? workflow?.tool_definitions ?? [],
        toolsQuery.data?.items ?? []
      );
      const rebuiltWorkflow = rebuildWorkflowGraph({
        ...workflow,
        id: workflowId,
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        entrypoint: draft.entrypoint.trim() || undefined,
        default_runtime_adapter_id: nextDefaultRuntimeAdapterId.trim() || null,
        allowed_runtime_adapter_ids: nextAllowedRuntimeAdapterIds,
        agent_definitions: normalizedAgentDefinitions,
        task_definitions: normalizedTaskDefinitions,
        nodes: draft.workflowNodes,
        memory_definitions: workflowMemoryDefinitionsFor(workflowPreview ?? workflow),
        tool_definitions: mergeToolDefinitions(draft.toolDefinitions, assignedToolDefinitions),
        metadata: {
          ...(workflowPreview?.metadata ?? workflow?.metadata ?? {}),
          execution_host: nextExecutionHost,
          restart_active_executions: draft.restartActiveExecutions,
        },
      });
      const nextWorkflow = applyEdgeDraftMetadata(rebuiltWorkflow, draft.edgeMetadataByTaskPair);
      return workflowsApi.updateWorkflow(workflowId, nextWorkflow);
    },
    onSuccess: async (nextWorkflow, variables) => {
      setAutoSavePhase('idle');
      setBackendValidationSummary({ errors: [], warnings: [] });
      queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), nextWorkflow);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowVersions(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowPersonaVersionNotices(workflowId),
        }),
      ]);
      if (variables?.keepEditing) {
        applyWorkflowDefinition(nextWorkflow);
        return;
      }
      suppressEditModeStartRef.current = true;
      draft.stopEditing();
      draft.updateWorkflowUrl({ nextMode: null });
    },
    onError: () => {
      setAutoSavePhase('error');
    },
  });

  const useLatestPersonaMutation = useMutation({
    mutationFn: (notice: PersonaAgentVersionNotice) =>
      workflowsApi.useLatestPersonaAgent(workflowId, notice.agentId),
    onSuccess: async (response) => {
      queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), response.workflow);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowPersonaVersionNotices(workflowId),
        }),
      ]);
      toast.success('Updated the workflow to the latest persona agent.', {
        position: 'top-right',
      });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to update persona agent.', {
        position: 'top-right',
      });
    },
  });

  const keepPersonaVersionMutation = useMutation({
    mutationFn: (notice: PersonaAgentVersionNotice) =>
      workflowsApi.keepCurrentPersonaAgent(workflowId, notice.agentId),
    onSuccess: async (response) => {
      queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), response.workflow);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowPersonaVersionNotices(workflowId),
        }),
      ]);
      toast.success('Kept the current workflow persona snapshot.', {
        position: 'top-right',
      });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to keep persona snapshot.', {
        position: 'top-right',
      });
    },
  });

  const promoteWorkflowAgentMutation = useMutation({
    mutationFn: ({
      agentId,
      payload,
    }: {
      agentId: string;
      payload: {
        global_agent_id?: string | null;
        replace_workflow_agent?: boolean;
      };
    }) => workflowsApi.promoteWorkflowAgent(workflowId, agentId, payload),
    onSuccess: async (response) => {
      queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), response.workflow);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendAgentDefinitions() }),
      ]);
      if (response.workflow_updated) {
        applyWorkflowDefinition(response.workflow);
        setSelectedGraphAgentId(response.agent.id);
      }
      draft.setAgentPromotionEditorOpen(false);
      draft.setAgentPromotionGlobalId(response.agent.id);
      draft.setAgentPromotionReplaceWorkflowAgent(false);
      toast.success(
        response.workflow_updated
          ? 'Workflow agent promoted and replaced with the global catalog agent.'
          : 'Workflow agent promoted to the global catalog.',
        {
          position: 'top-right',
        }
      );
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to promote workflow agent.', {
        position: 'top-right',
      });
    },
  });
  return {
    updateMutation,
    useLatestPersonaMutation,
    keepPersonaVersionMutation,
    promoteWorkflowAgentMutation,
  };
}

export type WorkflowSaveModel = ReturnType<typeof useWorkflowSave>;
