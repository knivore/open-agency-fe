import { FormField, FormFieldGroup } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Input } from '@/components/library/shadcn/input';
import { Textarea } from '@/components/library/shadcn/textarea';
import { Button } from '@/components/library/shadcn/button';
import type { GuidedMemory } from './useGuidedMemory';
import { agentLabel } from '../memory/labels';
import { conversationLabel } from '../compact/CompactConversationForm';

export function CommitmentForm({ model }: { model: GuidedMemory }) {
  const {
    action,
    taskAgentId,
    setTaskAgentId,
    isPending,
    agents,
    taskWorkflowId,
    setTaskWorkflowId,
    workflows,
    taskDueDate,
    setTaskDueDate,
    taskImportance,
    setTaskImportance,
    taskConversationId,
    setTaskConversationId,
    conversations,
    taskSummary,
    setTaskSummary,
    taskContent,
    setTaskContent,
    handleSaveTaskCommitment,
  } = model;
  return (
    <>
      {' '}
      {action === 'task_commitment' ? (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Add task commitment</p>
            <p className="text-xs text-slate-600">
              Store a commitment or follow-up that agents can retrieve as durable memory.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <FormField label="Agent binding" htmlFor="task-agent">
              <NativeSelect
                id="task-agent"
                value={taskAgentId}
                onChange={(event) => setTaskAgentId(event.target.value)}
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
            <FormField label="Workflow binding" htmlFor="task-workflow">
              <NativeSelect
                id="task-workflow"
                value={taskWorkflowId}
                onChange={(event) => setTaskWorkflowId(event.target.value)}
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
            <FormField label="Due date" htmlFor="task-due-date">
              <Input
                id="task-due-date"
                type="date"
                value={taskDueDate}
                onChange={(event) => setTaskDueDate(event.target.value)}
                disabled={isPending}
              />
            </FormField>
            <FormField label="Importance" htmlFor="task-importance">
              <Input
                id="task-importance"
                type="number"
                min={0}
                max={100}
                value={taskImportance}
                onChange={(event) => setTaskImportance(event.target.value)}
                disabled={isPending}
              />
            </FormField>
          </div>
          <FormField label="Conversation binding" htmlFor="task-conversation">
            <NativeSelect
              id="task-conversation"
              value={taskConversationId}
              onChange={(event) => setTaskConversationId(event.target.value)}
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
          <FormField label="Commitment summary" htmlFor="task-summary">
            <Input
              id="task-summary"
              value={taskSummary}
              onChange={(event) => setTaskSummary(event.target.value)}
              disabled={isPending}
              placeholder="Follow up on memory ops browser test gaps"
            />
          </FormField>
          <FormField label="Commitment details" htmlFor="task-content">
            <Textarea
              id="task-content"
              value={taskContent}
              onChange={(event) => setTaskContent(event.target.value)}
              disabled={isPending}
            />
          </FormField>
          <Button
            type="button"
            className="agency-gradient text-white hover:brightness-105"
            disabled={isPending || !taskSummary.trim() || !taskContent.trim()}
            onClick={handleSaveTaskCommitment}
          >
            {isPending ? 'Saving...' : 'Save task commitment'}
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function DecisionForm({ model }: { model: GuidedMemory }) {
  const {
    action,
    decisionWorkflowId,
    setDecisionWorkflowId,
    isPending,
    workflows,
    decisionConversationId,
    setDecisionConversationId,
    conversations,
    decisionImportance,
    setDecisionImportance,
    decisionSummary,
    setDecisionSummary,
    decisionContent,
    setDecisionContent,
    handleSaveDecision,
  } = model;
  return (
    <>
      {' '}
      {action === 'decision' ? (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Add decision</p>
            <p className="text-xs text-slate-600">
              Capture a durable decision with optional workflow or conversation binding.
            </p>
          </div>
          <FormFieldGroup columns={3} className="grid gap-3 md:grid-cols-3">
            <FormField label="Workflow binding" htmlFor="decision-workflow">
              <NativeSelect
                id="decision-workflow"
                value={decisionWorkflowId}
                onChange={(event) => setDecisionWorkflowId(event.target.value)}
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
            <FormField label="Conversation binding" htmlFor="decision-conversation">
              <NativeSelect
                id="decision-conversation"
                value={decisionConversationId}
                onChange={(event) => setDecisionConversationId(event.target.value)}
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
            <FormField label="Importance" htmlFor="decision-importance">
              <Input
                id="decision-importance"
                type="number"
                min={0}
                max={100}
                value={decisionImportance}
                onChange={(event) => setDecisionImportance(event.target.value)}
                disabled={isPending}
              />
            </FormField>
          </FormFieldGroup>
          <FormField label="Decision summary" htmlFor="decision-summary">
            <Input
              id="decision-summary"
              value={decisionSummary}
              onChange={(event) => setDecisionSummary(event.target.value)}
              disabled={isPending}
              placeholder="Use compact context packs as workflow memory inputs"
            />
          </FormField>
          <FormField label="Decision details" htmlFor="decision-content">
            <Textarea
              id="decision-content"
              value={decisionContent}
              onChange={(event) => setDecisionContent(event.target.value)}
              disabled={isPending}
              placeholder="Record the decision, rationale, and when an agent should reuse it."
            />
          </FormField>
          <Button
            type="button"
            className="agency-gradient text-white hover:brightness-105"
            disabled={isPending || !decisionSummary.trim() || !decisionContent.trim()}
            onClick={handleSaveDecision}
          >
            {isPending ? 'Saving...' : 'Save decision'}
          </Button>
        </div>
      ) : null}
    </>
  );
}
