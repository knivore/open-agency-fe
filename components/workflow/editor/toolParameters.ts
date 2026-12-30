import type { JsonValue, JsonObject } from '@/types/api';
import type { ToolDefinition } from '@/types/tools';
import type { AgentDefinition } from '@/types/agents';
import type { WorkflowAgentToolConfig } from '@/types/workflows';

type ToolParameterFieldType = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array';

type ToolParameterFieldFilledBy = 'user' | 'agent' | 'user_or_agent';

export interface ToolParameterField {
  name: string;
  type: ToolParameterFieldType;
  required: boolean;
  description?: string;
  enumValues?: string[];
  defaultValue?: JsonValue;
  filledBy: ToolParameterFieldFilledBy;
  userVisible: boolean;
}

function normalizedToolSchemaType(value: unknown): ToolParameterFieldType {
  const candidates = Array.isArray(value) ? value : [value];
  for (const candidate of candidates) {
    if (candidate === 'string') return 'string';
    if (candidate === 'number') return 'number';
    if (candidate === 'integer') return 'integer';
    if (candidate === 'boolean') return 'boolean';
    if (candidate === 'object') return 'object';
    if (candidate === 'array') return 'array';
  }
  return 'string';
}

function normalizedToolParameterFieldOwner(value: unknown): ToolParameterFieldFilledBy {
  if (value === 'agent' || value === 'user_or_agent') {
    return value;
  }
  return 'user';
}

export function toolParameterFields(tool: ToolDefinition): ToolParameterField[] {
  const schema = tool.input_schema;
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return [];
  }

  const properties = schema.properties;
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) {
    return [];
  }

  const requiredSet = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((value): value is string => typeof value === 'string')
      : []
  );

  const fields = Object.entries(properties).flatMap(
    ([name, propertySchema]): ToolParameterField[] => {
      if (!propertySchema || typeof propertySchema !== 'object' || Array.isArray(propertySchema)) {
        return [];
      }

      const fieldSchema = propertySchema as Record<string, unknown>;
      const enumValues = Array.isArray(fieldSchema.enum)
        ? fieldSchema.enum.filter((value): value is string => typeof value === 'string')
        : undefined;

      return [
        {
          name,
          type: normalizedToolSchemaType(fieldSchema.type),
          required: requiredSet.has(name),
          description:
            typeof fieldSchema.description === 'string' ? fieldSchema.description : undefined,
          enumValues: enumValues && enumValues.length > 0 ? enumValues : undefined,
          defaultValue: fieldSchema.default as JsonValue | undefined,
          filledBy: normalizedToolParameterFieldOwner(fieldSchema['x-agency-filled-by']),
          userVisible: fieldSchema['x-agency-user-visible'] !== false,
        },
      ];
    }
  );

  return fields.filter((field) => field.userVisible);
}

export function formatToolParameterDraftValue(
  value: JsonValue | undefined,
  field: ToolParameterField
): string {
  const resolvedValue = value ?? field.defaultValue;
  if (resolvedValue === undefined || resolvedValue === null) {
    return '';
  }
  if (field.type === 'object' || field.type === 'array') {
    return JSON.stringify(resolvedValue, null, 2);
  }
  if (typeof resolvedValue === 'boolean') {
    return resolvedValue ? 'true' : 'false';
  }
  return String(resolvedValue);
}

export function parseToolParameterDraftValue(
  value: string,
  field: ToolParameterField
): { parsed?: JsonValue; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) {
    return { parsed: undefined };
  }

  if (field.enumValues?.length && !field.enumValues.includes(trimmed)) {
    return { error: `${field.name} must be one of ${field.enumValues.join(', ')}.` };
  }

  if (field.type === 'number' || field.type === 'integer') {
    const numericValue = field.type === 'integer' ? Number.parseInt(trimmed, 10) : Number(trimmed);
    if (Number.isNaN(numericValue)) {
      return {
        error: `${field.name} must be a valid ${field.type === 'integer' ? 'integer' : 'number'}.`,
      };
    }
    return { parsed: numericValue };
  }

  if (field.type === 'boolean') {
    if (trimmed !== 'true' && trimmed !== 'false') {
      return { error: `${field.name} must be true or false.` };
    }
    return { parsed: trimmed === 'true' };
  }

  if (field.type === 'object' || field.type === 'array') {
    try {
      const parsed = JSON.parse(trimmed) as JsonValue;
      if (
        field.type === 'object' &&
        (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      ) {
        return { error: `${field.name} must be a JSON object.` };
      }
      if (field.type === 'array' && !Array.isArray(parsed)) {
        return { error: `${field.name} must be a JSON array.` };
      }
      return { parsed };
    } catch {
      return { error: `${field.name} must be valid JSON.` };
    }
  }

  return { parsed: trimmed };
}

function runtimeToolConfigsForAgent(agent: AgentDefinition | null): WorkflowAgentToolConfig[] {
  const runtimeConfig = agent?.metadata?.runtime_config;
  if (!runtimeConfig || typeof runtimeConfig !== 'object' || Array.isArray(runtimeConfig)) {
    return [];
  }
  const toolConfigs = (runtimeConfig as Record<string, unknown>).tool_configs;
  return Array.isArray(toolConfigs)
    ? toolConfigs.filter(
        (value): value is WorkflowAgentToolConfig =>
          Boolean(value) &&
          typeof value === 'object' &&
          !Array.isArray(value) &&
          typeof (value as { id?: unknown }).id === 'string'
      )
    : [];
}

export function runtimeParametersForTool(
  agent: AgentDefinition | null,
  toolId: string
): Record<string, JsonValue> {
  const config = runtimeToolConfigsForAgent(agent).find((candidate) => candidate.id === toolId);
  return config?.parameters && typeof config.parameters === 'object' ? config.parameters : {};
}

export function withAgentToolRuntimeConfig(
  agent: AgentDefinition,
  tool: ToolDefinition,
  parameters: Record<string, JsonValue>
): AgentDefinition {
  const currentConfigs = runtimeToolConfigsForAgent(agent).filter(
    (candidate) => candidate.id !== tool.id
  );
  const runtimeConfig =
    agent.metadata?.runtime_config &&
    typeof agent.metadata.runtime_config === 'object' &&
    !Array.isArray(agent.metadata.runtime_config)
      ? { ...(agent.metadata.runtime_config as Record<string, unknown>) }
      : {};

  return {
    ...agent,
    metadata: {
      ...(agent.metadata ?? {}),
      runtime_config: {
        ...(runtimeConfig as JsonObject),
        tool_configs: [
          ...currentConfigs,
          {
            id: tool.id,
            name: tool.display_name ?? tool.name,
            description: tool.description,
            parameters,
          } as unknown as JsonObject,
        ] as unknown as JsonValue,
      } as JsonObject,
    },
  };
}

export function withoutAgentToolRuntimeConfig(
  agent: AgentDefinition,
  toolIds: string[]
): AgentDefinition {
  const currentConfigs = runtimeToolConfigsForAgent(agent);
  if (currentConfigs.length === 0) {
    return agent;
  }

  const nextConfigs = currentConfigs.filter((candidate) => !toolIds.includes(candidate.id));
  if (nextConfigs.length === currentConfigs.length) {
    return agent;
  }

  const runtimeConfig =
    agent.metadata?.runtime_config &&
    typeof agent.metadata.runtime_config === 'object' &&
    !Array.isArray(agent.metadata.runtime_config)
      ? { ...(agent.metadata.runtime_config as Record<string, unknown>) }
      : {};

  if (nextConfigs.length === 0) {
    delete runtimeConfig.tool_configs;
  } else {
    runtimeConfig.tool_configs = nextConfigs;
  }

  return {
    ...agent,
    metadata: {
      ...(agent.metadata ?? {}),
      runtime_config: runtimeConfig as JsonObject,
    },
  };
}

export function toolParameterFieldsForEditing(
  fields: ToolParameterField[],
  mode: 'default' | 'runtime-only' = 'default'
) {
  if (mode === 'runtime-only') {
    return {
      editableFields: [] as ToolParameterField[],
      runtimeFields: fields,
    };
  }

  return {
    editableFields: fields.filter((field) => field.filledBy !== 'agent'),
    runtimeFields: fields.filter((field) => field.filledBy === 'agent'),
  };
}
