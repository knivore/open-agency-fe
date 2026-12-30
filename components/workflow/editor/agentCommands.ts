import { toast } from 'sonner';
import type { AgentDefinition } from '@/types/agents';
import {
  type PersonaAgentSnapshotField,
  markPersonaAgentFieldOverrides,
  type PersonaAgentVersionNotice,
  findPersonaSourceAgent,
  applyPersonaAgentSnapshot,
} from '@/lib/workflows/personaVersioning';
import { createWorkflowGraphDraftAgentDefinition } from '@/lib/workflows/workflowGraphAdapter';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowSaveModel } from './useWorkflowSave';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { EditorGraphModel } from './editorGraph';

export function createAgentCommands(
  draft: WorkflowDraftStateModel,
  save: WorkflowSaveModel,
  preview: WorkflowPreviewModel,
  resources: WorkflowResourcesModel,
  graph: EditorGraphModel
) {
  const {
    selectedGraphAgentIndex,
    updateAgentDefinition,
    selectedGraphAgent,
    isEditing,
    visibleAgentDefinitions,
    applyWorkflowDefinition,
  } = draft;
  const { useLatestPersonaMutation } = save;
  const { personaAgentDefinitions } = preview;
  const { personaQuickCreateAgentId, setSelectedGraphAgentId, setPersonaQuickCreateAgentId } =
    resources;
  const { resolvedWorkflowPreview } = graph;

  const updateSelectedGraphAgent = (updates: Partial<AgentDefinition>) => {
    if (selectedGraphAgentIndex < 0) {
      return;
    }

    updateAgentDefinition(selectedGraphAgentIndex, updates);
  };

  const updateSelectedGraphAgentFields = (
    updates: Partial<AgentDefinition>,
    overrideFields: PersonaAgentSnapshotField[]
  ) => {
    if (!selectedGraphAgent || selectedGraphAgentIndex < 0) {
      return;
    }

    const nextAgent = markPersonaAgentFieldOverrides(
      {
        ...selectedGraphAgent,
        ...updates,
      },
      overrideFields
    );
    updateAgentDefinition(selectedGraphAgentIndex, nextAgent);
  };

  const handleUseLatestPersonaAgent = (
    notice: PersonaAgentVersionNotice,
    options: { replaceAll?: boolean } = {}
  ) => {
    if (useLatestPersonaMutation.isPending) {
      return;
    }
    const sourceAgent =
      personaAgentDefinitions.find((agent) => agent.id === notice.publishedAgentId) ??
      (selectedGraphAgent
        ? findPersonaSourceAgent(selectedGraphAgent, personaAgentDefinitions)
        : null);
    if (isEditing && selectedGraphAgent && sourceAgent) {
      updateSelectedGraphAgent(
        applyPersonaAgentSnapshot(selectedGraphAgent, sourceAgent, {
          preserveOverrides: !options.replaceAll,
        })
      );
      toast.success(
        options.replaceAll
          ? 'Replaced workflow agent fields from the latest persona.'
          : 'Updated persona fields and preserved workflow overrides.',
        { position: 'top-right' }
      );
      return;
    }
    useLatestPersonaMutation.mutate(notice);
  };

  const createPersonaBackedGraphAgent = () => {
    if (!isEditing || !personaQuickCreateAgentId) {
      return;
    }

    const personaAgent = personaAgentDefinitions.find(
      (candidate) => candidate.id === personaQuickCreateAgentId
    );
    if (!personaAgent) {
      return;
    }

    const draftAgent = createWorkflowGraphDraftAgentDefinition(visibleAgentDefinitions.length);
    const nextAgent = applyPersonaAgentSnapshot(draftAgent, personaAgent);
    applyWorkflowDefinition({
      ...resolvedWorkflowPreview,
      agent_definitions: [...(resolvedWorkflowPreview.agent_definitions ?? []), nextAgent],
    });
    setSelectedGraphAgentId(nextAgent.id);
    setPersonaQuickCreateAgentId('');
    toast.success('Added persona agent to the workflow graph.', { position: 'top-right' });
  };
  return {
    updateSelectedGraphAgentFields,
    handleUseLatestPersonaAgent,
    updateSelectedGraphAgent,
    createPersonaBackedGraphAgent,
  };
}

export type AgentCommandsModel = ReturnType<typeof createAgentCommands>;
