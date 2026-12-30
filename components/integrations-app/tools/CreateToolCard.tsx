import { useState } from 'react';
import { toast } from 'sonner';
import { Plus, Wrench, Info } from 'lucide-react';
import type { IntegrationProvider } from '@/types/integrations';
import type { ToolDefinition } from '@/types/tools';
import { cn } from '@/lib/utils';
import { toolsApi } from '@/lib/api/backend/tools';
import { AppDialog } from '@/components/app-shell/AppOverlay';
import {
  FormSection,
  FormFieldGroup,
  FormField,
  FieldFeedback,
} from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import { supportedCategoryTheme } from '../categories/categoryTheme';
import { formatDisplayLabel, parseJsonObject, csvToList } from '../connectors/format';
import { Badge } from '../../library/shadcn/badge';
import { Button } from '../../library/shadcn/button';
import { DialogClose } from '../../library/shadcn/dialog';
import { Input } from '../../library/shadcn/input';
import { Textarea } from '../../library/shadcn/textarea';

const TOOL_TYPES = [
  'python_function',
  'http_request',
  'sql_query',
  'shell_command',
  'mcp_tool',
  'a2a_remote_agent',
  'workflow_tool',
  'human_approval',
] as const;

const IMPLEMENTATION_TYPES = ['python', 'http', 'mcp', 'a2a', 'shell', 'other'] as const;

function schemaPropertyNames(schema: unknown): string[] {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return [];
  }
  const properties = (schema as { properties?: unknown }).properties;
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) {
    return [];
  }
  return Object.keys(properties);
}

export function ToolIntegrationSummary({
  provider,
  tool,
}: {
  provider: IntegrationProvider;
  tool?: ToolDefinition;
}) {
  const inputFields = schemaPropertyNames(tool?.input_schema);
  const outputFields = schemaPropertyNames(tool?.output_schema);
  const tags = tool?.tags ?? provider.capabilities ?? [];
  const theme = supportedCategoryTheme('custom');

  return (
    <div
      className={cn(
        'space-y-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4',
        theme.panelMuted
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
            Tool capability
          </p>
          <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
            Read-only summary for workflow assignment. Open Agency keeps schema and implementation
            details behind the workflow and backend boundaries.
          </p>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className={cn('rounded-lg border border-neutral-200 bg-white px-3 py-2', theme.panel)}>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
            Tool ID
          </p>
          <p className="mt-1 wrap-break-word text-sm text-neutral-900 dark:text-slate-100">
            {provider.id}
          </p>
        </div>
        <div className={cn('rounded-lg border border-neutral-200 bg-white px-3 py-2', theme.panel)}>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
            Type
          </p>
          <p className="mt-1 text-sm text-neutral-900 dark:text-slate-100">
            {formatDisplayLabel(tool?.tool_type) || 'Unknown'}
          </p>
        </div>
        <div className={cn('rounded-lg border border-neutral-200 bg-white px-3 py-2', theme.panel)}>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
            Inputs
          </p>
          <p className="mt-1 text-sm text-neutral-900 dark:text-slate-100">
            {inputFields.length > 0
              ? `${inputFields.length} field${inputFields.length === 1 ? '' : 's'}`
              : 'No declared fields'}
          </p>
          {inputFields.length > 0 ? (
            <p className="mt-1 line-clamp-2 text-xs text-neutral-500 dark:text-slate-400">
              {inputFields.join(', ')}
            </p>
          ) : null}
        </div>
        <div className={cn('rounded-lg border border-neutral-200 bg-white px-3 py-2', theme.panel)}>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
            Outputs
          </p>
          <p className="mt-1 text-sm text-neutral-900 dark:text-slate-100">
            {outputFields.length > 0
              ? `${outputFields.length} field${outputFields.length === 1 ? '' : 's'}`
              : 'Contract-defined result'}
          </p>
          {outputFields.length > 0 ? (
            <p className="mt-1 line-clamp-2 text-xs text-neutral-500 dark:text-slate-400">
              {outputFields.join(', ')}
            </p>
          ) : null}
        </div>
      </div>
      {tags.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <Badge key={tag} variant="outline">
              {formatDisplayLabel(tag)}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function toolPayloadFromForm(form: {
  name: string;
  description: string;
  toolType: string;
  implementationType: string;
  target: string;
  entrypoint: string;
  inputSchema: string;
  outputSchema: string;
  tags: string;
}) {
  return {
    name: form.name.trim(),
    description: form.description.trim(),
    tool_type: form.toolType,
    input_schema: parseJsonObject(form.inputSchema, 'Input schema'),
    output_schema: parseJsonObject(form.outputSchema, 'Output schema'),
    implementation: {
      implementation_type: form.implementationType,
      target: form.target.trim(),
      entrypoint: form.entrypoint.trim() || null,
    },
    tags: csvToList(form.tags),
  };
}

export function CreateToolCard({ onCreated }: { onCreated: () => Promise<void> }) {
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    toolType: 'python_function',
    implementationType: 'python',
    target: '',
    entrypoint: '',
    inputSchema: '{\n  "type": "object",\n  "properties": {}\n}',
    outputSchema: '{}',
    tags: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [touched, setTouched] = useState<Set<'name' | 'description' | 'target'>>(new Set());
  const formIsDirty =
    form.name !== '' ||
    form.description !== '' ||
    form.toolType !== 'python_function' ||
    form.implementationType !== 'python' ||
    form.target !== '' ||
    form.entrypoint !== '' ||
    form.inputSchema !== '{\n  "type": "object",\n  "properties": {}\n}' ||
    form.outputSchema !== '{}' ||
    form.tags !== '';

  const reset = () => {
    setForm({
      name: '',
      description: '',
      toolType: 'python_function',
      implementationType: 'python',
      target: '',
      entrypoint: '',
      inputSchema: '{\n  "type": "object",\n  "properties": {}\n}',
      outputSchema: '{}',
      tags: '',
    });
    setError(null);
    setTouched(new Set());
  };

  const markTouched = (field: 'name' | 'description' | 'target') =>
    setTouched((current) => new Set(current).add(field));
  const nameError = touched.has('name') && !form.name.trim() ? 'Enter a tool name.' : null;
  const descriptionError =
    touched.has('description') && !form.description.trim() ? 'Describe what this tool does.' : null;
  const targetError =
    touched.has('target') && !form.target.trim()
      ? 'Enter the implementation target this tool should call.'
      : null;

  const handleCreate = async () => {
    setError(null);
    setIsPending(true);
    try {
      await toolsApi.createTool(toolPayloadFromForm(form));
      await onCreated();
      toast.success('Tool created.', { position: 'top-right' });
      reset();
      setIsOpen(false);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Failed to create tool.');
    } finally {
      setIsPending(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setIsOpen(true)}>
        <Plus className="mr-2 h-4 w-4" />
        New tool
      </Button>
      <AppDialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open && !isPending) {
            reset();
          }
        }}
        dirty={formIsDirty}
        busy={isPending}
        onDiscard={reset}
        size="lg"
        icon={<Wrench className="size-4" aria-hidden="true" />}
        title="New tool"
        description="Create a canonical backend tool definition that agents and workflows can bind to."
        bodyClassName="flex flex-col gap-3"
        footer={
          <>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              variant="brand"
              disabled={
                isPending || !form.name.trim() || !form.description.trim() || !form.target.trim()
              }
              onClick={handleCreate}
            >
              {isPending ? 'Creating...' : 'Create tool'}
            </Button>
          </>
        }
      >
        <FormSection
          title="Tool identity"
          description="Start with a recognizable name and a plain-language description."
          icon={<Info className="size-4" aria-hidden="true" />}
          contentClassName="flex flex-col gap-4"
        >
          <FormFieldGroup columns={2}>
            <FormField label="Name" htmlFor="new-tool-name" error={nameError} required>
              <Input
                id="new-tool-name"
                required
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                onBlur={() => markTouched('name')}
                aria-invalid={Boolean(nameError)}
                aria-describedby="new-tool-name-feedback"
                disabled={isPending}
              />
            </FormField>
            <FormField label="Tool type" htmlFor="new-tool-type" required>
              <NativeSelect
                id="new-tool-type"
                value={form.toolType}
                onChange={(event) =>
                  setForm((current) => ({ ...current, toolType: event.target.value }))
                }
                disabled={isPending}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              >
                {TOOL_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField
              label="Description"
              htmlFor="new-tool-description"
              error={descriptionError}
              required
              className="md:col-span-2"
            >
              <Textarea
                id="new-tool-description"
                required
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({ ...current, description: event.target.value }))
                }
                onBlur={() => markTouched('description')}
                aria-invalid={Boolean(descriptionError)}
                aria-describedby="new-tool-description-feedback"
                disabled={isPending}
              />
            </FormField>
          </FormFieldGroup>
        </FormSection>

        <FormSection
          title="Implementation"
          description="Tell Open Agency where the tool runs and which entrypoint it should call."
          icon={<Wrench className="size-4" aria-hidden="true" />}
        >
          <FormFieldGroup columns={3}>
            <FormField label="Implementation type" htmlFor="new-tool-implementation" required>
              <NativeSelect
                id="new-tool-implementation"
                value={form.implementationType}
                onChange={(event) =>
                  setForm((current) => ({ ...current, implementationType: event.target.value }))
                }
                disabled={isPending}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              >
                {IMPLEMENTATION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Target" htmlFor="new-tool-target" error={targetError} required>
              <Input
                id="new-tool-target"
                required
                value={form.target}
                onChange={(event) =>
                  setForm((current) => ({ ...current, target: event.target.value }))
                }
                onBlur={() => markTouched('target')}
                aria-invalid={Boolean(targetError)}
                aria-describedby="new-tool-target-feedback"
                disabled={isPending}
              />
            </FormField>
            <FormField
              label="Entrypoint"
              htmlFor="new-tool-entrypoint"
              description="Optional for implementations that use the target directly."
              optional
            >
              <Input
                id="new-tool-entrypoint"
                value={form.entrypoint}
                onChange={(event) =>
                  setForm((current) => ({ ...current, entrypoint: event.target.value }))
                }
                aria-describedby="new-tool-entrypoint-feedback"
                disabled={isPending}
              />
            </FormField>
          </FormFieldGroup>
        </FormSection>

        <FormSection
          title="Schemas and discovery"
          description="Define structured inputs, outputs, and search tags only when the defaults are not enough."
          advanced
          advancedLabel="Show schemas"
          contentClassName="flex flex-col gap-4"
        >
          <FormFieldGroup columns={2}>
            <FormField label="Input schema" htmlFor="new-tool-input-schema">
              <Textarea
                id="new-tool-input-schema"
                className="min-h-35 font-mono text-xs"
                value={form.inputSchema}
                onChange={(event) =>
                  setForm((current) => ({ ...current, inputSchema: event.target.value }))
                }
                disabled={isPending}
              />
            </FormField>
            <FormField label="Output schema" htmlFor="new-tool-output-schema">
              <Textarea
                id="new-tool-output-schema"
                className="min-h-35 font-mono text-xs"
                value={form.outputSchema}
                onChange={(event) =>
                  setForm((current) => ({ ...current, outputSchema: event.target.value }))
                }
                disabled={isPending}
              />
            </FormField>
          </FormFieldGroup>
          <FormField
            label="Tags"
            htmlFor="new-tool-tags"
            description="Comma-separated terms that help agents discover this tool."
            optional
          >
            <Input
              id="new-tool-tags"
              value={form.tags}
              onChange={(event) => setForm((current) => ({ ...current, tags: event.target.value }))}
              disabled={isPending}
              placeholder="search, internal"
              aria-describedby="new-tool-tags-feedback"
            />
          </FormField>
        </FormSection>
        <FieldFeedback error={error} />
      </AppDialog>
    </>
  );
}
