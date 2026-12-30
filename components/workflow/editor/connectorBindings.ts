import type {
  CredentialDefinition,
  ConnectorCapabilityDefinition,
  ConnectorMetadataRequirementDefinition,
} from '@/types/integrations';
import type { ToolDefinition, ConnectorBindingDefinition } from '@/types/tools';
import type { JsonObject } from '@/types/api';
import { integrationConnectorHrefForProviderKey } from '@/lib/integrations/connectorNavigation';

export function firstConnectorBinding(
  tool: ToolDefinition | null
): ConnectorBindingDefinition | null {
  const bindings = tool?.security?.connector_bindings;
  return Array.isArray(bindings) && bindings.length > 0
    ? (bindings[0] as ConnectorBindingDefinition)
    : null;
}

function parseTargetScopeJson(value: string): JsonObject {
  const trimmed = value.trim();
  if (!trimmed) {
    return {};
  }
  const parsed = JSON.parse(trimmed) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Target scope must be a JSON object.');
  }
  return parsed as JsonObject;
}

export function parseConnectorTargetScopeForm(
  data: FormData,
  provider: string,
  connectorCapabilities: Record<string, ConnectorCapabilityDefinition>,
  previousTargetScope: JsonObject = {}
): JsonObject {
  const targetFields = connectorCapabilities[provider]?.targetScopeMetadata ?? [];
  if (targetFields.length === 0) {
    return parseTargetScopeJson(String(data.get('target_scope') ?? ''));
  }

  const fieldKeys = new Set(targetFields.map((field) => field.key));
  const nextTargetScope: JsonObject = { ...previousTargetScope };
  for (const field of targetFields) {
    const rawValue = String(data.get(`target_scope.${field.key}`) ?? '').trim();
    if (rawValue) {
      nextTargetScope[field.key] = rawValue;
    } else {
      delete nextTargetScope[field.key];
    }
  }

  // Preserve custom target keys operators already saved for this same provider.
  for (const key of Object.keys(previousTargetScope)) {
    if (!fieldKeys.has(key)) {
      nextTargetScope[key] = previousTargetScope[key];
    }
  }
  return nextTargetScope;
}

export function connectorRequirementLabel(field: { key: string; label?: unknown }) {
  return typeof field.label === 'string' && field.label.trim() ? field.label : field.key;
}

function normalizeConnectorHint(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function compactConnectorSearchText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function resolveConnectorProviderHint(
  value: unknown,
  connectorCapabilities: Record<string, ConnectorCapabilityDefinition>
) {
  const normalized = normalizeConnectorHint(value);
  if (!normalized) {
    return '';
  }
  if (connectorCapabilities[normalized]) {
    return normalized;
  }
  return (
    Object.values(connectorCapabilities).find((capability) =>
      [capability.backendKey, capability.displayName, ...(capability.providerAliases ?? [])]
        .map(normalizeConnectorHint)
        .includes(normalized)
    )?.backendKey ?? ''
  );
}

export function connectorProviderHintForTool(
  tool: ToolDefinition,
  connectorCapabilities: Record<string, ConnectorCapabilityDefinition>
) {
  const config =
    tool.implementation?.config && typeof tool.implementation.config === 'object'
      ? (tool.implementation.config as Record<string, unknown>)
      : {};
  for (const key of ['provider', 'provider_key', 'connector', 'connector_provider']) {
    const provider = resolveConnectorProviderHint(config[key], connectorCapabilities);
    if (provider) {
      return provider;
    }
  }

  const toolSearchText = compactConnectorSearchText(
    [tool.id, tool.name, tool.display_name, tool.description].filter(Boolean).join(' ')
  );
  return (
    Object.values(connectorCapabilities).find((capability) =>
      [capability.backendKey, capability.displayName, ...(capability.providerAliases ?? [])]
        .map((value) => compactConnectorSearchText(String(value)))
        .some((value) => value && toolSearchText.includes(value))
    )?.backendKey ?? ''
  );
}

export function connectorCredentialMetadataValue(
  credential: CredentialDefinition | null,
  key: string
) {
  if (!credential) {
    return '';
  }

  const metadata = credential.metadata ?? {};
  const candidateKeys = new Set([
    key,
    key.startsWith('default_') ? key.slice('default_'.length) : `default_${key}`,
  ]);

  for (const candidateKey of candidateKeys) {
    const value = metadata[candidateKey];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }
  }

  return '';
}

export function connectorCredentialTargetScopeDefaults(
  credential: CredentialDefinition | null,
  targetScopeFields: ConnectorMetadataRequirementDefinition[]
) {
  return targetScopeFields.reduce<Record<string, string>>((defaults, field) => {
    const value = connectorCredentialMetadataValue(credential, field.key);
    if (value) {
      defaults[field.key] = value;
    }
    return defaults;
  }, {});
}

export function connectorCredentialPurposeDefault(credential: CredentialDefinition | null) {
  return (
    connectorCredentialMetadataValue(credential, 'purpose') ||
    connectorCredentialMetadataValue(credential, 'connector_purpose')
  );
}

export function toolHasConnectorSignal(tool: ToolDefinition) {
  const tags = (tool.tags ?? []).map((tag) => tag.toLowerCase());
  if (tags.some((tag) => ['connector', 'integration'].includes(tag))) {
    return true;
  }
  const config =
    tool.implementation?.config && typeof tool.implementation.config === 'object'
      ? (tool.implementation.config as Record<string, unknown>)
      : {};
  return ['provider', 'provider_key', 'connector', 'connector_provider'].some(
    (key) => typeof config[key] === 'string' && Boolean((config[key] as string).trim())
  );
}

export function integrationSetupHrefForProvider(providerKey: string) {
  return integrationConnectorHrefForProviderKey(providerKey);
}
