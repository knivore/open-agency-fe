import { ModelAdvice } from '@/components/agent-app/ModelAdvice';
import { CapabilityDetails } from '../graph/WorkflowCapabilities';
import {
  findPersonaSourceAgent,
  personaAgentSnapshotFields,
  isPersonaAgentFieldFromSnapshot,
  type PersonaAgentSnapshotField,
  isPersonaAgentFieldOverridden,
  shortPersonaVersionId,
  applyPersonaAgentSnapshot,
} from '@/lib/workflows/personaVersioning';
import {
  normalizeWorkflowAgentGuardrails,
  createWorkflowAgentGuardrailDraft,
  workflowAgentGuardrailModes,
} from '@/lib/workflows/agentGuardrails';
import { FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowOperationsModel } from './useWorkflowOperations';
import type { WorkflowSaveModel } from './useWorkflowSave';
import type { AgentCommandsModel } from './agentCommands';
import type { InspectorContentModel } from './InspectorContent';
import type { EditorGraphModel } from './editorGraph';
import { Badge } from '../../library/shadcn/badge';
import { Button } from '../../library/shadcn/button';
import { Input } from '../../library/shadcn/input';
import { Label } from '../../library/shadcn/label';
import {
  graphAgentOptionLabel,
  personaSnapshotFieldLabel,
  noModelProfileValue,
  profileNameFor,
} from './agentProfiles';
import { Textarea } from '../../library/shadcn/textarea';
import { readableMemoryValue, memoryCatalogItemKey } from './workflowMemory';

export function AgentEditor({
  draft,
  preview,
  resources,
  operations,
  save,
  agentCommands,
  inspector,
  graph,
}: {
  draft: WorkflowDraftStateModel;
  preview: WorkflowPreviewModel;
  resources: WorkflowResourcesModel;
  operations: WorkflowOperationsModel;
  save: WorkflowSaveModel;
  agentCommands: AgentCommandsModel;
  inspector: InspectorContentModel;
  graph: EditorGraphModel;
}) {
  const {
    selectedGraphAgent,
    isEditing,
    agentPromotionEditorOpen,
    setAgentPromotionEditorOpen,
    agentPromotionGlobalId,
    setAgentPromotionGlobalId,
    agentPromotionReplaceWorkflowAgent,
    setAgentPromotionReplaceWorkflowAgent,
  } = draft;
  const { behaviorProfiles, personaVersionNoticeByAgentId, personaAgentDefinitions } = preview;
  const { workflowMemoryLinksQuery, agentMemoryCatalogQuery, agentsQuery } = resources;
  const { addWorkflowMemoryLinkMutation, deleteWorkflowMemoryLinkMutation } = operations;
  const { useLatestPersonaMutation, keepPersonaVersionMutation, promoteWorkflowAgentMutation } =
    save;
  const { updateSelectedGraphAgentFields, handleUseLatestPersonaAgent, updateSelectedGraphAgent } =
    agentCommands;
  const {
    renderResourceWarnings,
    resourceIssuesFor,
    renderMemoryAccessSummary,
    renderRuntimeEventPanel,
  } = inspector;
  const { selectedGraphAgentRuntimeEvent } = graph;

  if (!selectedGraphAgent) {
    return null;
  }

  const selectedProfileId = selectedGraphAgent.model_profile_id ?? '';
  const selectedProfileKnown = behaviorProfiles.some((profile) => profile.id === selectedProfileId);
  const agentBackendLinks = (workflowMemoryLinksQuery.data?.items ?? []).filter(
    (link) => link.targetType === 'agent' && link.targetId === selectedGraphAgent.id
  );
  const agentBackendLinkKeys = new Set(
    agentBackendLinks.map((link) => `${link.refType}:${link.refId}`)
  );
  const agentCatalogItems = (agentMemoryCatalogQuery.data?.groups ?? []).flatMap((group) =>
    group.items.map((item) => ({
      groupLabel: group.label,
      item,
    }))
  );
  const memoryLinkActionPending =
    addWorkflowMemoryLinkMutation.isPending || deleteWorkflowMemoryLinkMutation.isPending;
  const selectedPersonaNotice = personaVersionNoticeByAgentId.get(selectedGraphAgent.id);
  const metadataPersonaSlug = selectedGraphAgent.metadata?.persona_slug;
  const selectedPersonaSlug =
    selectedPersonaNotice?.personaSlug ??
    (typeof metadataPersonaSlug === 'string' && metadataPersonaSlug.trim()
      ? metadataPersonaSlug.trim()
      : null);
  const metadataPersonaVersionId = selectedGraphAgent.metadata?.persona_version_id;
  const selectedPersonaVersionId =
    selectedPersonaNotice?.workflowPersonaVersionId ??
    (typeof metadataPersonaVersionId === 'string' && metadataPersonaVersionId.trim()
      ? metadataPersonaVersionId.trim()
      : null);
  const personaActionPending =
    useLatestPersonaMutation.isPending || keepPersonaVersionMutation.isPending;
  const selectedPersonaSourceAgent = findPersonaSourceAgent(
    selectedGraphAgent,
    personaAgentDefinitions
  );
  const selectedCatalogAgent = (agentsQuery.data ?? []).find(
    (agent) => agent.id === selectedGraphAgent.id
  );
  const selectedAgentGuardrails = normalizeWorkflowAgentGuardrails(selectedGraphAgent.guardrails);
  const updateSelectedAgentGuardrails = (nextGuardrails: typeof selectedAgentGuardrails) => {
    updateSelectedGraphAgentFields({ guardrails: nextGuardrails }, ['guardrails']);
  };
  const updateSelectedAgentGuardrail = (
    guardrailId: string,
    updates: Partial<(typeof selectedAgentGuardrails)[number]>
  ) => {
    updateSelectedAgentGuardrails(
      selectedAgentGuardrails.map((guardrail) =>
        guardrail.id === guardrailId ? { ...guardrail, ...updates } : guardrail
      )
    );
  };
  const personaSnapshotFieldNames = personaAgentSnapshotFields.filter((field) =>
    isPersonaAgentFieldFromSnapshot(selectedGraphAgent, field)
  );
  const personaFieldBadge = (field: PersonaAgentSnapshotField) => {
    if (!isPersonaAgentFieldFromSnapshot(selectedGraphAgent, field)) {
      return null;
    }

    const overridden = isPersonaAgentFieldOverridden(selectedGraphAgent, field);
    return (
      <Badge
        variant="outline"
        className={
          overridden
            ? 'border-amber-300 bg-amber-50 text-amber-800'
            : 'border-sky-200 bg-sky-50 text-sky-800'
        }
      >
        {overridden ? 'Overridden' : 'From persona'}
      </Badge>
    );
  };

  return (
    <div className="space-y-5">
      {renderResourceWarnings(resourceIssuesFor('agent', selectedGraphAgent.id))}

      <div className="space-y-1">
        <h3 className="text-lg font-semibold text-agent-950 dark:text-agent-100">
          {selectedGraphAgent.name}
        </h3>
        <p className="text-sm text-neutral-500 dark:text-slate-300">
          {selectedGraphAgent.role ||
            selectedGraphAgent.description ||
            'No role configured for this agent.'}
        </p>
      </div>

      <CapabilityDetails agentId={selectedGraphAgent.id} />

      {selectedPersonaSlug ? (
        <div
          className={`rounded-md border p-3 text-sm ${
            selectedPersonaNotice?.status === 'outdated'
              ? 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-300/20 dark:bg-amber-400/10 dark:text-amber-100'
              : 'border-agent-200 bg-agent-50/70 text-agent-950 dark:border-agent-400/20 dark:bg-agent-500/10 dark:text-agent-100'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">Persona agent</p>
              <p className="mt-1 text-xs">
                @{selectedPersonaSlug}
                {selectedPersonaVersionId
                  ? ` ${shortPersonaVersionId(selectedPersonaVersionId)}`
                  : ''}
                {selectedPersonaNotice?.status === 'pinned' ? ' kept for this workflow' : ''}
              </p>
            </div>
            <Badge
              variant="outline"
              className={
                selectedPersonaNotice?.status === 'outdated'
                  ? 'border-amber-300 bg-white text-amber-800 dark:border-amber-300/25 dark:bg-slate-950/70 dark:text-amber-100'
                  : 'border-agent-200 bg-white text-agent-800 dark:border-agent-400/25 dark:bg-slate-950/70 dark:text-agent-100'
              }
            >
              {selectedPersonaNotice?.status === 'outdated'
                ? 'New version'
                : selectedPersonaNotice?.status === 'pinned'
                  ? 'Kept'
                  : 'Current'}
            </Badge>
          </div>
          <p className="mt-2 text-xs leading-5">
            {selectedPersonaNotice?.message ??
              'This workflow embeds a persona-backed agent snapshot.'}
          </p>
          {selectedPersonaNotice?.status === 'outdated' ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={
                  !isEditing || personaActionPending || !selectedPersonaNotice.publishedAgentId
                }
                onClick={() => handleUseLatestPersonaAgent(selectedPersonaNotice)}
              >
                Use latest persona
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  !isEditing || personaActionPending || !selectedPersonaNotice.publishedAgentId
                }
                onClick={() =>
                  handleUseLatestPersonaAgent(selectedPersonaNotice, { replaceAll: true })
                }
              >
                Replace all fields
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!isEditing || personaActionPending}
                onClick={() => keepPersonaVersionMutation.mutate(selectedPersonaNotice)}
              >
                Keep current
              </Button>
            </div>
          ) : null}
          {!isEditing && selectedPersonaNotice?.status === 'outdated' ? (
            <p className="mt-2 text-xs">Switch to edit mode to update this persona snapshot.</p>
          ) : null}
        </div>
      ) : null}

      <div className="workflow-drawer-fieldset workflow-drawer-section-agent-catalog rounded-xl border border-agent-200/60 bg-agent-50/60 p-3 text-sm dark:border-agent-300/16 dark:bg-agent-500/10">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-cyan-500 shadow-sm" />
              <p className="truncate text-xs font-semibold uppercase tracking-[0.14em] text-neutral-600 dark:text-slate-300">
                Global agent catalog
              </p>
              <Badge variant="outline" className="shrink-0">
                {selectedCatalogAgent ? 'Published' : 'Workflow only'}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-neutral-600 dark:text-slate-300">
              Promote this workflow agent so it becomes searchable on the agent page.
            </p>
            {selectedCatalogAgent ? (
              <p className="mt-2 text-xs text-neutral-500 dark:text-slate-400">
                A global catalog entry with this agent ID already exists.
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant={agentPromotionEditorOpen ? 'outline' : 'default'}
            size="sm"
            disabled={promoteWorkflowAgentMutation.isPending}
            onClick={() => setAgentPromotionEditorOpen((current) => !current)}
          >
            {agentPromotionEditorOpen ? 'Cancel promotion' : 'Promote to global'}
          </Button>
        </div>
        {agentPromotionEditorOpen ? (
          <div className="mt-3 space-y-3 border-t border-neutral-200 pt-3 dark:border-white/10">
            <FormField
              label="Global agent ID"
              htmlFor={`graph-agent-promotion-id-${selectedGraphAgent.id}`}
              description="Keep the current ID to create or refresh the matching catalog record."
            >
              <Input
                id={`graph-agent-promotion-id-${selectedGraphAgent.id}`}
                value={agentPromotionGlobalId}
                disabled={promoteWorkflowAgentMutation.isPending}
                onChange={(event) => setAgentPromotionGlobalId(event.currentTarget.value)}
              />
            </FormField>
            <label className="flex cursor-pointer items-start gap-2 text-xs text-neutral-700 has-disabled:cursor-not-allowed dark:text-slate-300">
              <Input
                type="checkbox"
                className="mt-0.5 cursor-pointer disabled:cursor-not-allowed"
                checked={agentPromotionReplaceWorkflowAgent}
                disabled={promoteWorkflowAgentMutation.isPending}
                onChange={(event) =>
                  setAgentPromotionReplaceWorkflowAgent(event.currentTarget.checked)
                }
              />
              <span>
                Replace this workflow agent with the promoted global agent identity after promotion.
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={promoteWorkflowAgentMutation.isPending || !agentPromotionGlobalId.trim()}
                onClick={() =>
                  promoteWorkflowAgentMutation.mutate({
                    agentId: selectedGraphAgent.id,
                    payload: {
                      global_agent_id: agentPromotionGlobalId.trim(),
                      replace_workflow_agent: agentPromotionReplaceWorkflowAgent,
                    },
                  })
                }
              >
                {agentPromotionReplaceWorkflowAgent ? 'Promote and replace' : 'Promote agent'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={promoteWorkflowAgentMutation.isPending}
                onClick={() => {
                  setAgentPromotionEditorOpen(false);
                  setAgentPromotionGlobalId(selectedGraphAgent.id);
                  setAgentPromotionReplaceWorkflowAgent(false);
                }}
              >
                Dismiss
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid gap-3">
        <div className="workflow-drawer-fieldset workflow-drawer-section-agent-persona space-y-2 rounded-xl border border-agent-200/60 bg-agent-50/50 p-3 dark:border-agent-300/15 dark:bg-agent-500/10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-violet-500 shadow-sm" />
              <Label
                htmlFor={`graph-agent-persona-${selectedGraphAgent.id}`}
                className="truncate text-xs font-semibold uppercase tracking-[0.14em] text-neutral-600 dark:text-slate-300"
              >
                Persona source
              </Label>
            </div>
            <Badge variant="outline" className="shrink-0">
              {selectedPersonaSourceAgent ? 'Linked' : 'None'}
            </Badge>
          </div>
          <NativeSelect
            id={`graph-agent-persona-${selectedGraphAgent.id}`}
            value={selectedPersonaSourceAgent?.id ?? ''}
            disabled={!isEditing || personaAgentDefinitions.length === 0}
            className="workflow-drawer-input flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm dark:border-agent-300/14 dark:bg-slate-950/78 dark:text-slate-100"
            onChange={(event) => {
              const personaAgent = personaAgentDefinitions.find(
                (candidate) => candidate.id === event.target.value
              );
              if (!personaAgent) {
                return;
              }

              updateSelectedGraphAgent(applyPersonaAgentSnapshot(selectedGraphAgent, personaAgent));
            }}
          >
            <option value="">
              {personaAgentDefinitions.length === 0
                ? 'No published persona agents available'
                : 'Choose persona to fill this agent'}
            </option>
            {personaAgentDefinitions.map((personaAgent) => (
              <option key={personaAgent.id} value={personaAgent.id}>
                {graphAgentOptionLabel(
                  personaAgent,
                  personaVersionNoticeByAgentId.get(personaAgent.id)
                )}
              </option>
            ))}
          </NativeSelect>
          <p className="text-xs text-neutral-500 dark:text-slate-400">
            Selecting a persona fills this agent&apos;s identity and capability fields while keeping
            graph links and task assignments intact.
          </p>
          {personaSnapshotFieldNames.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {personaSnapshotFieldNames.map((field) => (
                <Badge key={field} variant="secondary">
                  {personaSnapshotFieldLabel(field)}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`graph-agent-name-${selectedGraphAgent.id}`}>Name</Label>
            {personaFieldBadge('name')}
          </div>
          <Input
            id={`graph-agent-name-${selectedGraphAgent.id}`}
            value={selectedGraphAgent.name}
            disabled={!isEditing}
            onChange={(event) =>
              updateSelectedGraphAgentFields({ name: event.target.value }, ['name'])
            }
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`graph-agent-role-${selectedGraphAgent.id}`}>Role</Label>
            {personaFieldBadge('role')}
          </div>
          <Input
            id={`graph-agent-role-${selectedGraphAgent.id}`}
            value={selectedGraphAgent.role ?? ''}
            disabled={!isEditing}
            onChange={(event) =>
              updateSelectedGraphAgentFields(
                {
                  role: event.target.value,
                  system_prompt: event.target.value,
                },
                ['role', 'system_prompt']
              )
            }
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`graph-agent-description-${selectedGraphAgent.id}`}>Description</Label>
            {personaFieldBadge('description')}
          </div>
          <Textarea
            id={`graph-agent-description-${selectedGraphAgent.id}`}
            value={selectedGraphAgent.description ?? ''}
            disabled={!isEditing}
            className="min-h-24"
            onChange={(event) =>
              updateSelectedGraphAgentFields(
                {
                  description: event.target.value,
                },
                ['description']
              )
            }
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`graph-agent-instructions-${selectedGraphAgent.id}`}>
              Instructions
            </Label>
            {personaFieldBadge('instructions')}
          </div>
          <Textarea
            id={`graph-agent-instructions-${selectedGraphAgent.id}`}
            value={selectedGraphAgent.instructions ?? ''}
            disabled={!isEditing}
            className="min-h-32"
            onChange={(event) =>
              updateSelectedGraphAgentFields(
                {
                  instructions: event.target.value,
                },
                ['instructions']
              )
            }
          />
        </div>

        <div className="workflow-drawer-fieldset workflow-drawer-section-agent-guardrails space-y-3 rounded-xl border border-amber-200/70 bg-amber-50/55 p-3 dark:border-amber-300/16 dark:bg-amber-400/10">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-600 dark:text-slate-300">
                  Guardrails
                </Label>
                {personaFieldBadge('guardrails')}
              </div>
              <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                Persist behavior boundaries on the workflow agent definition.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isEditing}
              onClick={() =>
                updateSelectedAgentGuardrails([
                  ...selectedAgentGuardrails,
                  createWorkflowAgentGuardrailDraft(selectedAgentGuardrails.length),
                ])
              }
            >
              Add guardrail
            </Button>
          </div>

          {selectedAgentGuardrails.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-slate-400">
              No guardrails are configured for this workflow agent.
            </p>
          ) : (
            <div className="space-y-3">
              {selectedAgentGuardrails.map((guardrail, index) => (
                <div
                  key={guardrail.id}
                  className="space-y-3 rounded-md border border-amber-200/70 bg-white/90 p-3 dark:border-amber-300/14 dark:bg-slate-950/76"
                >
                  <div className="flex items-center justify-between gap-3">
                    <Badge variant="secondary">Guardrail {index + 1}</Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={!isEditing}
                      onClick={() =>
                        updateSelectedAgentGuardrails(
                          selectedAgentGuardrails.filter(
                            (candidate) => candidate.id !== guardrail.id
                          )
                        )
                      }
                    >
                      Remove
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
                    <FormField label="Name" htmlFor={`graph-agent-guardrail-name-${guardrail.id}`}>
                      <Input
                        id={`graph-agent-guardrail-name-${guardrail.id}`}
                        value={guardrail.name}
                        disabled={!isEditing}
                        onChange={(event) =>
                          updateSelectedAgentGuardrail(guardrail.id, {
                            name: event.target.value,
                          })
                        }
                      />
                    </FormField>
                    <FormField label="Mode" htmlFor={`graph-agent-guardrail-mode-${guardrail.id}`}>
                      <NativeSelect
                        id={`graph-agent-guardrail-mode-${guardrail.id}`}
                        value={guardrail.mode ?? 'policy'}
                        disabled={!isEditing}
                        className="workflow-drawer-input flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm dark:border-amber-300/14 dark:bg-slate-950/78 dark:text-slate-100"
                        onChange={(event) =>
                          updateSelectedAgentGuardrail(guardrail.id, {
                            mode: event.target.value as typeof guardrail.mode,
                          })
                        }
                      >
                        {workflowAgentGuardrailModes.map((mode) => (
                          <option key={mode} value={mode}>
                            {mode}
                          </option>
                        ))}
                      </NativeSelect>
                    </FormField>
                  </div>
                  <FormField
                    label="Description"
                    htmlFor={`graph-agent-guardrail-description-${guardrail.id}`}
                  >
                    <Textarea
                      id={`graph-agent-guardrail-description-${guardrail.id}`}
                      value={guardrail.description ?? ''}
                      disabled={!isEditing}
                      className="min-h-20"
                      onChange={(event) =>
                        updateSelectedAgentGuardrail(guardrail.id, {
                          description: event.target.value,
                        })
                      }
                    />
                  </FormField>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`graph-agent-model-profile-${selectedGraphAgent.id}`}>
              Model profile
            </Label>
            {personaFieldBadge('model_profile_id')}
          </div>
          <NativeSelect
            id={`graph-agent-model-profile-${selectedGraphAgent.id}`}
            value={selectedProfileId || noModelProfileValue}
            disabled={!isEditing}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm dark:border-agent-300/14 dark:bg-slate-950/78 dark:text-slate-100"
            onChange={(event) =>
              updateSelectedGraphAgentFields(
                {
                  model_profile_id:
                    event.target.value === noModelProfileValue ? null : event.target.value,
                },
                ['model_profile_id']
              )
            }
          >
            <option value={noModelProfileValue}>No profile</option>
            {selectedProfileId && !selectedProfileKnown ? (
              <option value={selectedProfileId}>
                {profileNameFor(selectedProfileId, behaviorProfiles)}
              </option>
            ) : null}
            {behaviorProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </NativeSelect>
          <ModelAdvice
            key={resources.workflowId + ':' + selectedGraphAgent.id}
            workflowId={resources.workflowId}
            agentId={selectedGraphAgent.id}
            role={selectedGraphAgent.role || selectedGraphAgent.name}
            current={selectedProfileId}
            profiles={behaviorProfiles}
            onSelect={
              isEditing
                ? (id) =>
                    updateSelectedGraphAgentFields({ model_profile_id: id || null }, [
                      'model_profile_id',
                    ])
                : undefined
            }
          />
        </div>

        {renderMemoryAccessSummary('agent', selectedGraphAgent.id, (memoryId) =>
          updateSelectedGraphAgentFields(
            {
              memory_ids: (selectedGraphAgent.memory_ids ?? []).filter(
                (candidateId) => candidateId !== memoryId
              ),
            },
            ['memory_ids']
          )
        )}

        <div className="space-y-3 rounded-md border border-teal-200/60 bg-teal-50/55 p-3 dark:border-teal-300/16 dark:bg-teal-500/10">
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label className="text-xs font-medium uppercase tracking-[0.12em] text-neutral-500 dark:text-slate-400">
                Memory Access
              </Label>
              <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                Grant catalog or graph-selected memories to this agent.
              </p>
            </div>
            <Badge variant="outline">{agentBackendLinks.length} linked</Badge>
          </div>

          {workflowMemoryLinksQuery.isLoading ? (
            <p className="text-sm text-neutral-500 dark:text-slate-400">
              Loading assigned memories...
            </p>
          ) : agentBackendLinks.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-slate-400">
              No memories are assigned to this agent yet.
            </p>
          ) : (
            <div className="space-y-2">
              {agentBackendLinks.map((link) => (
                <div
                  key={link.id}
                  className="flex items-start justify-between gap-3 rounded-md border border-teal-200/50 bg-white/90 px-3 py-2 dark:border-teal-300/14 dark:bg-slate-950/76"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="truncate text-sm font-medium text-neutral-900 dark:text-slate-100">
                      {link.label || link.refId}
                    </div>
                    <div className="flex flex-wrap gap-1 text-xs text-neutral-500 dark:text-slate-400">
                      <Badge variant="secondary">{readableMemoryValue(link.refType)}</Badge>
                      <Badge variant="outline">{readableMemoryValue(link.accessMode)}</Badge>
                      <span>{link.memoryIds.length} records</span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={memoryLinkActionPending}
                    onClick={() => deleteWorkflowMemoryLinkMutation.mutate(link.id)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Label className="text-xs font-medium uppercase tracking-[0.12em] text-neutral-500 dark:text-slate-400">
                Add From Catalog
              </Label>
              {agentMemoryCatalogQuery.isFetching ? (
                <span className="text-xs text-neutral-500 dark:text-slate-400">Refreshing...</span>
              ) : null}
            </div>
            {agentMemoryCatalogQuery.isLoading ? (
              <p className="text-sm text-neutral-500 dark:text-slate-400">
                Loading linkable memories...
              </p>
            ) : agentCatalogItems.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-slate-400">
                No linkable memories are available for this agent.
              </p>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                {agentCatalogItems.map(({ groupLabel, item }) => {
                  const catalogKey = memoryCatalogItemKey(item);
                  const alreadyLinked = agentBackendLinkKeys.has(catalogKey);
                  const blocked = !item.canLink || alreadyLinked;
                  const blockedReason = alreadyLinked
                    ? 'Already linked'
                    : item.blockedReason || item.exclusionReason;
                  return (
                    <div
                      key={catalogKey}
                      className="flex items-start justify-between gap-3 rounded-md border border-teal-200/50 bg-white/90 px-3 py-2 dark:border-teal-300/14 dark:bg-slate-950/76"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-neutral-900 dark:text-slate-100">
                            {item.label}
                          </span>
                          <Badge variant="secondary">{groupLabel}</Badge>
                          {item.sensitive ? <Badge variant="destructive">Sensitive</Badge> : null}
                        </div>
                        <p className="line-clamp-2 text-xs text-neutral-500 dark:text-slate-400">
                          {item.summary || item.preview}
                        </p>
                        <div className="flex flex-wrap gap-1 text-xs text-neutral-500 dark:text-slate-400">
                          <Badge variant="outline">{readableMemoryValue(item.scope)}</Badge>
                          <Badge variant="outline">{readableMemoryValue(item.memoryType)}</Badge>
                          {item.mode ? (
                            <Badge variant="outline">{readableMemoryValue(item.mode)}</Badge>
                          ) : null}
                          {blockedReason ? <span>{blockedReason}</span> : null}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={blocked || memoryLinkActionPending}
                        onClick={() =>
                          addWorkflowMemoryLinkMutation.mutate({
                            targetType: 'agent',
                            targetId: selectedGraphAgent.id,
                            refId: item.id,
                            refType: item.refType,
                          })
                        }
                      >
                        {alreadyLinked ? 'Linked' : 'Add'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {!isEditing ? (
        <p className="text-xs text-neutral-500 dark:text-slate-400">
          Switch to edit mode to modify this agent.
        </p>
      ) : null}
      {renderRuntimeEventPanel(selectedGraphAgentRuntimeEvent)}
    </div>
  );
}

export function PersonaQuickCreate({
  draft,
  preview,
  resources,
  agentCommands,
}: {
  draft: WorkflowDraftStateModel;
  preview: WorkflowPreviewModel;
  resources: WorkflowResourcesModel;
  agentCommands: AgentCommandsModel;
}) {
  const { isEditing } = draft;
  const { personaAgentDefinitions, personaVersionNoticeByAgentId } = preview;
  const { personaQuickCreateAgentId, setPersonaQuickCreateAgentId } = resources;
  const { createPersonaBackedGraphAgent } = agentCommands;

  if (!isEditing || personaAgentDefinitions.length === 0) {
    return null;
  }

  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-(--agency-shell-border) bg-(--agency-surface-raised) p-1.5 text-sm xl:w-[26rem]">
      <FormField
        label="Persona agent"
        htmlFor="workflow-persona-agent-create"
        className="min-w-0 flex-1 [&>div:first-child]:sr-only"
      >
        <NativeSelect
          id="workflow-persona-agent-create"
          value={personaQuickCreateAgentId}
          className="h-9 w-full min-w-0 text-sm"
          onChange={(event) => setPersonaQuickCreateAgentId(event.target.value)}
        >
          <option value="">Choose persona</option>
          {personaAgentDefinitions.map((personaAgent) => (
            <option key={personaAgent.id} value={personaAgent.id}>
              {graphAgentOptionLabel(
                personaAgent,
                personaVersionNoticeByAgentId.get(personaAgent.id)
              )}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!personaQuickCreateAgentId}
        onClick={createPersonaBackedGraphAgent}
      >
        Add Persona Agent
      </Button>
    </div>
  );
}
