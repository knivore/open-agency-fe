import { CapabilityDetails } from '../graph/WorkflowCapabilities';
import { credentialInstanceLabel } from '@/lib/integrations/credentialLabels';
import { toast } from 'sonner';
import { workflowGraphToolListSelectionId } from '@/lib/workflows/workflowGraphAdapter';
import {
  sortToolsForWorkflowCapabilities,
  toolsRecommendedForWorkflowCapabilities,
} from '@/lib/workflows/capabilityTooling';
import type { WorkflowDefinition } from '@/types/workflows';
import type { JsonObject, JsonValue } from '@/types/api';
import type { ToolDefinition, ConnectorBindingDefinition } from '@/types/tools';
import type { AgentDefinition } from '@/types/agents';
import { toolDisplayName } from '@/lib/tools/displayName';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { EditorGraphModel } from './editorGraph';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import {
  withoutAgentToolRuntimeConfig,
  withAgentToolRuntimeConfig,
  runtimeParametersForTool,
} from './toolParameters';
import {
  firstConnectorBinding,
  parseConnectorTargetScopeForm,
  connectorProviderHintForTool,
  toolHasConnectorSignal,
} from './connectorBindings';
import { readableToolGroupName, toolSearchText } from './workflowTools';
import { Label } from '../../library/shadcn/label';
import { Badge } from '../../library/shadcn/badge';
import { Input } from '../../library/shadcn/input';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '../../library/shadcn/accordion';
import { Button } from '../../library/shadcn/button';
import { ConnectorBindingFields } from './ConnectorBindingFields';
import { ToolParameterEditor } from './ToolParameterEditor';

export function ToolEditor({
  resources,
  graph,
  preview,
  draft,
}: {
  resources: WorkflowResourcesModel;
  graph: EditorGraphModel;
  preview: WorkflowPreviewModel;
  draft: WorkflowDraftStateModel;
}) {
  const {
    selectedGraphToolNodeId,
    selectedGraphToolIds,
    selectedGraphToolId,
    setSelectedGraphToolIds,
    credentialsQuery,
    connectorCapabilitiesQuery,
    setHttpRequestSetupModeByToolId,
    toolDrawerSearch,
    setToolDrawerSearch,
    httpRequestSetupModeByToolId,
  } = resources;
  const {
    selectedGraphToolNode,
    effectiveWorkflowCapabilityTags,
    selectedGraphToolNodeAgentId,
    resolvedWorkflowPreview,
    clearToolConnectorBinding,
    clearUnusedToolConnectorBindings,
    revokeAgentToolAccess,
    selectedGraphToolNodeAgent,
  } = graph;
  const { assignableToolDefinitions, toolMap } = preview;
  const {
    visibleAgentDefinitions,
    applyWorkflowDefinition,
    updateAgentDefinition,
    upsertToolDefinition,
    isEditing,
  } = draft;

  // Tool nodes keep a local draft list so access toggles update the drawer immediately; the
  // graph rebuild then persists the same selection back into workflow state.
  const selectedToolIds = selectedGraphToolNodeId
    ? selectedGraphToolIds
    : selectedGraphToolNode
      ? Array.isArray(selectedGraphToolNode.data?.toolIds)
        ? selectedGraphToolNode.data.toolIds.filter(
            (toolId): toolId is string => typeof toolId === 'string'
          )
        : []
      : selectedGraphToolIds.length > 0
        ? selectedGraphToolIds
        : selectedGraphToolId && selectedGraphToolId !== workflowGraphToolListSelectionId
          ? [selectedGraphToolId]
          : [];
  const selectedToolIdSet = new Set(selectedToolIds);
  const sortedToolDefinitions = sortToolsForWorkflowCapabilities(
    assignableToolDefinitions,
    effectiveWorkflowCapabilityTags
  );
  const equippedToolDefinitions = selectedToolIds.map((toolId) => ({
    id: toolId,
    tool: toolMap.get(toolId) ?? sortedToolDefinitions.find((tool) => tool.id === toolId) ?? null,
  }));
  const recommendedToolIds = new Set(
    toolsRecommendedForWorkflowCapabilities(
      assignableToolDefinitions,
      effectiveWorkflowCapabilityTags
    ).map((tool) => tool.id)
  );
  const assignedAgentIdsForTool = (toolId: string) =>
    visibleAgentDefinitions
      .filter((agent) => (agent.tool_ids ?? agent.toolIds ?? []).includes(toolId))
      .map((agent) => agent.id);
  const syncLinkedAgentToolAssignments = (
    definition: WorkflowDefinition,
    changedToolId: string,
    removing: boolean
  ): WorkflowDefinition => {
    if (!selectedGraphToolNodeAgentId) {
      return definition;
    }

    return {
      ...definition,
      agent_definitions: (definition.agent_definitions ?? []).map((agent) =>
        agent.id === selectedGraphToolNodeAgentId
          ? removing
            ? withoutAgentToolRuntimeConfig(
                {
                  ...agent,
                  tool_ids: (agent.tool_ids ?? agent.toolIds ?? []).filter(
                    (candidateId) => candidateId !== changedToolId
                  ),
                },
                [changedToolId]
              )
            : {
                ...agent,
                tool_ids: Array.from(
                  new Set([...(agent.tool_ids ?? agent.toolIds ?? []), changedToolId])
                ),
              }
          : agent
      ),
      task_definitions: removing
        ? (definition.task_definitions ?? []).map((task) =>
            task.agent_id === selectedGraphToolNodeAgentId
              ? {
                  ...task,
                  // The tool node represents the linked agent's usable tool surface. When a
                  // tool is removed here, task-level assignments for the same agent must also
                  // drop it or the graph adapter will re-derive the tool back into the node.
                  tool_ids: (task.tool_ids ?? []).filter(
                    (candidateId) => candidateId !== changedToolId
                  ),
                }
              : task
          )
        : definition.task_definitions,
    };
  };
  const syncSelectedToolNodeRecord = (
    definition: WorkflowDefinition,
    nextToolIds: string[]
  ): WorkflowDefinition => {
    const toolNodeRecordId =
      selectedGraphToolNode && typeof selectedGraphToolNode.data?.toolNodeId === 'string'
        ? selectedGraphToolNode.data.toolNodeId
        : selectedGraphToolNodeId;
    if (!toolNodeRecordId) {
      return definition;
    }

    const metadata =
      definition.metadata &&
      typeof definition.metadata === 'object' &&
      !Array.isArray(definition.metadata)
        ? { ...(definition.metadata as Record<string, unknown>) }
        : {};
    const storedRecords = Array.isArray(metadata.workflow_graph_tool_nodes)
      ? metadata.workflow_graph_tool_nodes.filter(
          (record): record is Record<string, unknown> =>
            Boolean(record) && typeof record === 'object' && !Array.isArray(record)
        )
      : [];
    const nextRecord = {
      id: toolNodeRecordId,
      toolIds: nextToolIds,
      ...(nextToolIds.length > 0
        ? {
            toolNames: nextToolIds.map(
              (nextToolId) => toolMap.get(nextToolId)?.display_name ?? nextToolId
            ),
          }
        : {}),
      agentId: selectedGraphToolNodeAgentId ?? null,
      ...(selectedGraphToolNode?.position
        ? {
            position: {
              x: selectedGraphToolNode.position.x,
              y: selectedGraphToolNode.position.y,
            },
          }
        : {}),
    };

    metadata.workflow_graph_tool_nodes = [
      ...storedRecords.filter((record) => record.id !== toolNodeRecordId),
      nextRecord,
    ];

    return {
      ...definition,
      metadata: metadata as JsonObject,
    };
  };
  const saveToolParametersForAgent = (
    agentId: string,
    tool: ToolDefinition,
    parameters: Record<string, JsonValue>
  ) => {
    const nextWorkflow = {
      ...resolvedWorkflowPreview,
      agent_definitions: (resolvedWorkflowPreview.agent_definitions ?? []).map((agent) =>
        agent.id === agentId ? withAgentToolRuntimeConfig(agent, tool, parameters) : agent
      ),
    };
    applyWorkflowDefinition(
      tool.id === 'agency.http.request'
        ? clearToolConnectorBinding(nextWorkflow, tool.id)
        : nextWorkflow
    );
  };
  const clearToolParametersForAgent = (agentId: string, toolId: string) => {
    applyWorkflowDefinition({
      ...resolvedWorkflowPreview,
      agent_definitions: (resolvedWorkflowPreview.agent_definitions ?? []).map((agent) =>
        agent.id === agentId ? withoutAgentToolRuntimeConfig(agent, [toolId]) : agent
      ),
    });
  };
  const workflowWithClearedToolParametersForAgent = (
    definition: WorkflowDefinition,
    agentId: string,
    toolId: string
  ): WorkflowDefinition => ({
    ...definition,
    agent_definitions: (definition.agent_definitions ?? []).map((agent) =>
      agent.id === agentId ? withoutAgentToolRuntimeConfig(agent, [toolId]) : agent
    ),
  });
  const toggleToolNodeTool = (toolId: string) => {
    const hasTool = selectedToolIdSet.has(toolId);
    const nextToolIds = hasTool
      ? selectedToolIds.filter((candidateId) => candidateId !== toolId)
      : [...selectedToolIds, toolId];
    const removedToolIds = hasTool
      ? selectedToolIds.filter((candidateId) => candidateId === toolId)
      : [];
    const nextWorkflow = clearUnusedToolConnectorBindings(
      syncSelectedToolNodeRecord(
        syncLinkedAgentToolAssignments(resolvedWorkflowPreview, toolId, hasTool),
        nextToolIds
      ),
      removedToolIds
    );
    applyWorkflowDefinition(nextWorkflow);
    setSelectedGraphToolIds(nextToolIds);
  };
  const toggleAgentToolAccess = (agent: AgentDefinition, agentIndex: number, toolId: string) => {
    const currentToolIds = agent.tool_ids ?? agent.toolIds ?? [];
    if (currentToolIds.includes(toolId)) {
      revokeAgentToolAccess(agent, agentIndex, toolId);
      return;
    }

    updateAgentDefinition(agentIndex, {
      tool_ids: [...currentToolIds, toolId],
    });
  };
  const connectorCredentials = credentialsQuery.data ?? [];
  const connectorCapabilities = connectorCapabilitiesQuery.data?.connectors ?? {};
  const saveToolConnectorBinding = (
    tool: ToolDefinition,
    form: HTMLFormElement,
    remove = false
  ) => {
    const existingBinding = firstConnectorBinding(tool);
    const currentBindings = Array.isArray(tool.security?.connector_bindings)
      ? (tool.security?.connector_bindings as ConnectorBindingDefinition[])
      : [];
    const [, ...remainingBindings] = currentBindings;
    const nextSecurity = {
      ...(tool.security ?? {}),
      connector_bindings: remove
        ? remainingBindings
        : (() => {
            const data = new FormData(form);
            const provider = String(data.get('provider') ?? '').trim();
            const credentialId = String(data.get('credential_id') ?? '').trim();
            const purpose = String(data.get('purpose') ?? '').trim();
            if (!provider || !credentialId) {
              throw new Error('Provider and credential are required.');
            }
            const credential = connectorCredentials.find((item) => item.id === credentialId);
            const previousTargetScope =
              existingBinding?.provider === provider ? (existingBinding.target_scope ?? {}) : {};
            const targetScope = parseConnectorTargetScopeForm(
              data,
              provider,
              connectorCapabilities,
              previousTargetScope
            );
            const binding: ConnectorBindingDefinition = {
              provider,
              credential_id: credentialId,
              purpose: purpose || null,
              target_scope: targetScope,
              identity_summary: credential ? credentialInstanceLabel(credential) : null,
            };
            return [binding, ...remainingBindings];
          })(),
    };
    const nextToolDefinition = {
      ...tool,
      security: nextSecurity,
    };
    if (!remove && tool.id === 'agency.http.request' && selectedGraphToolNodeAgentId) {
      applyWorkflowDefinition(
        workflowWithClearedToolParametersForAgent(
          {
            ...resolvedWorkflowPreview,
            tool_definitions: (resolvedWorkflowPreview.tool_definitions ?? []).map((candidate) =>
              candidate.id === tool.id ? nextToolDefinition : candidate
            ),
          },
          selectedGraphToolNodeAgentId,
          tool.id
        )
      );
      setHttpRequestSetupModeByToolId((current) => ({
        ...current,
        [tool.id]: 'binding',
      }));
      return;
    }
    upsertToolDefinition(nextToolDefinition);
  };

  const isToolNodeDrawer = Boolean(selectedGraphToolNodeId);

  if (!isToolNodeDrawer && selectedToolIds.length === 0 && sortedToolDefinitions.length === 0) {
    return null;
  }

  const groupedToolDefinitions = Array.from(
    sortedToolDefinitions
      .reduce<Map<string, ToolDefinition[]>>((groups, tool) => {
        const groupName = tool.tool_type || 'Other tools';
        groups.set(groupName, [...(groups.get(groupName) ?? []), tool]);
        return groups;
      }, new Map())
      .entries()
  )
    .map(
      ([groupName, tools]) =>
        [
          groupName,
          [...tools].sort((left, right) => {
            const assignmentOrder =
              Number(selectedToolIdSet.has(right.id)) - Number(selectedToolIdSet.has(left.id));
            return assignmentOrder || toolDisplayName(left).localeCompare(toolDisplayName(right));
          }),
        ] as const
    )
    .sort(([leftGroup, leftTools], [rightGroup, rightTools]) => {
      const assignmentOrder =
        Number(rightTools.some((tool) => selectedToolIdSet.has(tool.id))) -
        Number(leftTools.some((tool) => selectedToolIdSet.has(tool.id)));
      return assignmentOrder || leftGroup.localeCompare(rightGroup);
    });
  const normalizedToolSearch = toolDrawerSearch.trim().replace(/[_-]+/g, ' ').toLowerCase();
  const visibleGroupedToolDefinitions = groupedToolDefinitions
    .map(([groupName, tools]) => {
      if (!normalizedToolSearch) {
        return [groupName, tools] as const;
      }

      const groupSearchText = readableToolGroupName(groupName).toLowerCase();
      if (groupSearchText.includes(normalizedToolSearch)) {
        return [groupName, tools] as const;
      }

      return [
        groupName,
        tools.filter((tool) => toolSearchText(tool).includes(normalizedToolSearch)),
      ] as const;
    })
    .filter(([, tools]) => tools.length > 0);
  const visibleToolCount = visibleGroupedToolDefinitions.reduce(
    (total, [, tools]) => total + tools.length,
    0
  );
  const linkedAgentLabel =
    selectedGraphToolNodeAgent?.name || selectedGraphToolNodeAgentId || 'linked agent';

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold text-orange-950 dark:text-orange-100">
          {isToolNodeDrawer
            ? selectedGraphToolNodeAgent
              ? `${linkedAgentLabel} tools`
              : 'Unlinked tool node'
            : selectedToolIds.length > 0
              ? `${selectedToolIds.length} workflow tools`
              : 'No workflow tools linked'}
        </h3>
        <p className="text-sm text-neutral-500 dark:text-slate-300">
          {isToolNodeDrawer
            ? selectedGraphToolNodeAgent
              ? `Select the tools this node grants to ${linkedAgentLabel}.`
              : 'Connect this tool node to one agent before assigning tools.'
            : 'Manage tool access here. Grant or remove each tool from agents without opening the agent drawer.'}
        </p>
      </div>

      {selectedGraphToolNodeAgent && (
        <CapabilityDetails agentId={selectedGraphToolNodeAgent.id} toolIds={selectedToolIds} />
      )}
      <section
        aria-label="Equipped tools"
        className="workflow-drawer-fieldset space-y-3 rounded-xl border border-orange-300/80 bg-orange-50/80 p-3 shadow-sm dark:border-orange-300/25 dark:bg-orange-500/12"
      >
        <div className="flex items-center justify-between gap-3">
          <Label className="text-xs font-semibold uppercase tracking-[0.12em] text-orange-800 dark:text-orange-100">
            Equipped tools
          </Label>
          <Badge variant="secondary">{selectedToolIds.length}</Badge>
        </div>
        {equippedToolDefinitions.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-slate-300">
            No tools are equipped on this node.
          </p>
        ) : (
          <div className="space-y-2">
            {equippedToolDefinitions.map(({ id, tool }) => (
              <div
                key={id}
                className="rounded-lg border border-orange-200/80 bg-white/90 px-3 py-2.5 dark:border-orange-300/15 dark:bg-slate-950/70"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-neutral-950 dark:text-slate-100">
                    {tool ? toolDisplayName(tool) : id}
                  </span>
                  {tool?.tool_type ? (
                    <Badge variant="outline">{readableToolGroupName(tool.tool_type)}</Badge>
                  ) : null}
                </div>
                {tool?.description ? (
                  <p className="mt-1 line-clamp-2 text-xs leading-5 text-neutral-600 dark:text-slate-300">
                    {tool.description}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {isEditing ? (
        <div className="workflow-drawer-fieldset space-y-3 rounded-xl border border-orange-200 bg-orange-50/45 p-3 dark:border-orange-400/20 dark:bg-orange-500/10">
          <div className="flex items-center justify-between gap-3">
            <Label className="text-xs font-medium uppercase tracking-[0.12em] text-orange-700 dark:text-orange-200">
              Available tools
            </Label>
            <Badge variant="outline">
              {visibleToolCount === sortedToolDefinitions.length
                ? `${sortedToolDefinitions.length} available`
                : `${visibleToolCount} of ${sortedToolDefinitions.length}`}
            </Badge>
          </div>
          <Input
            value={toolDrawerSearch}
            onChange={(event) => setToolDrawerSearch(event.target.value)}
            placeholder="Search tool or group"
            aria-label="Search tools"
          />

          {sortedToolDefinitions.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-slate-400">No tools are available.</p>
          ) : visibleGroupedToolDefinitions.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-slate-400">
              No tools match this search.
            </p>
          ) : (
            <Accordion
              type="multiple"
              defaultValue={visibleGroupedToolDefinitions.map(([groupName]) => groupName)}
              className="max-h-128 space-y-2 overflow-y-auto pr-1"
            >
              {visibleGroupedToolDefinitions.map(([groupName, tools]) => {
                return (
                  <AccordionItem
                    key={groupName}
                    value={groupName}
                    className="workflow-drawer-fieldset rounded-xl border border-orange-200/60 bg-orange-50/55 px-3 dark:border-orange-300/16 dark:bg-orange-500/10"
                  >
                    <AccordionTrigger className="py-3 text-left hover:no-underline">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-semibold capitalize text-neutral-900 dark:text-slate-100">
                          {readableToolGroupName(groupName)}
                        </span>
                        <Badge variant="secondary">
                          {tools.length} {tools.length === 1 ? 'tool' : 'tools'}
                        </Badge>
                      </div>
                    </AccordionTrigger>

                    <AccordionContent className="space-y-2 pb-3">
                      {tools.map((tool) => {
                        const assignedAgentIds = assignedAgentIdsForTool(tool.id);
                        const assignedAgentIdSet = new Set(assignedAgentIds);
                        const selected = selectedToolIdSet.has(tool.id);
                        const binding = firstConnectorBinding(tool);
                        const bindingProvider =
                          binding?.provider ??
                          connectorProviderHintForTool(tool, connectorCapabilities);
                        const hasConnectorSignal = toolHasConnectorSignal(tool);
                        const isHttpRequestTool = tool.id === 'agency.http.request';
                        const runtimeParameters =
                          selectedGraphToolNodeAgent && selected
                            ? runtimeParametersForTool(selectedGraphToolNodeAgent, tool.id)
                            : {};
                        const hasRuntimeParameters = Object.keys(runtimeParameters).length > 0;
                        const httpRequestSetupMode =
                          httpRequestSetupModeByToolId[tool.id] ??
                          (binding ? 'binding' : hasRuntimeParameters ? 'parameters' : 'binding');
                        const bindingProviderCredentialCount = bindingProvider
                          ? connectorCredentials.filter(
                              (credential) => credential.provider === bindingProvider
                            ).length
                          : 0;
                        return (
                          <div
                            key={tool.id}
                            className="workflow-drawer-fieldset space-y-3 rounded-xl border border-orange-200/55 bg-orange-50/50 p-3 dark:border-orange-300/14 dark:bg-orange-500/10"
                          >
                            <div className="min-w-0">
                              <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <span className="truncate font-medium text-neutral-900 dark:text-slate-100">
                                  {toolDisplayName(tool)}
                                </span>
                                {selected ? <Badge variant="secondary">In node</Badge> : null}
                                {recommendedToolIds.has(tool.id) ? (
                                  <Badge variant="outline">Recommended</Badge>
                                ) : null}
                              </div>
                              <p className="mt-1 line-clamp-2 text-xs leading-5 text-neutral-500 dark:text-slate-400">
                                {tool.description || tool.id}
                              </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {selectedGraphToolNodeId ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  aria-label={
                                    selectedGraphToolNodeAgent
                                      ? `${selected ? 'Remove access from' : 'Add to'} ${linkedAgentLabel}`
                                      : 'Connect to an agent'
                                  }
                                  disabled={!isEditing || !selectedGraphToolNodeAgent}
                                  className={
                                    selected
                                      ? 'border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100'
                                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100'
                                  }
                                  onClick={() => toggleToolNodeTool(tool.id)}
                                >
                                  {selectedGraphToolNodeAgent
                                    ? selected
                                      ? 'Remove access'
                                      : 'Add tool'
                                    : 'Connect to an agent'}
                                </Button>
                              ) : visibleAgentDefinitions.length === 0 ? (
                                <span className="text-xs text-neutral-500 dark:text-slate-400">
                                  Add an agent before assigning tools.
                                </span>
                              ) : (
                                visibleAgentDefinitions.map((agent, agentIndex) => {
                                  const hasAccess = assignedAgentIdSet.has(agent.id);
                                  return (
                                    <Button
                                      key={`${tool.id}-${agent.id}`}
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={!isEditing}
                                      className={
                                        hasAccess
                                          ? 'border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100'
                                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100'
                                      }
                                      onClick={() =>
                                        toggleAgentToolAccess(agent, agentIndex, tool.id)
                                      }
                                    >
                                      {hasAccess ? 'Remove access from' : 'Add to'}{' '}
                                      {agent.name || agent.id}
                                    </Button>
                                  );
                                })
                              )}
                            </div>

                            {isHttpRequestTool && selected && selectedGraphToolNodeAgent ? (
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={
                                    httpRequestSetupMode === 'binding' ? 'default' : 'outline'
                                  }
                                  disabled={!isEditing}
                                  onClick={() =>
                                    setHttpRequestSetupModeByToolId((current) => ({
                                      ...current,
                                      [tool.id]: 'binding',
                                    }))
                                  }
                                >
                                  Use webhook credentials
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={
                                    httpRequestSetupMode === 'parameters' ? 'default' : 'outline'
                                  }
                                  disabled={!isEditing}
                                  onClick={() =>
                                    setHttpRequestSetupModeByToolId((current) => ({
                                      ...current,
                                      [tool.id]: 'parameters',
                                    }))
                                  }
                                >
                                  Fill tool parameters
                                </Button>
                              </div>
                            ) : null}

                            {(bindingProvider || isHttpRequestTool || binding) &&
                            (!isHttpRequestTool || httpRequestSetupMode === 'binding') ? (
                              <form
                                className="space-y-2 rounded-md border border-orange-200/50 bg-white/90 p-3 dark:border-orange-300/14 dark:bg-slate-950/76"
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  try {
                                    saveToolConnectorBinding(tool, event.currentTarget);
                                    toast.success('Connector binding saved.', {
                                      position: 'top-right',
                                    });
                                  } catch (error) {
                                    toast.error(
                                      error instanceof Error
                                        ? error.message
                                        : 'Failed to save connector binding.',
                                      { position: 'top-right' }
                                    );
                                  }
                                }}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-neutral-500 dark:text-slate-400">
                                      Tool connector binding
                                    </p>
                                    <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                                      Select the credential and target fields used by{' '}
                                      {toolDisplayName(tool)}.
                                    </p>
                                  </div>
                                  {binding ? (
                                    <Badge variant="outline">
                                      {binding.provider} / {binding.credential_id}
                                    </Badge>
                                  ) : null}
                                </div>
                                <ConnectorBindingFields
                                  key={`${tool.id}-${bindingProvider || 'provider-select'}`}
                                  binding={binding}
                                  defaultProvider={bindingProvider}
                                  connectorCredentials={connectorCredentials}
                                  connectorCapabilities={connectorCapabilities}
                                  isEditing={isEditing}
                                  purposePlaceholder="release_automation"
                                />
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    type="submit"
                                    size="sm"
                                    disabled={
                                      !isEditing ||
                                      (!bindingProvider && !isHttpRequestTool && !binding) ||
                                      (bindingProvider
                                        ? bindingProviderCredentialCount === 0
                                        : false)
                                    }
                                  >
                                    Save binding
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={!isEditing || !binding}
                                    onClick={(event) => {
                                      const form = event.currentTarget.form;
                                      if (!form) return;
                                      saveToolConnectorBinding(tool, form, true);
                                      toast.success('Connector binding removed.', {
                                        position: 'top-right',
                                      });
                                    }}
                                  >
                                    Clear
                                  </Button>
                                </div>
                              </form>
                            ) : hasConnectorSignal ? (
                              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-300/20 dark:bg-amber-500/10 dark:text-amber-100">
                                This connector tool needs a configured provider before credentials
                                and delivery targets can be assigned.
                              </div>
                            ) : null}

                            {selected &&
                            selectedGraphToolNodeAgent &&
                            selectedGraphToolNodeId &&
                            isHttpRequestTool &&
                            httpRequestSetupMode === 'binding' ? (
                              <ToolParameterEditor
                                key={`${selectedGraphToolNodeAgent.id}-${tool.id}-runtime-only`}
                                tool={tool}
                                agent={selectedGraphToolNodeAgent}
                                isEditing={isEditing}
                                mode="runtime-only"
                                onSave={() => undefined}
                                onClear={() => undefined}
                              />
                            ) : null}

                            {selected &&
                            selectedGraphToolNodeAgent &&
                            selectedGraphToolNodeId &&
                            (!isHttpRequestTool || httpRequestSetupMode === 'parameters') ? (
                              <ToolParameterEditor
                                key={`${selectedGraphToolNodeAgent.id}-${tool.id}-${JSON.stringify(
                                  runtimeParameters
                                )}`}
                                tool={tool}
                                agent={selectedGraphToolNodeAgent}
                                isEditing={isEditing}
                                onSave={(parameters) => {
                                  saveToolParametersForAgent(
                                    selectedGraphToolNodeAgent.id,
                                    tool,
                                    parameters
                                  );
                                  if (isHttpRequestTool) {
                                    setHttpRequestSetupModeByToolId((current) => ({
                                      ...current,
                                      [tool.id]: 'parameters',
                                    }));
                                  }
                                  toast.success('Tool parameters saved.', {
                                    position: 'top-right',
                                  });
                                }}
                                onClear={() => {
                                  clearToolParametersForAgent(
                                    selectedGraphToolNodeAgent.id,
                                    tool.id
                                  );
                                  toast.success('Tool parameters cleared.', {
                                    position: 'top-right',
                                  });
                                }}
                              />
                            ) : null}
                          </div>
                        );
                      })}
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          )}
        </div>
      ) : null}

      {!isEditing ? (
        <p className="text-xs text-neutral-500 dark:text-slate-400">
          Switch to edit mode to modify tool access.
        </p>
      ) : null}
    </div>
  );
}
