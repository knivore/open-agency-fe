import { Save, Copy } from 'lucide-react';
import type {
  CompactBackfillMode,
  CompactBackfillStrategy,
  CompactBackfillSourceRange,
} from '@/types/memory';
import type { Conversation } from '@/types/conversations';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Input } from '@/components/library/shadcn/input';
import { Textarea } from '@/components/library/shadcn/textarea';
import { Button } from '@/components/library/shadcn/button';
import { Badge } from '@/components/library/shadcn/badge';
import type { CompactConversations } from './useCompactConversations';
import { titleCase } from '../memory/labels';

const compactModes: CompactBackfillMode[] = [
  'brief',
  'handoff',
  'memory',
  'workflow',
  'technical',
  'archive',
  'custom',
];

const compactStrategies: CompactBackfillStrategy[] = ['auto', 'deterministic', 'llm'];

const compactSourceRanges: CompactBackfillSourceRange[] = [
  'full',
  'since_last_compact',
  'selected',
  'older_than_recent',
];

export function conversationLabel(conversation: Conversation) {
  return `${conversation.title?.trim() || conversation.channel_display_name?.trim() || 'Untitled'} (${conversation.id})`;
}

export function CompactConversationForm({ model }: { model: CompactConversations }) {
  const { conversationId, mode, sourceRange, compactMutation, compactError, compactResult } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Compact a conversation</CardTitle>
        <CardDescription>
          Preview or persist a context pack for one conversation, with the same compact modes used
          by the conversation workspace.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <FormField label="Conversation" htmlFor="compact-conversation" className="lg:col-span-2">
            <NativeSelect
              id="compact-conversation"
              value={conversationId}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              onChange={(event) => {
                model.setConversationId(event.target.value);
                model.setCompactResult(null);
              }}
            >
              <option value="">Select conversation</option>
              {model.conversations.map((conversation) => (
                <option key={conversation.id} value={conversation.id}>
                  {conversationLabel(conversation)}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Mode" htmlFor="compact-mode">
            <NativeSelect
              id="compact-mode"
              value={mode}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              onChange={(event) => model.setMode(event.target.value as CompactBackfillMode)}
            >
              {compactModes.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Token budget" htmlFor="compact-token-budget">
            <Input
              id="compact-token-budget"
              type="number"
              min={200}
              value={model.tokenBudget}
              onChange={(event) => model.setTokenBudget(event.target.value)}
            />
          </FormField>
        </FormFieldGroup>

        <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <FormField label="Source range" htmlFor="compact-source-range">
            <NativeSelect
              id="compact-source-range"
              value={sourceRange}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              onChange={(event) =>
                model.setSourceRange(event.target.value as CompactBackfillSourceRange)
              }
            >
              {compactSourceRanges.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Strategy" htmlFor="compact-strategy">
            <NativeSelect
              id="compact-strategy"
              value={model.strategy}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              onChange={(event) => model.setStrategy(event.target.value as CompactBackfillStrategy)}
            >
              {compactStrategies.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Workflow binding" htmlFor="compact-workflow-id">
            <NativeSelect
              id="compact-workflow-id"
              value={model.workflowId}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              onChange={(event) => model.setWorkflowId(event.target.value)}
            >
              <option value="">No workflow binding</option>
              {model.workflows.map((workflow) => (
                <option key={workflow.id} value={workflow.id}>
                  {workflow.name ? `${workflow.name} (${workflow.id})` : workflow.id}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Recent messages kept" htmlFor="compact-recent-limit">
            <Input
              id="compact-recent-limit"
              type="number"
              min={1}
              value={model.recentMessageLimit}
              disabled={sourceRange !== 'older_than_recent'}
              onChange={(event) => model.setRecentMessageLimit(event.target.value)}
            />
          </FormField>
        </FormFieldGroup>

        {sourceRange === 'selected' ? (
          <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2">
            <FormField label="Start message id" htmlFor="compact-start-message">
              <Input
                id="compact-start-message"
                value={model.sourceMessageStartId}
                onChange={(event) => model.setSourceMessageStartId(event.target.value)}
              />
            </FormField>
            <FormField label="End message id" htmlFor="compact-end-message">
              <Input
                id="compact-end-message"
                value={model.sourceMessageEndId}
                onChange={(event) => model.setSourceMessageEndId(event.target.value)}
              />
            </FormField>
          </FormFieldGroup>
        ) : null}

        {mode === 'custom' ? (
          <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2">
            <FormField label="Custom keep, one per line" htmlFor="compact-custom-keep">
              <Textarea
                id="compact-custom-keep"
                value={model.customKeep}
                onChange={(event) => model.setCustomKeep(event.target.value)}
              />
            </FormField>
            <FormField label="Custom drop, one per line" htmlFor="compact-custom-drop">
              <Textarea
                id="compact-custom-drop"
                value={model.customDrop}
                onChange={(event) => model.setCustomDrop(event.target.value)}
              />
            </FormField>
          </FormFieldGroup>
        ) : null}

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <Input
              type="checkbox"
              checked={model.confirmed}
              onChange={(event) => model.setConfirmed(event.target.checked)}
            />
            Confirm memory write
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <Input
              type="checkbox"
              checked={model.supersedePrevious}
              onChange={(event) => model.setSupersedePrevious(event.target.checked)}
            />
            Supersede previous active pack
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={!conversationId || compactMutation.isPending}
            onClick={() => compactMutation.mutate({ persist: false })}
          >
            {compactMutation.isPending ? 'Working...' : 'Preview'}
          </Button>
          <Button
            type="button"
            className="agency-gradient text-white hover:brightness-105"
            disabled={!conversationId || compactMutation.isPending}
            onClick={() => compactMutation.mutate({ persist: true })}
          >
            <Save className="mr-2 h-4 w-4" />
            Save pack
          </Button>
        </div>

        {compactError ? <p className="text-sm text-red-600">{compactError}</p> : null}

        {compactResult ? (
          <div className="space-y-3 rounded-md border border-neutral-200 bg-neutral-50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{compactResult.status}</Badge>
              <Badge variant="secondary">{titleCase(compactResult.mode)}</Badge>
              {compactResult.sensitive ? <Badge variant="destructive">Sensitive</Badge> : null}
              <Badge variant="outline">{compactResult.estimated_source_tokens} source tokens</Badge>
              <Badge variant="outline">
                {compactResult.estimated_compact_tokens} compact tokens
              </Badge>
            </div>
            {compactResult.summary ? (
              <p className="text-sm font-medium text-neutral-900">{compactResult.summary}</p>
            ) : null}
            {compactResult.warnings.length > 0 ? (
              <div className="space-y-1">
                {compactResult.warnings.map((warning) => (
                  <p key={warning} className="text-sm text-amber-700">
                    {warning}
                  </p>
                ))}
              </div>
            ) : null}
            <pre className="max-h-96 overflow-auto rounded-md border border-neutral-200 bg-white p-3 whitespace-pre-wrap text-sm text-neutral-800">
              {compactResult.content}
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => model.copyText(compactResult.content)}
              >
                <Copy className="mr-2 h-4 w-4" />
                Copy
              </Button>
              {compactResult.progress ? (
                <span className="text-xs text-neutral-500">
                  {compactResult.progress.completed_steps} steps completed,{' '}
                  {compactResult.progress.failed_steps} failed
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
