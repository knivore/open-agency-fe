import type { ToolDefinition } from '@/types/tools';
import { toolDisplayName } from '@/lib/tools/displayName';

function toolDefinitionWithBackendSecurityDefaults(tool: ToolDefinition): ToolDefinition {
  if (tool.tool_type !== 'shell_command') {
    return tool;
  }

  return {
    ...tool,
    security: {
      ...(tool.security ?? {}),
      allow_shell: true,
      sandbox_required: true,
      requires_approval: true,
    },
  };
}

export function mergeToolDefinitions(...toolGroups: ToolDefinition[][]) {
  const toolById = new Map<string, ToolDefinition>();
  toolGroups.flat().forEach((tool) => {
    toolById.set(tool.id, toolDefinitionWithBackendSecurityDefaults(tool));
  });
  return Array.from(toolById.values());
}

export function toolDefinitionsForAssignedAgents(
  agents: Array<{ tool_ids?: string[] }>,
  workflowTools: ToolDefinition[],
  availableTools: ToolDefinition[]
) {
  const availableToolById = new Map(
    mergeToolDefinitions(workflowTools, availableTools).map((tool) => [tool.id, tool])
  );
  const assignedToolIds = new Set(agents.flatMap((agent) => agent.tool_ids ?? []));
  return Array.from(assignedToolIds)
    .map((toolId) => availableToolById.get(toolId))
    .filter((tool): tool is ToolDefinition => Boolean(tool));
}

export function toolSearchText(tool: ToolDefinition) {
  return [
    tool.id,
    tool.name,
    tool.display_name,
    toolDisplayName(tool),
    tool.description,
    tool.tool_type,
    ...(tool.tags ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
}

export function readableToolGroupName(groupName: string) {
  return groupName.replace(/[_-]+/g, ' ');
}
