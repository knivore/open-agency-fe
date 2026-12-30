import type {
  ConnectorCapabilityDefinition,
  IntegrationProvider,
  PlannedIntegrationState,
} from '@/types/integrations';
import { FALLBACK_CONNECTOR_METADATA } from './catalog';

export function capabilitySurfaceLabel(
  surface?: ConnectorCapabilityDefinition['capabilitySurface']
) {
  return surface === 'module' ? 'Module surface' : 'Connector surface';
}

export function mergeMetadataRequirements(
  ...groups: Array<ConnectorCapabilityDefinition['requiredMetadata']>
) {
  const seen = new Set<string>();
  return groups
    .flatMap((group) => group ?? [])
    .filter((requirement) => {
      if (seen.has(requirement.key)) {
        return false;
      }
      seen.add(requirement.key);
      return true;
    });
}

export function fallbackConnectorCapability(
  provider: IntegrationProvider,
  planned?: PlannedIntegrationState
): ConnectorCapabilityDefinition {
  return (
    FALLBACK_CONNECTOR_METADATA[planned?.backendKey ?? ''] ?? {
      backendKey: planned?.backendKey ?? '',
      displayName: provider.name,
      authModel: planned?.authModel ?? '',
      providerAliases: planned?.providerAliases ?? [],
      healthSupported: false,
      requiredMetadata: [],
      instanceIdentityMetadata: [],
      supportedSecretRefSchemes: ['onecli://', 'env://', 'env:'],
    }
  );
}
