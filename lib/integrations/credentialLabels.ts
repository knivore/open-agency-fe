import type { CredentialDefinition } from '@/types/integrations';

const CONNECTOR_IDENTITY_KEYS = [
  'workspace_id',
  'workspace_name',
  'tenant_id',
  'team_id',
  'channel_id',
  'default_channel_id',
  'guild_id',
  'default_guild_id',
  'bot_user_id',
  'bot_username',
  'phone_number_id',
] as const;

const CREDENTIAL_INSTANCE_LABEL_KEYS = [
  ...CONNECTOR_IDENTITY_KEYS,
  'display_phone_number',
  'mailbox',
  'owner',
  'repo',
  'bucket',
  'region',
  'folder_id',
] as const;

const CREDENTIAL_IDENTITY_KEYS = [
  ...CONNECTOR_IDENTITY_KEYS,
  'business_account_id',
  'display_phone_number',
  'mailbox',
  'site_id',
  'project_key',
  'space_key',
  'base_id',
  'owner',
  'repo',
  'installation_id',
  'namespace',
  'project_id',
  'organization_slug',
  'project_slug',
  'service_id',
  'bucket',
  'region',
  'prefix',
  'drive_id',
  'folder_id',
] as const;

// Only show the identity fields allowed for this surface. Credentials may contain other metadata.
function describeCredential(
  credential: CredentialDefinition,
  keys: readonly string[],
  limit: number
) {
  const metadata = credential.metadata ?? {};
  const parts = keys.flatMap((key) => {
    const value = metadata[key];
    if (typeof value === 'string' && value.trim()) {
      return [`${key}: ${value.trim()}`];
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      return [`${key}: ${String(value)}`];
    }
    return [];
  });

  return parts.slice(0, limit).join(' | ');
}

export function credentialIdentitySummary(credential: CredentialDefinition) {
  return describeCredential(credential, CREDENTIAL_IDENTITY_KEYS, 4);
}

export function credentialInstanceLabel(credential: CredentialDefinition) {
  const summary = describeCredential(credential, CREDENTIAL_INSTANCE_LABEL_KEYS, 3);
  return summary ? `${credential.name} (${summary})` : credential.name;
}
