import { credentialInstanceLabel } from '@/lib/integrations/credentialLabels';
import { useState, useMemo } from 'react';
import Link from 'next/link';
import type { ConnectorBindingDefinition } from '@/types/tools';
import type { CredentialDefinition, ConnectorCapabilityDefinition } from '@/types/integrations';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  integrationSetupHrefForProvider,
  connectorCredentialPurposeDefault,
  connectorCredentialTargetScopeDefaults,
  connectorRequirementLabel,
  connectorCredentialMetadataValue,
} from './connectorBindings';
import { Input } from '../../library/shadcn/input';
import { Textarea } from '../../library/shadcn/textarea';

export function ConnectorBindingFields({
  binding,
  defaultProvider,
  connectorCredentials,
  connectorCapabilities,
  isEditing,
  purposePlaceholder,
}: {
  binding: ConnectorBindingDefinition | null;
  defaultProvider?: string;
  connectorCredentials: CredentialDefinition[];
  connectorCapabilities: Record<string, ConnectorCapabilityDefinition>;
  isEditing: boolean;
  purposePlaceholder: string;
}) {
  const [draftProvider, setDraftProvider] = useState(binding?.provider ?? defaultProvider ?? '');
  const [draftCredentialId, setDraftCredentialId] = useState(binding?.credential_id ?? '');

  const selectedProvider = binding?.provider ?? draftProvider ?? '';
  const selectedCapability = selectedProvider ? connectorCapabilities[selectedProvider] : null;
  const selectedProviderName = selectedCapability?.displayName ?? selectedProvider;
  const providerCredentials = useMemo(
    () =>
      connectorCredentials.filter((credential) =>
        selectedProvider ? credential.provider === selectedProvider : false
      ),
    [connectorCredentials, selectedProvider]
  );
  const providerCredentialIds = useMemo(
    () => providerCredentials.map((credential) => credential.id),
    [providerCredentials]
  );
  const preferredCredentialId =
    binding?.credential_id ??
    (providerCredentialIds.length === 1 && !draftCredentialId
      ? providerCredentialIds[0]
      : providerCredentialIds.includes(draftCredentialId)
        ? draftCredentialId
        : '');

  const selectedCredential =
    providerCredentials.find((credential) => credential.id === preferredCredentialId) ?? null;
  const setupHref = selectedProvider ? integrationSetupHrefForProvider(selectedProvider) : null;
  const targetScopeFields = selectedProvider
    ? (connectorCapabilities[selectedProvider]?.targetScopeMetadata ?? [])
    : [];
  const credentialPurposeDefault = selectedCredential
    ? connectorCredentialPurposeDefault(selectedCredential)
    : '';
  const targetScopeDefaults = binding?.target_scope
    ? (binding.target_scope as Record<string, unknown>)
    : connectorCredentialTargetScopeDefaults(selectedCredential, targetScopeFields);

  return (
    <>
      <div className="grid gap-2 md:grid-cols-2">
        <div className="space-y-1">
          <span className="text-xs font-medium text-neutral-500">Provider</span>
          {binding?.provider || defaultProvider ? (
            <>
              <Input aria-label="Provider" value={selectedProviderName} readOnly />
              <Input type="hidden" name="provider" value={selectedProvider} />
            </>
          ) : (
            <NativeSelect
              aria-label="Provider"
              name="provider"
              value={draftProvider}
              disabled={!isEditing}
              className="h-10 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm text-neutral-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:bg-neutral-100 disabled:text-neutral-500"
              onChange={(event) => setDraftProvider(event.target.value)}
            >
              <option value="">Select provider</option>
              {Object.values(connectorCapabilities)
                .slice()
                .sort((left, right) =>
                  (left.displayName ?? left.backendKey).localeCompare(
                    right.displayName ?? right.backendKey
                  )
                )
                .map((capability) => (
                  <option key={capability.backendKey} value={capability.backendKey}>
                    {capability.displayName ?? capability.backendKey}
                  </option>
                ))}
            </NativeSelect>
          )}
        </div>
        <label className="space-y-1">
          <span className="text-xs font-medium text-neutral-500">Credential</span>
          <NativeSelect
            name="credential_id"
            value={preferredCredentialId}
            required
            disabled={!isEditing || !selectedProvider || providerCredentials.length === 0}
            className="h-10 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm text-neutral-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:bg-neutral-100 disabled:text-neutral-500"
            onChange={(event) => setDraftCredentialId(event.target.value)}
          >
            <option value="">
              {providerCredentials.length > 0
                ? `Select ${selectedProviderName} credential`
                : `No ${selectedProviderName} credentials available`}
            </option>
            {providerCredentials.map((credential) => (
              <option key={credential.id} value={credential.id}>
                {credentialInstanceLabel(credential)}
              </option>
            ))}
          </NativeSelect>
          {providerCredentials.length === 0 && setupHref ? (
            <span className="flex flex-wrap items-center gap-2 text-xs text-amber-700">
              <span>No {selectedProviderName} credentials are saved yet.</span>
              <Link
                href={setupHref}
                className="inline-flex h-8 items-center justify-center rounded-md border border-amber-200 bg-white px-3 text-xs font-medium text-amber-800 shadow-sm hover:bg-amber-100"
              >
                Set up {selectedProviderName}
              </Link>
            </span>
          ) : null}
        </label>
      </div>
      <label className="space-y-1">
        <span className="text-xs font-medium text-neutral-500">Purpose</span>
        <Input
          key={`purpose-${preferredCredentialId || 'none'}`}
          name="purpose"
          defaultValue={binding?.purpose ?? credentialPurposeDefault}
          disabled={!isEditing}
          readOnly={Boolean(credentialPurposeDefault)}
          placeholder={purposePlaceholder}
        />
      </label>
      {targetScopeFields.length > 0 ? (
        <div
          key={`${selectedProvider || 'provider'}-${preferredCredentialId || 'credential'}-target-scope`}
          className="grid gap-2 md:grid-cols-2"
        >
          {targetScopeFields.map((field) => (
            <label key={field.key} className="space-y-1">
              <span className="text-xs font-medium text-neutral-500">
                {connectorRequirementLabel(field)}
              </span>
              <Input
                name={`target_scope.${field.key}`}
                defaultValue={String(targetScopeDefaults[field.key] ?? '')}
                disabled={!isEditing}
                readOnly={Boolean(connectorCredentialMetadataValue(selectedCredential, field.key))}
                required={Boolean(field.required)}
                aria-label={connectorRequirementLabel(field)}
              />
              {field.description ? (
                <span className="block text-xs text-neutral-500">{field.description}</span>
              ) : null}
            </label>
          ))}
        </div>
      ) : (
        <label className="space-y-1">
          <span className="text-xs font-medium text-neutral-500">Target scope JSON</span>
          <Textarea
            name="target_scope"
            defaultValue={JSON.stringify(binding?.target_scope ?? {}, null, 2)}
            disabled={!isEditing}
            className="min-h-24 font-mono text-xs"
          />
        </label>
      )}
    </>
  );
}
