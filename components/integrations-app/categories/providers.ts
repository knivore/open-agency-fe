import type { IntegrationProvider, PlannedIntegrationState } from '@/types/integrations';
import { formatDisplayLabel, toStringValue } from '../connectors/format';
import type { PlannedProviderFilter } from './readiness';

export const CATEGORY_PROVIDER_KIND_ORDER: IntegrationProvider['kind'][] = [
  'planned',
  'model_provider',
  'model_profile',
  'tool',
  'mcp_server',
  'runtime_adapter',
];

export type SupportedProviderFilter = 'all' | IntegrationProvider['kind'];

export function providerKindRank(kind: IntegrationProvider['kind']) {
  const index = CATEGORY_PROVIDER_KIND_ORDER.indexOf(kind);
  return index === -1 ? CATEGORY_PROVIDER_KIND_ORDER.length : index;
}

export function providerGroupTitle(kind: IntegrationProvider['kind']) {
  switch (kind) {
    case 'model_provider':
      return 'Connections';
    case 'model_profile':
      return 'Model presets';
    case 'tool':
      return 'Tools';
    case 'mcp_server':
      return 'MCP servers';
    case 'runtime_adapter':
      return 'Runtime adapters';
    case 'planned':
      return 'Connectors';
    default:
      return formatDisplayLabel(kind);
  }
}

function providerGroupDescription(categoryId: string, kind: IntegrationProvider['kind']) {
  if (categoryId === 'custom') {
    switch (kind) {
      case 'tool':
        return 'Custom tools that agents can call directly.';
      case 'mcp_server':
        return 'Attached MCP servers exposed as tool surfaces.';
      case 'runtime_adapter':
        return 'Runtime boundaries and transport adapters used by custom integrations.';
      default:
        break;
    }
  }

  switch (kind) {
    case 'model_provider':
      return 'Saved provider endpoints, auth, and vendor-level configuration.';
    case 'model_profile':
      return 'Selectable model presets that agents and workflows can bind to.';
    case 'tool':
      return 'Callable tools and contracts available to the runtime.';
    case 'mcp_server':
      return 'Connected MCP servers and discovery targets.';
    case 'runtime_adapter':
      return 'Runtime-level adapters surfaced through the integrations inventory.';
    default:
      return null;
  }
}

export type ProviderExplorerSection = {
  key: string;
  title: string;
  description: string | null;
  providers: IntegrationProvider[];
};

export type PlannedProviderSectionEntry = {
  provider: IntegrationProvider;
  readinessState: PlannedProviderFilter;
};

export type PlannedProviderSection = {
  name: string | null;
  providers: PlannedProviderSectionEntry[];
};

export function buildSupportedExplorerSections(
  categoryId: string,
  providers: IntegrationProvider[]
): ProviderExplorerSection[] {
  const groups = new Map<IntegrationProvider['kind'], IntegrationProvider[]>();

  providers.forEach((provider) => {
    groups.set(provider.kind, [...(groups.get(provider.kind) ?? []), provider]);
  });

  return CATEGORY_PROVIDER_KIND_ORDER.flatMap((kind) => {
    const groupProviders = groups.get(kind) ?? [];
    if (groupProviders.length === 0) {
      return [];
    }

    return [
      {
        key: kind,
        title: providerGroupTitle(kind),
        description: providerGroupDescription(categoryId, kind),
        providers: groupProviders,
      },
    ];
  });
}

function providerSearchDocument(provider: IntegrationProvider) {
  return [
    provider.id,
    provider.name,
    provider.categoryId,
    provider.kind,
    provider.status,
    provider.description ?? '',
    ...(provider.capabilities ?? []),
    ...provider.configFields.flatMap((field) => [field.key, field.label, field.description ?? '']),
    ...provider.credentialStatus.refs.flatMap((reference) => [
      reference.name,
      reference.source ?? '',
      reference.description ?? '',
    ]),
    toStringValue(provider.raw),
  ]
    .join('\n')
    .toLowerCase();
}

export function matchesProviderSearch(provider: IntegrationProvider, query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }

  return providerSearchDocument(provider).includes(normalized);
}

function plannedProviderSectionName(provider: IntegrationProvider) {
  const backendKey = (provider.raw as PlannedIntegrationState | undefined)?.backendKey;
  if (['twilio-sms'].includes(backendKey ?? '')) {
    return 'SMS & voice';
  }
  if (['gmail', 'outlook-email'].includes(backendKey ?? '')) {
    return 'Email';
  }
  if (
    ['telegram-bot', 'whatsapp-cloud-api', 'discord-bot', 'slack-app', 'microsoft-teams'].includes(
      backendKey ?? ''
    )
  ) {
    return 'Messaging & chat';
  }
  return null;
}

export function communicationsSectionDescription(sectionName: string) {
  switch (sectionName) {
    case 'Messaging & chat':
      return 'Bot, workspace, and chat-surface connectors for conversational use.';
    case 'SMS & voice':
      return 'Phone-number based delivery and escalation channels.';
    case 'Email':
      return 'Mailbox connectors for triage, drafts, outbound replies, and digests.';
    default:
      return 'Communication connectors available for Open Agency setup.';
  }
}

export function groupPlannedProvidersBySection(
  categoryId: string,
  providers: PlannedProviderSectionEntry[]
): PlannedProviderSection[] {
  if (categoryId !== 'communications') {
    return [{ name: null, providers }];
  }

  const sectionOrder = ['Messaging & chat', 'SMS & voice', 'Email'];
  const groups = new Map<string, PlannedProviderSectionEntry[]>();

  providers.forEach((entry) => {
    const sectionName = plannedProviderSectionName(entry.provider) ?? 'Other';
    groups.set(sectionName, [...(groups.get(sectionName) ?? []), entry]);
  });

  return [
    ...sectionOrder
      .map((name) => ({ name, providers: groups.get(name) ?? [] }))
      .filter((group) => group.providers.length > 0),
    ...Array.from(groups.entries())
      .filter(([name]) => !sectionOrder.includes(name))
      .map(([name, sectionProviders]) => ({ name, providers: sectionProviders })),
  ];
}
