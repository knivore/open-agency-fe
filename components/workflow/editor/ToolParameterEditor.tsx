import { useMemo, useState } from 'react';
import type { ToolDefinition } from '@/types/tools';
import type { AgentDefinition } from '@/types/agents';
import type { JsonValue } from '@/types/api';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  type ToolParameterField,
  toolParameterFields,
  toolParameterFieldsForEditing,
  runtimeParametersForTool,
  formatToolParameterDraftValue,
  parseToolParameterDraftValue,
} from './toolParameters';
import { Textarea } from '../../library/shadcn/textarea';
import { Input } from '../../library/shadcn/input';
import { Button } from '../../library/shadcn/button';

function ToolParameterRuntimeHints({
  fields,
  description,
}: {
  fields: ToolParameterField[];
  description: string;
}) {
  if (fields.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2 rounded-md border border-dashed border-neutral-200 bg-neutral-50/80 p-3">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-neutral-500">
          Filled by agent at runtime
        </p>
        <p className="mt-1 text-xs text-neutral-500">{description}</p>
      </div>
      <div className="space-y-2">
        {fields.map((field) => (
          <div key={field.name} className="rounded-md border border-neutral-200 bg-white px-3 py-2">
            <p className="text-sm font-medium text-neutral-900">
              {field.name}
              {field.required ? ' *' : ''}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              {field.description || 'This value is supplied by the agent when the tool runs.'}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ToolParameterEditor({
  tool,
  agent,
  isEditing,
  onSave,
  onClear,
  mode = 'default',
}: {
  tool: ToolDefinition;
  agent: AgentDefinition;
  isEditing: boolean;
  onSave: (parameters: Record<string, JsonValue>) => void;
  onClear: () => void;
  mode?: 'default' | 'runtime-only';
}) {
  const fields = useMemo(() => toolParameterFields(tool), [tool]);
  const { editableFields, runtimeFields } = useMemo(
    () => toolParameterFieldsForEditing(fields, mode),
    [fields, mode]
  );
  const [draftValues, setDraftValues] = useState<Record<string, string>>(() => {
    const currentParameters = runtimeParametersForTool(agent, tool.id);
    return editableFields.reduce<Record<string, string>>((draft, field) => {
      draft[field.name] = formatToolParameterDraftValue(currentParameters[field.name], field);
      return draft;
    }, {});
  });
  const [validationError, setValidationError] = useState<string | null>(null);

  if (editableFields.length === 0 && runtimeFields.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-neutral-200 bg-white p-3 text-xs text-neutral-500">
        This tool does not expose configurable input parameters.
      </div>
    );
  }

  if (editableFields.length === 0) {
    return (
      <ToolParameterRuntimeHints
        fields={runtimeFields}
        description="These values are expected from the agent when the tool executes."
      />
    );
  }

  return (
    <form
      className="space-y-3 rounded-md border border-neutral-200 bg-white p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const nextParameters: Record<string, JsonValue> = {};

        for (const field of editableFields) {
          const rawValue = draftValues[field.name] ?? '';
          if (!rawValue.trim()) {
            if (field.required) {
              setValidationError(`${field.name} is required.`);
              return;
            }
            continue;
          }

          const parsed = parseToolParameterDraftValue(rawValue, field);
          if (parsed.error) {
            setValidationError(parsed.error);
            return;
          }
          if (parsed.parsed !== undefined) {
            nextParameters[field.name] = parsed.parsed;
          }
        }

        setValidationError(null);
        onSave(nextParameters);
      }}
    >
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-neutral-500">
          Tool parameters
        </p>
        <p className="mt-1 text-xs text-neutral-500">
          Save default parameter values for this tool on {agent.name || agent.id}.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {editableFields.map((field) => (
          <label
            key={field.name}
            className={
              field.type === 'object' || field.type === 'array'
                ? 'space-y-1 md:col-span-2'
                : 'space-y-1'
            }
          >
            <span className="text-xs font-medium text-neutral-500">
              {field.name}
              {field.required ? ' *' : ''}
            </span>
            {field.enumValues?.length ? (
              <NativeSelect
                value={draftValues[field.name] ?? ''}
                disabled={!isEditing}
                className="h-10 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm text-neutral-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:bg-neutral-100 disabled:text-neutral-500"
                onChange={(event) =>
                  setDraftValues((current) => ({ ...current, [field.name]: event.target.value }))
                }
              >
                <option value="">Select value</option>
                {field.enumValues.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </NativeSelect>
            ) : field.type === 'object' || field.type === 'array' ? (
              <Textarea
                value={draftValues[field.name] ?? ''}
                disabled={!isEditing}
                className="min-h-24 font-mono text-xs"
                placeholder={field.type === 'object' ? '{\n  \n}' : '[\n  \n]'}
                onChange={(event) =>
                  setDraftValues((current) => ({ ...current, [field.name]: event.target.value }))
                }
              />
            ) : field.type === 'boolean' ? (
              <NativeSelect
                value={draftValues[field.name] ?? ''}
                disabled={!isEditing}
                className="h-10 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm text-neutral-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:bg-neutral-100 disabled:text-neutral-500"
                onChange={(event) =>
                  setDraftValues((current) => ({ ...current, [field.name]: event.target.value }))
                }
              >
                <option value="">Select value</option>
                <option value="true">true</option>
                <option value="false">false</option>
              </NativeSelect>
            ) : (
              <Input
                type={field.type === 'number' || field.type === 'integer' ? 'number' : 'text'}
                step={field.type === 'integer' ? '1' : 'any'}
                value={draftValues[field.name] ?? ''}
                disabled={!isEditing}
                onChange={(event) =>
                  setDraftValues((current) => ({ ...current, [field.name]: event.target.value }))
                }
              />
            )}
            {field.description ? (
              <span className="block text-xs text-neutral-500">{field.description}</span>
            ) : null}
          </label>
        ))}
      </div>

      <ToolParameterRuntimeHints
        fields={runtimeFields}
        description="These values remain the agent's responsibility when the tool runs."
      />

      {validationError ? <p className="text-xs text-red-600">{validationError}</p> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!isEditing}>
          Save parameters
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!isEditing} onClick={onClear}>
          Clear parameters
        </Button>
      </div>
    </form>
  );
}
