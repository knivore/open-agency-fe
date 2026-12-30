import { FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { Input } from '@/components/library/shadcn/input';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Textarea } from '@/components/library/shadcn/textarea';
import { Button } from '@/components/library/shadcn/button';
import { type GuidedMemory, workspaceNoteCategories, preferenceTemplates } from './useGuidedMemory';
import { agentLabel } from '../memory/labels';

export function WorkspaceNoteForm({ model }: { model: GuidedMemory }) {
  const {
    action,
    workspaceId,
    setWorkspaceId,
    isPending,
    workspaceCategoryKey,
    setWorkspaceCategoryKey,
    workspaceImportance,
    setWorkspaceImportance,
    workspaceTitle,
    setWorkspaceTitle,
    workspaceNote,
    setWorkspaceNote,
    handleSaveWorkspaceNote,
  } = model;
  return (
    <>
      {' '}
      {action === 'workspace_note' ? (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Add workspace note</p>
            <p className="text-xs text-slate-600">
              Capture stable workspace context with structured category and title fields.
            </p>
          </div>
          <FormFieldGroup columns={3} className="grid gap-3 md:grid-cols-3">
            <FormField label="Workspace ID" htmlFor="workspace-note-id">
              <Input
                id="workspace-note-id"
                value={workspaceId}
                onChange={(event) => setWorkspaceId(event.target.value)}
                disabled={isPending}
                placeholder="workspace-123"
              />
            </FormField>
            <FormField label="Category" htmlFor="workspace-note-category">
              <NativeSelect
                id="workspace-note-category"
                value={workspaceCategoryKey}
                onChange={(event) =>
                  setWorkspaceCategoryKey(
                    event.target.value as (typeof workspaceNoteCategories)[number]['key']
                  )
                }
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {workspaceNoteCategories.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Importance" htmlFor="workspace-note-importance">
              <Input
                id="workspace-note-importance"
                type="number"
                min={0}
                max={100}
                value={workspaceImportance}
                onChange={(event) => setWorkspaceImportance(event.target.value)}
                disabled={isPending}
              />
            </FormField>
          </FormFieldGroup>
          <FormField label="Short title" htmlFor="workspace-note-title">
            <Input
              id="workspace-note-title"
              value={workspaceTitle}
              onChange={(event) => setWorkspaceTitle(event.target.value)}
              disabled={isPending}
              placeholder="Use DB-backed memory for rollout continuity"
            />
          </FormField>
          <FormField label="Workspace note" htmlFor="workspace-note-content">
            <Textarea
              id="workspace-note-content"
              value={workspaceNote}
              onChange={(event) => setWorkspaceNote(event.target.value)}
              disabled={isPending}
              placeholder="Describe the durable note the agent should reuse later."
            />
          </FormField>
          <Button
            type="button"
            className="agency-gradient text-white hover:brightness-105"
            disabled={
              isPending || !workspaceId.trim() || !workspaceTitle.trim() || !workspaceNote.trim()
            }
            onClick={handleSaveWorkspaceNote}
          >
            {isPending ? 'Saving...' : 'Save workspace note'}
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function PreferenceForm({ model }: { model: GuidedMemory }) {
  const {
    action,
    preferenceTemplateKey,
    setPreferenceTemplateKey,
    isPending,
    preferenceValue,
    setPreferenceValue,
    selectedPreferenceTemplate,
    preferenceAgentId,
    setPreferenceAgentId,
    agents,
    preferenceImportance,
    setPreferenceImportance,
    handleSavePreference,
  } = model;
  return (
    <>
      {' '}
      {action === 'preference' ? (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Add preference</p>
            <p className="text-xs text-slate-600">
              Store a reusable user preference without writing raw memory fields manually.
            </p>
          </div>
          <FormFieldGroup columns={3} className="grid gap-3 md:grid-cols-3">
            <FormField label="Preference type" htmlFor="preference-template">
              <NativeSelect
                id="preference-template"
                value={preferenceTemplateKey}
                onChange={(event) =>
                  setPreferenceTemplateKey(
                    event.target.value as (typeof preferenceTemplates)[number]['key']
                  )
                }
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {preferenceTemplates.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Value" htmlFor="preference-value" className="md:col-span-2">
              <Input
                id="preference-value"
                value={preferenceValue}
                onChange={(event) => setPreferenceValue(event.target.value)}
                disabled={isPending}
                placeholder={selectedPreferenceTemplate.placeholder}
              />
            </FormField>
          </FormFieldGroup>
          <FormFieldGroup columns={3} className="grid gap-3 md:grid-cols-3">
            <FormField
              label="Agent binding"
              htmlFor="preference-agent-id"
              className="md:col-span-2"
            >
              <NativeSelect
                id="preference-agent-id"
                value={preferenceAgentId}
                onChange={(event) => setPreferenceAgentId(event.target.value)}
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">Any agent</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agentLabel(agent)}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Importance" htmlFor="preference-importance">
              <Input
                id="preference-importance"
                type="number"
                min={0}
                max={100}
                value={preferenceImportance}
                onChange={(event) => setPreferenceImportance(event.target.value)}
                disabled={isPending}
              />
            </FormField>
          </FormFieldGroup>
          <Button
            type="button"
            className="agency-gradient text-white hover:brightness-105"
            disabled={isPending || !preferenceValue.trim()}
            onClick={handleSavePreference}
          >
            {isPending ? 'Saving...' : 'Save preference'}
          </Button>
        </div>
      ) : null}
    </>
  );
}
