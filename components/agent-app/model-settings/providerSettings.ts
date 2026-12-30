import type { ModelProviderDefinition } from '@/types/integrations';
import { isRecord } from '@/lib/utils';
import type { ModelProviderModelOption } from '@/lib/api/backend/models';
import type { BehaviorTuningProfile } from '@/types/agents';
import {
  type ProviderFamily,
  type ProviderEditFormState,
  providerFamilyFromProvider,
  OPENAI_CODEX_REDIRECT_URI,
  type CreateLlmModelState,
  defaultProviderForm,
  providerPresetForFamily,
  type ProviderFormState,
  PROVIDER_PRESETS,
} from './providerPresets';
import { toFormState, type ProfileFallbackFormTarget } from '../modelProfileForm';

export function stringFromConfig(value: unknown) {
  return typeof value === 'string' ? value : '';
}

export function shouldWarnAboutDockerOllamaBaseUrl(
  providerFamily: ProviderFamily,
  baseUrl: string
) {
  return providerFamily === 'ollama' && /localhost(?::11434)?/i.test(baseUrl);
}

export function defaultOAuthProfileId(provider: ModelProviderDefinition) {
  return stringFromConfig(provider.config?.default_oauth_profile_id) || 'default';
}

export function oauthProfilesForProvider(
  provider: ModelProviderDefinition
): Array<{ id: string; data: Record<string, unknown> }> {
  const profiles = provider.config?.auth_profiles;
  if (isRecord(profiles)) {
    return Object.entries(profiles).flatMap(([id, data]) => (isRecord(data) ? [{ id, data }] : []));
  }

  if (provider.config?.access_token || provider.config?.refresh_token) {
    return [
      { id: defaultOAuthProfileId(provider), data: provider.config as Record<string, unknown> },
    ];
  }

  return [];
}

function oauthProfileForProvider(provider: ModelProviderDefinition, profileId?: string) {
  const selectedProfileId = profileId || defaultOAuthProfileId(provider);
  return (
    oauthProfilesForProvider(provider).find((profile) => profile.id === selectedProfileId)?.data ??
    null
  );
}

export function hasOAuthToken(provider: ModelProviderDefinition, profileId?: string) {
  const profile = oauthProfileForProvider(provider, profileId);
  return Boolean(profile?.access_token || provider.config?.access_token);
}

export function oauthAccountId(provider: ModelProviderDefinition, profileId?: string) {
  const profile = oauthProfileForProvider(provider, profileId);
  return stringFromConfig(
    profile?.account_id ??
      profile?.accountId ??
      provider.config?.account_id ??
      provider.config?.accountId
  );
}

function oauthExpiresAt(provider: ModelProviderDefinition, profileId?: string) {
  const profile = oauthProfileForProvider(provider, profileId);
  const value = profile?.expires_at ?? provider.config?.expires_at;
  return typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : null;
}

export function oauthStatusLabel(provider: ModelProviderDefinition, profileId?: string) {
  if (!hasOAuthToken(provider, profileId)) {
    return 'Not linked';
  }
  const expiresAt = oauthExpiresAt(provider, profileId);
  if (expiresAt && Date.now() / 1000 > expiresAt) {
    return 'Expired';
  }
  return 'Linked';
}

export function llmCardTone(family: ProviderFamily | null) {
  switch (family) {
    case 'openai':
    case 'openai_codex':
    case 'azure_openai':
      return {
        accent: 'bg-primary-500',
        badge:
          'border-primary-200 bg-primary-50 text-primary-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200',
        card: 'border-primary-200 bg-primary-50/25 dark:border-sky-500/25 dark:bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.14),rgba(10,17,30,0.94)_58%)]',
      };
    case 'anthropic':
    case 'xai':
    case 'deepseek':
      return {
        accent: 'bg-secondary-500',
        badge:
          'border-secondary-200 bg-secondary-50 text-secondary-800 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200',
        card: 'border-secondary-200 bg-secondary-50/25 dark:border-violet-500/25 dark:bg-[radial-gradient(circle_at_top,rgba(168,85,247,0.14),rgba(10,17,30,0.94)_58%)]',
      };
    case 'google':
    case 'huggingface':
    case 'qwen':
      return {
        accent: 'bg-warning-400',
        badge:
          'border-warning-200 bg-warning-50 text-warning-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200',
        card: 'border-warning-200 bg-warning-50/30 dark:border-amber-500/25 dark:bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.13),rgba(10,17,30,0.94)_58%)]',
      };
    case 'ollama':
      return {
        accent: 'bg-success-500',
        badge:
          'border-success-200 bg-success-50 text-success-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200',
        card: 'border-success-200 bg-success-50/30 dark:border-emerald-500/25 dark:bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.13),rgba(10,17,30,0.94)_58%)]',
      };
    default:
      return {
        accent: 'bg-neutral-400',
        badge:
          'border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-white/12 dark:bg-white/8 dark:text-slate-200',
        card: 'border-neutral-200 bg-white dark:border-white/10 dark:bg-[linear-gradient(180deg,rgba(20,30,48,0.92),rgba(9,14,24,0.96))]',
      };
  }
}

export function toProviderEditFormState(provider: ModelProviderDefinition): ProviderEditFormState {
  const config = provider.config ?? {};
  const apiKey = config.api_key;
  const clientId = config.client_id;
  const tenantId = config.tenant_id;
  const redirectUri = config.redirect_uri ?? config.redirectUri;
  const authProfileId = config.default_oauth_profile_id;
  return {
    family: providerFamilyFromProvider(provider),
    name: provider.name,
    providerId: provider.id,
    baseUrl: provider.endpoint?.base_url ?? '',
    apiKey: typeof apiKey === 'string' ? apiKey : '',
    description: provider.description ?? '',
    clientId: typeof clientId === 'string' ? clientId : '',
    tenantId: typeof tenantId === 'string' ? tenantId : '',
    redirectUri:
      typeof redirectUri === 'string' && redirectUri.trim()
        ? redirectUri
        : OPENAI_CODEX_REDIRECT_URI,
    authProfileId:
      typeof authProfileId === 'string' && authProfileId.trim() ? authProfileId : 'default',
  };
}

export function defaultCreateLlmModelState(
  providers: ModelProviderDefinition[]
): CreateLlmModelState {
  const fallbackProvider = defaultProviderForm();
  const firstProvider = providers[0];
  return {
    ...toFormState(),
    mode: firstProvider ? 'existing' : 'new',
    provider: fallbackProvider,
    selectedProviderId: firstProvider?.id ?? '',
    model: firstProvider
      ? modelHintForProvider(providers, firstProvider.id)
      : providerPresetForFamily(fallbackProvider.family).modelHint,
  };
}

export function providerPatchFromForm(
  provider: ModelProviderDefinition | Partial<ModelProviderDefinition>,
  form: ProviderEditFormState | ProviderFormState
) {
  const preset = providerPresetForFamily(form.family);
  const baseUrl = form.baseUrl.trim() || null;
  const apiKey = form.apiKey.trim() || null;
  const config = {
    ...(provider.config ?? {}),
    provider_family: form.family,
    api_key: apiKey,
  };
  if (preset.requiresOAuth) {
    Object.assign(config, {
      client_id: form.clientId?.trim() || undefined,
      tenant_id: form.tenantId?.trim() || undefined,
      redirect_uri: form.redirectUri?.trim() || OPENAI_CODEX_REDIRECT_URI,
      default_oauth_profile_id: form.authProfileId?.trim() || 'default',
    });
  }
  const patch = {
    name: form.name.trim(),
    provider_type: preset.providerType,
    endpoint: baseUrl ? { ...(provider.endpoint ?? {}), base_url: baseUrl } : null,
    config,
  };
  return 'description' in form ? { ...patch, description: form.description.trim() || null } : patch;
}

export function providerNameFromId(providers: ModelProviderDefinition[], providerId: string) {
  return providers.find((provider) => provider.id === providerId)?.name ?? providerId;
}

export function modelHintForProvider(providers: ModelProviderDefinition[], providerId: string) {
  const provider = providers.find((item) => item.id === providerId);
  return provider
    ? providerPresetForFamily(providerFamilyFromProvider(provider)).modelHint
    : PROVIDER_PRESETS.openai_compatible.modelHint;
}

export const CUSTOM_MODEL_OPTION = '__custom_model__';

export type ProviderModelOptionsById = Record<string, ModelProviderModelOption[]>;

export function modelOptionsForProvider(
  providers: ModelProviderDefinition[],
  providerId: string,
  modelOptionsByProvider: ProviderModelOptionsById = {}
) {
  const selectedProvider = providers.find((provider) => provider.id === providerId);
  if (!selectedProvider) {
    return [];
  }
  const liveOptions = modelOptionsByProvider[providerId];
  if (liveOptions) return liveOptions;
  return providerPresetForFamily(providerFamilyFromProvider(selectedProvider)).modelOptions;
}

export function firstModelForProvider(
  providers: ModelProviderDefinition[],
  providerId: string,
  modelOptionsByProvider: ProviderModelOptionsById = {}
) {
  return (
    modelOptionsForProvider(providers, providerId, modelOptionsByProvider)[0]?.id ??
    modelHintForProvider(providers, providerId)
  );
}

export function defaultFallbackTarget(
  providers: ModelProviderDefinition[],
  primaryProviderId: string,
  modelOptionsByProvider: ProviderModelOptionsById = {}
): ProfileFallbackFormTarget {
  const providerId =
    providers.find((provider) => provider.id !== primaryProviderId)?.id ??
    primaryProviderId ??
    providers[0]?.id ??
    '';
  return {
    provider: providerId,
    model: providerId ? firstModelForProvider(providers, providerId, modelOptionsByProvider) : '',
  };
}

export function fallbackBadgeLabel(profile: BehaviorTuningProfile) {
  if (profile.fallbackStrategy === 'disabled') {
    return 'No backups';
  }
  if (profile.fallbackStrategy === 'manual') {
    const count = profile.fallbackModels?.length ?? 0;
    return `${count} backup${count === 1 ? '' : 's'}`;
  }
  return 'Auto backups';
}

export function fallbackStatusLabel(
  fallback: ProfileFallbackFormTarget,
  providers: ModelProviderDefinition[],
  modelOptionsByProvider: ProviderModelOptionsById = {}
) {
  const provider = providers.find((item) => item.id === fallback.provider);
  if (!provider) {
    return { label: 'Provider missing', variant: 'destructive' as const };
  }
  const preset = providerPresetForFamily(providerFamilyFromProvider(provider));
  if (preset.requiresOAuth && !hasOAuthToken(provider)) {
    return { label: 'Needs OAuth', variant: 'destructive' as const };
  }
  if (preset.requiresApiKey && !provider.config?.api_key) {
    return { label: 'Needs API key', variant: 'destructive' as const };
  }
  if (!fallback.model.trim()) {
    return { label: 'Model required', variant: 'secondary' as const };
  }
  const options = modelOptionsForProvider(providers, fallback.provider, modelOptionsByProvider);
  if (options.length === 0) {
    return { label: 'Model unverified', variant: 'secondary' as const };
  }
  if (options.some((option) => option.id === fallback.model)) {
    return { label: 'Listed model', variant: 'outline' as const };
  }
  return { label: 'Custom model', variant: 'secondary' as const };
}
