import { FormField, FormFieldGroup } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Input } from '@/components/library/shadcn/input';
import {
  memoryTypeLabel,
  type MemoryScope,
  type MemoryType,
  MEMORY_TYPES,
  memoryTypeDescription,
} from '@/types/memory';
import { Textarea } from '@/components/library/shadcn/textarea';
import { Button } from '@/components/library/shadcn/button';
import { Label } from '@/components/library/shadcn/label';
import type { GuidedMemory } from './useGuidedMemory';
import { scopes, scopeLabel, agentLabel } from '../memory/labels';
import { conversationLabel } from '../compact/CompactConversationForm';

export function CorrectionForm({ model }: { model: GuidedMemory }) {
  const {
    action,
    selectedMemoryId,
    handleCorrectionTargetChange,
    isPending,
    editableMemories,
    correctedSummary,
    setCorrectedSummary,
    selectedMemory,
    correctedContent,
    setCorrectedContent,
    handleCorrectMemory,
  } = model;
  return (
    <>
      {' '}
      {action === 'correct_memory' ? (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Correct a memory</p>
            <p className="text-xs text-slate-600">
              Pick an existing memory first, then correct the summary or full details.
            </p>
          </div>
          <FormField label="Memory to correct" htmlFor="memory-correction-target">
            <NativeSelect
              id="memory-correction-target"
              value={selectedMemoryId}
              onChange={(event) => handleCorrectionTargetChange(event.target.value)}
              disabled={isPending}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">Select a memory</option>
              {editableMemories.map((memory) => (
                <option key={memory.id} value={memory.id}>
                  {memory.summary || memory.content.slice(0, 80)} ({memory.id})
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2">
            <FormField label="Corrected summary" htmlFor="memory-correction-summary">
              <Input
                id="memory-correction-summary"
                value={correctedSummary}
                onChange={(event) => setCorrectedSummary(event.target.value)}
                disabled={isPending || !selectedMemory}
              />
            </FormField>
            <FormField label="Current type" htmlFor="memory-correction-type">
              <Input
                id="memory-correction-type"
                value={memoryTypeLabel(selectedMemory?.memory_type)}
                disabled
              />
            </FormField>
          </FormFieldGroup>
          <FormField label="Corrected details" htmlFor="memory-correction-content">
            <Textarea
              id="memory-correction-content"
              value={correctedContent}
              onChange={(event) => setCorrectedContent(event.target.value)}
              disabled={isPending || !selectedMemory}
            />
          </FormField>
          <Button
            type="button"
            className="agency-gradient text-white hover:brightness-105"
            disabled={isPending || !selectedMemory || !correctedContent.trim()}
            onClick={handleCorrectMemory}
          >
            {isPending ? 'Saving...' : 'Apply correction'}
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function CustomMemoryForm({ model }: { model: GuidedMemory }) {
  const {
    action,
    customWorkspaceId,
    setCustomWorkspaceId,
    customScope,
    setCustomScope,
    isPending,
    customType,
    setCustomType,
    customImportance,
    setCustomImportance,
    customSensitive,
    setCustomSensitive,
    customAgentId,
    setCustomAgentId,
    agents,
    customWorkflowId,
    setCustomWorkflowId,
    workflows,
    customConversationId,
    setCustomConversationId,
    conversations,
    customSummary,
    setCustomSummary,
    customContent,
    setCustomContent,
    customTags,
    setCustomTags,
    handleSaveCustomMemory,
  } = model;
  return (
    <>
      {' '}
      {action === 'custom_memory' ? (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Advanced custom memory</p>
            <p className="text-xs text-slate-600">
              Use the raw memory fields when a focused form does not fit the record.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <FormField label="Scope" htmlFor="custom-scope">
              <NativeSelect
                id="custom-scope"
                value={customScope}
                onChange={(event) => setCustomScope(event.target.value as MemoryScope)}
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {scopes.map((item) => (
                  <option key={item} value={item}>
                    {scopeLabel(item)}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            {customScope === 'workspace' && (
              <FormField label="Workspace ID" htmlFor="custom-workspace-id">
                <Input
                  id="custom-workspace-id"
                  value={customWorkspaceId}
                  onChange={(event) => setCustomWorkspaceId(event.target.value)}
                  disabled={isPending}
                  required
                />
              </FormField>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="custom-type">Memory Type</Label>
              <NativeSelect
                id="custom-type"
                value={customType}
                onChange={(event) => setCustomType(event.target.value as MemoryType)}
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {MEMORY_TYPES.map((memoryType) => (
                  <option
                    key={memoryType}
                    value={memoryType}
                    title={memoryTypeDescription(memoryType)}
                  >
                    {memoryTypeLabel(memoryType)}
                  </option>
                ))}
              </NativeSelect>
              <p className="text-xs text-neutral-500">{memoryTypeDescription(customType)}</p>
            </div>
            <FormField label="Importance" htmlFor="custom-importance">
              <Input
                id="custom-importance"
                type="number"
                min={0}
                max={100}
                value={customImportance}
                onChange={(event) => setCustomImportance(event.target.value)}
                disabled={isPending}
              />
            </FormField>
            <label className="flex items-center gap-2 pt-7 text-sm text-neutral-700">
              <Input
                type="checkbox"
                checked={customSensitive}
                onChange={(event) => setCustomSensitive(event.target.checked)}
                disabled={isPending}
              />
              Sensitive
            </label>
          </div>
          <FormFieldGroup columns={3} className="grid gap-3 md:grid-cols-3">
            <FormField label="Agent binding" htmlFor="custom-agent">
              <NativeSelect
                id="custom-agent"
                value={customAgentId}
                onChange={(event) => setCustomAgentId(event.target.value)}
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">No agent</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agentLabel(agent)}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Workflow binding" htmlFor="custom-workflow">
              <NativeSelect
                id="custom-workflow"
                value={customWorkflowId}
                onChange={(event) => setCustomWorkflowId(event.target.value)}
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">No workflow</option>
                {workflows.map((workflow) => (
                  <option key={workflow.id} value={workflow.id}>
                    {workflow.name ? `${workflow.name} (${workflow.id})` : workflow.id}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Conversation binding" htmlFor="custom-conversation">
              <NativeSelect
                id="custom-conversation"
                value={customConversationId}
                onChange={(event) => setCustomConversationId(event.target.value)}
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">No conversation</option>
                {conversations.map((conversation) => (
                  <option key={conversation.id} value={conversation.id}>
                    {conversationLabel(conversation)}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          </FormFieldGroup>
          <FormField label="Summary" htmlFor="custom-summary">
            <Input
              id="custom-summary"
              value={customSummary}
              onChange={(event) => setCustomSummary(event.target.value)}
              disabled={isPending}
            />
          </FormField>
          <FormField label="Content" htmlFor="custom-content">
            <Textarea
              id="custom-content"
              value={customContent}
              onChange={(event) => setCustomContent(event.target.value)}
              disabled={isPending}
              className="min-h-32"
            />
          </FormField>
          <FormField label="Tags" htmlFor="custom-tags">
            <Input
              id="custom-tags"
              value={customTags}
              onChange={(event) => setCustomTags(event.target.value)}
              disabled={isPending}
              placeholder="comma, separated, tags"
            />
          </FormField>
          <Button
            type="button"
            className="agency-gradient text-white hover:brightness-105"
            disabled={
              isPending ||
              !customContent.trim() ||
              (customScope === 'workspace' && !customWorkspaceId.trim()) ||
              (customScope === 'workflow' && !customWorkflowId) ||
              (customScope === 'conversation' && !customConversationId)
            }
            onClick={handleSaveCustomMemory}
          >
            {isPending ? 'Saving...' : 'Save custom memory'}
          </Button>
        </div>
      ) : null}
    </>
  );
}
