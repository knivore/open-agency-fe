import { useState } from 'react';
import { toast } from 'sonner';
import type { ModelProviderDefinition } from '@/types/integrations';
import type { BehaviorTuningProfile } from '@/types/agents';
import { modelProvidersApi, modelProfilesApi } from '@/lib/api/backend/models';
import { FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  type ProviderEditFormState,
  providerFamilyFromProvider,
  providerPresetForFamily,
  type ProviderFamily,
  PROVIDER_PRESETS,
  OPENAI_CODEX_REDIRECT_URI,
} from './providerPresets';
import {
  toProviderEditFormState,
  providerPatchFromForm,
  oauthProfilesForProvider,
  defaultOAuthProfileId,
  oauthStatusLabel,
  llmCardTone,
  shouldWarnAboutDockerOllamaBaseUrl,
  hasOAuthToken,
  oauthAccountId,
} from './providerSettings';
import { ModelSettingsCard } from './ModelSettingsCard';
import { Badge } from '../../library/shadcn/badge';
import { Input } from '../../library/shadcn/input';
import { Textarea } from '../../library/shadcn/textarea';
import { Button } from '../../library/shadcn/button';
import { OAuthDialog } from './OAuthDialog';

export function ProviderConnectionCard({
  provider,
  linkedProfiles,
  onRefresh,
}: {
  provider: ModelProviderDefinition;
  linkedProfiles: BehaviorTuningProfile[];
  onRefresh: () => Promise<void>;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<ProviderEditFormState>(() => toProviderEditFormState(provider));
  const [isPending, setIsPending] = useState(false);

  const reset = () => {
    setForm(toProviderEditFormState(provider));
    setError(null);
  };

  const handleSave = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      const patch = providerPatchFromForm(provider, form);
      const nextBaseUrl = form.baseUrl.trim() || null;
      const nextApiKey = form.apiKey.trim() || null;
      await modelProvidersApi.updateProvider(provider.id, patch);
      await Promise.all(
        linkedProfiles.map((profile) =>
          modelProfilesApi.updateProfile(profile.id, {
            base_url: nextBaseUrl,
            api_key_ref: nextApiKey,
          })
        )
      );
      await onRefresh();
      toast.success('LLM connection updated.', { position: 'top-right' });
      setIsEditing(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to update LLM connection.');
    } finally {
      setIsPending(false);
    }
  };

  const family = providerFamilyFromProvider(provider);
  const baseUrl = provider.endpoint?.base_url;
  const hasApiKey = Boolean(provider.config?.api_key);
  const providerRequiresOAuth = Boolean(providerPresetForFamily(family).requiresOAuth);
  const oauthProfiles = oauthProfilesForProvider(provider);
  const defaultProfileId = defaultOAuthProfileId(provider);
  const defaultOAuthStatus = oauthStatusLabel(provider, defaultProfileId);
  const tone = llmCardTone(family);

  return (
    <ModelSettingsCard
      isEditing={isEditing}
      tone={tone}
      title={provider.name}
      description={provider.description || `${providerPresetForFamily(family).label} connection`}
      badge={provider.provider_type}
    >
      {isEditing ? (
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-slate-950/60">
          <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2">
            <FormField label="Provider family" htmlFor={`${provider.id}-connection-family`}>
              <NativeSelect
                id={`${provider.id}-connection-family`}
                value={form.family}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    family: event.target.value as ProviderFamily,
                  }))
                }
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {Object.entries(PROVIDER_PRESETS).map(([familyKey, preset]) => (
                  <option key={familyKey} value={familyKey}>
                    {preset.label}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Connection name" htmlFor={`${provider.id}-connection-name`}>
              <Input
                id={`${provider.id}-connection-name`}
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                disabled={isPending}
              />
            </FormField>
          </FormFieldGroup>
          <FormField label="Description" htmlFor={`${provider.id}-connection-description`}>
            <Textarea
              id={`${provider.id}-connection-description`}
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({ ...current, description: event.target.value }))
              }
              disabled={isPending}
            />
          </FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <FormField
              label="Connection ID"
              htmlFor={`${provider.id}-connection-id`}
              description="IDs stay fixed because model presets reference this connection."
            >
              <Input id={`${provider.id}-connection-id`} value={form.providerId} disabled />
            </FormField>
            <FormField label="Base URL" htmlFor={`${provider.id}-connection-base-url`}>
              <Input
                aria-describedby={`${provider.id}-connection-base-url` + '-hint'}
                id={`${provider.id}-connection-base-url`}
                value={form.baseUrl}
                onChange={(event) =>
                  setForm((current) => ({ ...current, baseUrl: event.target.value }))
                }
                disabled={isPending}
              />
              <div id={`${provider.id}-connection-base-url` + '-hint'}>
                {shouldWarnAboutDockerOllamaBaseUrl(form.family, form.baseUrl) ? (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    localhost usually points at the backend container itself. For Dockerized local
                    backends, prefer http://host.docker.internal:11434.
                  </p>
                ) : null}
              </div>
            </FormField>
          </div>
          <FormField label="API key" htmlFor={`${provider.id}-connection-api-key`}>
            <Input
              id={`${provider.id}-connection-api-key`}
              type="password"
              value={form.apiKey}
              onChange={(event) =>
                setForm((current) => ({ ...current, apiKey: event.target.value }))
              }
              disabled={isPending}
              placeholder={
                providerPresetForFamily(form.family).requiresApiKey
                  ? 'Required for this provider'
                  : 'Optional'
              }
            />
          </FormField>
          {providerPresetForFamily(form.family).requiresOAuth && (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                <FormField label="Client ID" htmlFor={`${provider.id}-connection-client-id`}>
                  <Input
                    id={`${provider.id}-connection-client-id`}
                    value={form.clientId}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, clientId: event.target.value }))
                    }
                    disabled={isPending}
                    placeholder="OAuth Client ID"
                  />
                </FormField>
                {form.family === 'azure_openai' && (
                  <FormField label="Tenant ID" htmlFor={`${provider.id}-connection-tenant-id`}>
                    <Input
                      id={`${provider.id}-connection-tenant-id`}
                      value={form.tenantId}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, tenantId: event.target.value }))
                      }
                      disabled={isPending}
                      placeholder="Azure Tenant ID"
                    />
                  </FormField>
                )}
              </div>
              <FormField label="Redirect URI" htmlFor={`${provider.id}-connection-redirect-uri`}>
                <Input
                  id={`${provider.id}-connection-redirect-uri`}
                  value={form.redirectUri}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, redirectUri: event.target.value }))
                  }
                  disabled={isPending}
                  placeholder={`e.g. ${OPENAI_CODEX_REDIRECT_URI}`}
                />
              </FormField>
              <FormField
                label="Default OAuth profile"
                htmlFor={`${provider.id}-connection-auth-profile`}
              >
                <Input
                  id={`${provider.id}-connection-auth-profile`}
                  value={form.authProfileId}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, authProfileId: event.target.value }))
                  }
                  disabled={isPending}
                  placeholder="default"
                />
              </FormField>
            </>
          )}
          <p className="text-xs text-neutral-500 dark:text-slate-400">
            Saving this connection also refreshes endpoint and credential references on{' '}
            {linkedProfiles.length} linked model preset{linkedProfiles.length === 1 ? '' : 's'}.
          </p>
          {error ? <p className="text-xs text-red-600">{error}</p> : null}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="default"
              disabled={isPending || !form.name.trim()}
              onClick={handleSave}
            >
              {isPending ? 'Saving...' : 'Save connection'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => {
                reset();
                setIsEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 px-5 py-4 sm:grid-cols-2 min-[87.5rem]:grid-cols-[minmax(12rem,1.1fr)_minmax(15rem,1.5fr)_minmax(12rem,1fr)_auto] min-[87.5rem]:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-neutral-950 dark:text-slate-50">{provider.name}</p>
              <Badge variant="outline" className={tone.badge}>
                {provider.provider_type}
              </Badge>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-neutral-500 dark:text-slate-400">
              {provider.description || `${providerPresetForFamily(family).label} connection`}
            </p>
          </div>

          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400 min-[87.5rem]:hidden">
              Endpoint
            </p>
            <p className="mt-1 truncate text-sm font-medium text-neutral-800 dark:text-slate-100 min-[87.5rem]:mt-0">
              {baseUrl || 'Not set'}
            </p>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge variant="outline">
              {linkedProfiles.length} preset{linkedProfiles.length === 1 ? '' : 's'}
            </Badge>
            {providerRequiresOAuth ? (
              hasOAuthToken(provider, defaultProfileId) ? (
                <Badge variant="successful">OAuth {defaultOAuthStatus}</Badge>
              ) : (
                <Badge variant="destructive">OAuth required</Badge>
              )
            ) : hasApiKey ? (
              <Badge variant="successful">API key set</Badge>
            ) : (
              <Badge variant="secondary">No API key</Badge>
            )}
            {!baseUrl ? <Badge variant="secondary">No base URL</Badge> : null}
          </div>

          <div className="flex flex-wrap gap-2 min-[87.5rem]:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                reset();
                setIsEditing(true);
              }}
            >
              Edit connection
            </Button>
            {providerRequiresOAuth && <OAuthDialog provider={provider} onComplete={onRefresh} />}
          </div>

          {providerRequiresOAuth ? (
            <div className="border-t border-neutral-200 pt-3 sm:col-span-2 min-[87.5rem]:col-span-4 dark:border-white/10">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                OAuth profiles
              </p>
              {oauthProfiles.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {oauthProfiles.map((profile) => {
                    const accountId = oauthAccountId(provider, profile.id);
                    return (
                      <div key={profile.id} className="flex min-w-0 flex-wrap items-center gap-2">
                        <Badge variant={profile.id === defaultProfileId ? 'default' : 'outline'}>
                          {profile.id}
                        </Badge>
                        <Badge variant="outline">{oauthStatusLabel(provider, profile.id)}</Badge>
                        {accountId ? (
                          <span className="truncate text-xs text-neutral-500 dark:text-slate-400">
                            Account {accountId}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
                  No OAuth account linked.
                </p>
              )}
            </div>
          ) : null}
          {error ? (
            <p className="text-xs text-red-600 sm:col-span-2 min-[87.5rem]:col-span-4">{error}</p>
          ) : null}
        </div>
      )}
    </ModelSettingsCard>
  );
}
