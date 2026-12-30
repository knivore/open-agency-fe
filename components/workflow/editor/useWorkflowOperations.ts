import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type {
  WorkflowDefinition,
  WorkflowRuntimeGovernanceOperatorPayload,
} from '@/types/workflows';
import type { WorkflowMemoryLinkTargetType, MemoryCatalogRefType } from '@/types/memory';
import { conversationsApi } from '@/lib/api/backend/conversations';
import { schedulesApi } from '@/lib/api/backend/schedules';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import { applyMonitoringPatch, applyRuntimeGovernancePatch } from './workflowPatches';

export function useWorkflowOperations(
  resources: WorkflowResourcesModel,
  draft: WorkflowDraftStateModel
) {
  const {
    workflowId,
    queryClient,
    runtimeGovernanceDisplayPatch,
    setRuntimeGovernanceDisplayPatch,
    workflowMemoryLinksQuery,
    actorUserId,
    schedulesQuery,
  } = resources;
  const { monitoringDisplayPatch, setMonitoringDisplayPatch } = draft;

  const updateMonitoringMutation = useMutation({
    mutationFn: (patch: Record<string, unknown>) =>
      workflowsApi.updateWorkflowMonitoring(workflowId, patch),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.backendWorkflow(workflowId) });
      const previousWorkflow = queryClient.getQueryData<WorkflowDefinition>(
        queryKeys.backendWorkflow(workflowId)
      );
      const previousDisplayPatch = monitoringDisplayPatch;

      setMonitoringDisplayPatch((current) => ({
        ...current,
        ...patch,
      }));

      if (previousWorkflow?.monitoring) {
        queryClient.setQueryData<WorkflowDefinition>(queryKeys.backendWorkflow(workflowId), {
          ...previousWorkflow,
          monitoring: applyMonitoringPatch(previousWorkflow.monitoring, patch),
        });
      }

      return { previousWorkflow, previousDisplayPatch };
    },
    onSuccess: async (response, patch) => {
      queryClient.setQueryData<WorkflowDefinition | undefined>(
        queryKeys.backendWorkflow(workflowId),
        (previousWorkflow) => {
          const responseMonitoring = response.monitoring ?? response.workflow.monitoring;

          if (!previousWorkflow) {
            return responseMonitoring
              ? {
                  ...response.workflow,
                  monitoring: applyMonitoringPatch(responseMonitoring, patch),
                }
              : response.workflow;
          }

          const mergedMonitoring =
            responseMonitoring ?? response.workflow.monitoring ?? previousWorkflow.monitoring;

          return {
            ...previousWorkflow,
            ...response.workflow,
            metadata: {
              ...(previousWorkflow.metadata ?? {}),
              ...(response.workflow.metadata ?? {}),
            },
            monitoring: mergedMonitoring
              ? applyMonitoringPatch(mergedMonitoring, patch)
              : previousWorkflow.monitoring,
          };
        }
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowMonitoringEvents(workflowId),
        }),
      ]);
    },
    onError: (_error, _patch, context) => {
      if (context?.previousWorkflow) {
        queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), context.previousWorkflow);
      }
      setMonitoringDisplayPatch(context?.previousDisplayPatch ?? {});
    },
  });

  const updateRuntimeGovernanceMutation = useMutation({
    mutationFn: (patch: Record<string, unknown>) =>
      workflowsApi.updateWorkflowRuntimeGovernance(workflowId, patch),
    onMutate: async (patch) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.cancelQueries({
          queryKey: queryKeys.backendWorkflowRuntimeGovernance(workflowId),
        }),
      ]);
      const previousWorkflow = queryClient.getQueryData<WorkflowDefinition>(
        queryKeys.backendWorkflow(workflowId)
      );
      const previousRuntimeGovernance =
        queryClient.getQueryData<WorkflowRuntimeGovernanceOperatorPayload>(
          queryKeys.backendWorkflowRuntimeGovernance(workflowId)
        );
      const previousDisplayPatch = runtimeGovernanceDisplayPatch;

      setRuntimeGovernanceDisplayPatch((current) => ({
        ...current,
        ...patch,
      }));

      const currentGovernance = previousRuntimeGovernance ?? previousWorkflow?.runtime_governance;
      if (currentGovernance) {
        const optimisticGovernance = applyRuntimeGovernancePatch(currentGovernance, patch);
        queryClient.setQueryData(
          queryKeys.backendWorkflowRuntimeGovernance(workflowId),
          optimisticGovernance
        );
        if (previousWorkflow) {
          queryClient.setQueryData<WorkflowDefinition>(queryKeys.backendWorkflow(workflowId), {
            ...previousWorkflow,
            runtime_governance: optimisticGovernance,
          });
        }
      }

      return { previousWorkflow, previousRuntimeGovernance, previousDisplayPatch };
    },
    onSuccess: async (response, patch) => {
      const responseGovernance =
        response.runtime_governance ?? response.workflow.runtime_governance;

      if (responseGovernance) {
        const mergedGovernance = applyRuntimeGovernancePatch(responseGovernance, patch);
        queryClient.setQueryData(
          queryKeys.backendWorkflowRuntimeGovernance(workflowId),
          mergedGovernance
        );
      }

      queryClient.setQueryData<WorkflowDefinition | undefined>(
        queryKeys.backendWorkflow(workflowId),
        (previousWorkflow) => {
          if (!previousWorkflow) {
            return {
              ...response.workflow,
              runtime_governance: responseGovernance
                ? applyRuntimeGovernancePatch(responseGovernance, patch)
                : response.workflow.runtime_governance,
            };
          }

          const mergedGovernance =
            responseGovernance ??
            response.workflow.runtime_governance ??
            previousWorkflow.runtime_governance;

          return {
            ...previousWorkflow,
            ...response.workflow,
            metadata: {
              ...(previousWorkflow.metadata ?? {}),
              ...(response.workflow.metadata ?? {}),
            },
            runtime_governance: mergedGovernance
              ? applyRuntimeGovernancePatch(mergedGovernance, patch)
              : previousWorkflow.runtime_governance,
          };
        }
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowRuntimeGovernance(workflowId),
        }),
      ]);
    },
    onError: (_error, _patch, context) => {
      if (context?.previousWorkflow) {
        queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), context.previousWorkflow);
      }
      if (context?.previousRuntimeGovernance) {
        queryClient.setQueryData(
          queryKeys.backendWorkflowRuntimeGovernance(workflowId),
          context.previousRuntimeGovernance
        );
      }
      setRuntimeGovernanceDisplayPatch(context?.previousDisplayPatch ?? {});
    },
  });

  const updateSharedMemoryMutation = useMutation({
    mutationFn: (patch: Record<string, unknown>) =>
      workflowsApi.updateWorkflowSharedMemory(workflowId, patch),
    onSuccess: async (response) => {
      queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), response.workflow);
      queryClient.setQueryData(
        queryKeys.backendWorkflowSharedMemory(workflowId),
        response.shared_memory
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowSharedMemory(workflowId),
        }),
      ]);
    },
  });

  const addWorkflowMemoryLinkMutation = useMutation({
    mutationFn: ({
      targetType,
      targetId,
      refId,
      refType,
    }: {
      targetType: WorkflowMemoryLinkTargetType;
      targetId: string | null;
      refId: string;
      refType: MemoryCatalogRefType;
    }) =>
      workflowsApi.addWorkflowMemoryLink(workflowId, {
        targetType,
        targetId,
        refType,
        refId,
      }),
    onSuccess: async (response) => {
      queryClient.setQueryData(queryKeys.backendWorkflowMemoryLinks(workflowId), {
        workflowId,
        items: response.items,
      });
      queryClient.setQueryData(queryKeys.backendWorkflow(workflowId), response.workflow);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowMemoryLinks(workflowId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
      ]);
      toast.success('Memory linked.');
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to link memory.');
    },
  });

  const deleteWorkflowMemoryLinkMutation = useMutation({
    mutationFn: (linkId: string) => workflowsApi.deleteWorkflowMemoryLink(workflowId, linkId),
    onSuccess: async (_, linkId) => {
      queryClient.setQueryData(
        queryKeys.backendWorkflowMemoryLinks(workflowId),
        workflowMemoryLinksQuery.data
          ? {
              ...workflowMemoryLinksQuery.data,
              items: workflowMemoryLinksQuery.data.items.filter((link) => link.id !== linkId),
            }
          : undefined
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowMemoryLinks(workflowId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
      ]);
      toast.success('Memory link removed.');
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to remove memory link.');
    },
  });

  const monitorApprovalMutation = useMutation({
    mutationFn: async ({
      approvalRequestId,
      action,
      reason,
      steeringParameters,
    }: {
      approvalRequestId: string;
      action: 'approve' | 'reject' | 'request_changes' | 'split';
      reason?: string | null;
      steeringParameters?: Record<string, unknown>;
    }) => {
      if (action === 'approve') {
        return conversationsApi.approveApprovalRequest(approvalRequestId, {
          user_id: actorUserId,
          reason,
          ...(steeringParameters ? { steering_parameters: steeringParameters } : {}),
        });
      }
      if (action === 'reject') {
        return conversationsApi.rejectApprovalRequest(approvalRequestId, {
          user_id: actorUserId,
          reason,
        });
      }
      if (action === 'request_changes') {
        return conversationsApi.requestChangesToApprovalRequest(approvalRequestId, {
          user_id: actorUserId,
          reason,
        });
      }
      return conversationsApi.splitApprovalRequest(approvalRequestId, {
        user_id: actorUserId,
        reason,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowMonitoringEvents(workflowId),
        }),
      ]);
    },
  });

  const dispatchMonitorProposalMutation = useMutation({
    mutationFn: ({
      proposalEventId,
      operatorNote,
    }: {
      proposalEventId: string;
      operatorNote?: string;
    }) =>
      workflowsApi.dispatchMonitoringProposalToMainAgent(workflowId, proposalEventId, {
        operator_note: operatorNote,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.backendWorkflowMonitoringEvents(workflowId),
      });
    },
  });

  const toggleScheduleMutation = useMutation({
    mutationFn: async (scheduleId: string) => {
      const schedule = schedulesQuery.data?.find((item) => item.id === scheduleId);
      if (schedule?.enabled) {
        return schedulesApi.disableSchedule(scheduleId);
      }
      return schedulesApi.enableSchedule(scheduleId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.backendWorkflowSchedules(workflowId),
      });
    },
  });

  const deleteScheduleMutation = useMutation({
    mutationFn: (scheduleId: string) => schedulesApi.deleteSchedule(scheduleId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.backendWorkflowSchedules(workflowId),
      });
    },
  });

  const updateScheduleMutation = useMutation({
    mutationFn: ({ scheduleId, patch }: { scheduleId: string; patch: Record<string, unknown> }) =>
      schedulesApi.patchSchedule(scheduleId, patch),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.backendWorkflowSchedules(workflowId),
      });
    },
  });

  const createScheduleMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => schedulesApi.createSchedule(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.backendWorkflowSchedules(workflowId),
      });
    },
  });

  const triggerScheduleMutation = useMutation({
    mutationFn: (scheduleId: string) => schedulesApi.triggerNow(scheduleId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowSchedules(workflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowRuns(workflowId) }),
      ]);
    },
  });
  return {
    updateMonitoringMutation,
    updateRuntimeGovernanceMutation,
    updateSharedMemoryMutation,
    monitorApprovalMutation,
    dispatchMonitorProposalMutation,
    addWorkflowMemoryLinkMutation,
    deleteWorkflowMemoryLinkMutation,
    createScheduleMutation,
    toggleScheduleMutation,
    triggerScheduleMutation,
    updateScheduleMutation,
    deleteScheduleMutation,
  };
}

export type WorkflowOperationsModel = ReturnType<typeof useWorkflowOperations>;
