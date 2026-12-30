import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { appFeedback } from '@/lib/appFeedback';
import type { WorkflowDefinition } from '@/types/workflows';
import type { WorkflowMemoryLinkTargetType, WorkflowMemoryLinkPayload } from '@/types/memory';

function documentLinkTargetValue(
  targetType: WorkflowMemoryLinkTargetType,
  targetId?: string | null
) {
  return `${targetType}:${targetId ?? ''}`;
}

function parseDocumentLinkTarget(value: string): {
  targetType: WorkflowMemoryLinkTargetType;
  targetId: string | null;
} {
  const [targetType, ...targetIdParts] = value.split(':');
  if (targetType === 'agent' || targetType === 'task') {
    const targetId = targetIdParts.join(':').trim();
    return { targetType, targetId: targetId || null };
  }
  return { targetType: 'workflow', targetId: null };
}

function useWorkflowLink(workflows: WorkflowDefinition[]) {
  const [selectedWorkflowId, setSelectedWorkflowId] = useState('');
  const [selectedTargetValue, setSelectedTargetValue] = useState(
    documentLinkTargetValue('workflow')
  );
  const selectedWorkflow = workflows.find((workflow) => workflow.id === selectedWorkflowId) ?? null;
  const selectedTarget = parseDocumentLinkTarget(selectedTargetValue);
  const targetOptions = selectedWorkflow
    ? [
        { value: documentLinkTargetValue('workflow'), label: 'Workflow' },
        ...(selectedWorkflow.agent_definitions ?? []).map((agent) => ({
          value: documentLinkTargetValue('agent', agent.id),
          label: `Agent: ${agent.name || agent.id}`,
        })),
        ...(selectedWorkflow.task_definitions ?? []).map((task) => ({
          value: documentLinkTargetValue('task', task.id),
          label: `Task: ${task.name || task.id}`,
        })),
      ]
    : [{ value: documentLinkTargetValue('workflow'), label: 'Workflow' }];
  return {
    workflows,
    selectedWorkflow,
    selectedWorkflowId,
    selectedTarget,
    selectedTargetValue,
    setSelectedTargetValue,
    selectWorkflow(workflowId: string) {
      // Agent and task IDs belong to the previous workflow.
      setSelectedWorkflowId(workflowId);
      setSelectedTargetValue(documentLinkTargetValue('workflow'));
    },
    targetOptions,
  };
}

export type WorkflowLinkSelection = ReturnType<typeof useWorkflowLink>;

export function useWorkflowMemoryLinks<T>(
  workflows: WorkflowDefinition[],
  {
    refType,
    reference,
    successMessage,
    errorMessage,
  }: {
    refType: 'memory' | 'memory_collection';
    reference: (item: T) => Pick<WorkflowMemoryLinkPayload, 'refType' | 'refId'>;
    successMessage: string;
    errorMessage: string;
  }
) {
  const queryClient = useQueryClient();
  const link = useWorkflowLink(workflows);
  const { selectedWorkflowId, selectedTarget } = link;
  const workflowMemoryLinksQuery = useQuery({
    queryKey: selectedWorkflowId
      ? queryKeys.backendWorkflowMemoryLinks(selectedWorkflowId)
      : [
          ...queryKeys.backendWorkflowMemoryLinks(''),
          refType === 'memory' ? 'compact-disabled' : 'disabled',
        ],
    queryFn: () => workflowsApi.listWorkflowMemoryLinks(selectedWorkflowId),
    enabled: Boolean(selectedWorkflowId),
  });

  const linkMutation = useMutation({
    mutationFn: (item: T) =>
      workflowsApi.addWorkflowMemoryLink(selectedWorkflowId, {
        targetType: selectedTarget.targetType,
        targetId: selectedTarget.targetId,
        ...reference(item),
      }),
    onSuccess: async (response) => {
      queryClient.setQueryData(queryKeys.backendWorkflowMemoryLinks(selectedWorkflowId), {
        workflowId: selectedWorkflowId,
        items: response.items,
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.backendWorkflowMemoryLinks(selectedWorkflowId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflow(selectedWorkflowId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendWorkflowList() }),
      ]);
      appFeedback.success(successMessage);
    },
    onError: (error) => {
      appFeedback.error(error instanceof Error ? error.message : errorMessage);
    },
  });

  const linkedIds = new Set(
    (workflowMemoryLinksQuery.data?.items ?? [])
      .filter(
        (link) =>
          link.targetType === selectedTarget.targetType &&
          (link.targetId ?? null) === selectedTarget.targetId &&
          link.refType === refType
      )
      .map((link) => link.refId)
  );

  return { link, linkMutation, linkedIds };
}
