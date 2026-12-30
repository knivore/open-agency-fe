import type { Dispatch, SetStateAction } from 'react';
import { BrainCog } from 'lucide-react';
import type { ModelProviderDefinition } from '@/types/integrations';
import { FormSection, FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  type CreateLlmModelState,
  providerPresetForFamily,
  type ProviderFamily,
  defaultProviderForm,
  PROVIDER_PRESETS,
  slugify,
  OPENAI_CODEX_REDIRECT_URI,
} from './providerPresets';
import {
  type ProviderModelOptionsById,
  firstModelForProvider,
  shouldWarnAboutDockerOllamaBaseUrl,
} from './providerSettings';
import { Button } from '../../library/shadcn/button';
import { OAuthAccountField } from './ModelSelector';
import { Input } from '../../library/shadcn/input';

export type ModelField = 'provider' | 'providerName' | 'providerId' | 'apiKey' | 'name' | 'model';

export function ModelConnectionFields({
  state,
  setState,
  providers,
  modelOptionsByProvider,
  touched,
  markTouched,
  isPending,
  setError,
}: {
  state: CreateLlmModelState;
  setState: Dispatch<SetStateAction<CreateLlmModelState>>;
  providers: ModelProviderDefinition[];
  modelOptionsByProvider: ProviderModelOptionsById;
  touched: ReadonlySet<ModelField>;
  markTouched: (field: ModelField) => void;
  isPending: boolean;
  setError: (error: string | null) => void;
}) {
  const selectedPreset = providerPresetForFamily(state.provider.family);
  const selectedProvider = providers.find((provider) => provider.id === state.selectedProviderId);
  const updateProviderFamily = (family: ProviderFamily) => {
    const provider = defaultProviderForm(family);
    setState((current) => ({
      ...current,
      provider,
      model:
        providerPresetForFamily(family).modelOptions[0]?.id ??
        providerPresetForFamily(family).modelHint,
    }));
    setError(null);
  };

  const updateSelectedProvider = (providerId: string) => {
    setState((current) => ({
      ...current,
      selectedProviderId: providerId,
      model: providerId ? firstModelForProvider(providers, providerId, modelOptionsByProvider) : '',
      oauthProfileId: '',
    }));
  };

  const selectedProviderError =
    state.mode === 'existing' && touched.has('provider') && !state.selectedProviderId
      ? 'Choose an existing connection.'
      : null;
  const providerNameError =
    state.mode === 'new' && touched.has('providerName') && !state.provider.name.trim()
      ? 'Enter a connection name.'
      : null;
  const providerIdError =
    state.mode === 'new' && touched.has('providerId') && !state.provider.providerId.trim()
      ? 'Enter a stable connection ID.'
      : null;
  const apiKeyError =
    state.mode === 'new' &&
    selectedPreset.requiresApiKey &&
    touched.has('apiKey') &&
    !state.provider.apiKey.trim()
      ? 'Enter the API key required by this provider.'
      : null;

  return (
    <FormSection
      title="Connection"
      description="Reuse a configured provider or add a new connection for this model."
      icon={<BrainCog className="size-4" aria-hidden="true" />}
      contentClassName="flex flex-col gap-4"
    >
      <div className="grid gap-2 md:grid-cols-2" role="radiogroup" aria-label="Connection source">
        <Button
          type="button"
          variant={state.mode === 'existing' ? 'brand' : 'outline'}
          disabled={isPending || providers.length === 0}
          onClick={() =>
            setState((current) => ({
              ...current,
              mode: 'existing',
              selectedProviderId: current.selectedProviderId || providers[0]?.id || '',
              model: current.selectedProviderId
                ? firstModelForProvider(
                    providers,
                    current.selectedProviderId,
                    modelOptionsByProvider
                  )
                : providers[0]
                  ? firstModelForProvider(providers, providers[0].id, modelOptionsByProvider)
                  : '',
            }))
          }
        >
          Existing connection
        </Button>
        <Button
          type="button"
          variant={state.mode === 'new' ? 'brand' : 'outline'}
          disabled={isPending}
          onClick={() =>
            setState((current) => ({
              ...current,
              mode: 'new',
              model:
                providerPresetForFamily(current.provider.family).modelOptions[0]?.id ||
                providerPresetForFamily(current.provider.family).modelHint,
            }))
          }
        >
          New connection
        </Button>
      </div>

      {state.mode === 'existing' ? (
        <FormFieldGroup columns={2}>
          <FormField
            label="LLM connection"
            htmlFor="llm-existing-provider"
            error={selectedProviderError}
            required
          >
            <NativeSelect
              id="llm-existing-provider"
              required
              value={state.selectedProviderId}
              onChange={(event) => updateSelectedProvider(event.target.value)}
              onBlur={() => markTouched('provider')}
              disabled={isPending || providers.length === 0}
              aria-invalid={Boolean(selectedProviderError)}
              aria-describedby="llm-existing-provider-feedback"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">Select a connection</option>
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <OAuthAccountField
            provider={selectedProvider}
            id="llm-existing-oauth-profile"
            value={state.oauthProfileId}
            onChange={(oauthProfileId) => setState((current) => ({ ...current, oauthProfileId }))}
            disabled={isPending}
            showHint
          />
        </FormFieldGroup>
      ) : (
        <div className="flex flex-col gap-4">
          <FormFieldGroup columns={2}>
            <FormField label="Provider family" htmlFor="llm-provider-family" required>
              <NativeSelect
                id="llm-provider-family"
                required
                value={state.provider.family}
                onChange={(event) => updateProviderFamily(event.target.value as ProviderFamily)}
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {Object.entries(PROVIDER_PRESETS).map(([family, preset]) => (
                  <option key={family} value={family}>
                    {preset.label}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField
              label="Connection name"
              htmlFor="llm-provider-name"
              error={providerNameError}
              required
            >
              <Input
                id="llm-provider-name"
                required
                value={state.provider.name}
                onChange={(event) =>
                  setState((current) => ({
                    ...current,
                    provider: {
                      ...current.provider,
                      name: event.target.value,
                      providerId: slugify(event.target.value),
                    },
                  }))
                }
                onBlur={() => markTouched('providerName')}
                disabled={isPending}
                aria-invalid={Boolean(providerNameError)}
                aria-describedby="llm-provider-name-feedback"
              />
            </FormField>
          </FormFieldGroup>
          <FormFieldGroup columns={2}>
            <FormField
              label="Connection ID"
              htmlFor="llm-provider-id"
              description="Stable identifier used by agents and workflows."
              error={providerIdError}
              required
            >
              <Input
                id="llm-provider-id"
                required
                value={state.provider.providerId}
                onChange={(event) =>
                  setState((current) => ({
                    ...current,
                    provider: { ...current.provider, providerId: event.target.value },
                  }))
                }
                onBlur={() => markTouched('providerId')}
                disabled={isPending}
                aria-invalid={Boolean(providerIdError)}
                aria-describedby="llm-provider-id-feedback"
              />
            </FormField>
            <FormField
              label="Base URL"
              htmlFor="llm-provider-base-url"
              description="Use the provider default unless you run a compatible local or proxy endpoint."
              optional
            >
              <Input
                id="llm-provider-base-url"
                value={state.provider.baseUrl}
                onChange={(event) =>
                  setState((current) => ({
                    ...current,
                    provider: { ...current.provider, baseUrl: event.target.value },
                  }))
                }
                disabled={isPending}
                aria-describedby="llm-provider-base-url-feedback"
              />
              {shouldWarnAboutDockerOllamaBaseUrl(state.provider.family, state.provider.baseUrl) ? (
                <p className="text-xs text-amber-700">
                  localhost usually points at the backend container itself. For Dockerized local
                  backends, prefer http://host.docker.internal:11434.
                </p>
              ) : null}
            </FormField>
          </FormFieldGroup>
          <FormField
            label="API key"
            htmlFor="llm-provider-api-key"
            description={
              selectedPreset.requiresApiKey
                ? 'Stored through the backend connection configuration.'
                : 'Only needed when this provider requires credential authentication.'
            }
            error={apiKeyError}
            required={selectedPreset.requiresApiKey}
            optional={!selectedPreset.requiresApiKey}
          >
            <Input
              id="llm-provider-api-key"
              type="password"
              required={selectedPreset.requiresApiKey}
              value={state.provider.apiKey}
              onChange={(event) =>
                setState((current) => ({
                  ...current,
                  provider: { ...current.provider, apiKey: event.target.value },
                }))
              }
              onBlur={() => markTouched('apiKey')}
              disabled={isPending}
              aria-invalid={Boolean(apiKeyError)}
              aria-describedby="llm-provider-api-key-feedback"
              placeholder={
                selectedPreset.requiresApiKey ? 'Required for this provider' : 'Optional'
              }
            />
          </FormField>
          {selectedPreset.requiresOAuth && (
            <FormFieldGroup columns={2}>
              <FormField label="Client ID" htmlFor="llm-provider-client-id" optional>
                <Input
                  id="llm-provider-client-id"
                  value={state.provider.clientId}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      provider: { ...current.provider, clientId: event.target.value },
                    }))
                  }
                  disabled={isPending}
                  placeholder="OAuth Client ID"
                />
              </FormField>
              {state.provider.family === 'azure_openai' && (
                <FormField label="Tenant ID" htmlFor="llm-provider-tenant-id" optional>
                  <Input
                    id="llm-provider-tenant-id"
                    value={state.provider.tenantId}
                    onChange={(event) =>
                      setState((current) => ({
                        ...current,
                        provider: { ...current.provider, tenantId: event.target.value },
                      }))
                    }
                    disabled={isPending}
                    placeholder="Azure Tenant ID"
                  />
                </FormField>
              )}
              <FormField
                label="Redirect URI"
                htmlFor="llm-provider-redirect-uri"
                description="Must match the Redirect URI registered with your Client ID."
                optional
              >
                <Input
                  id="llm-provider-redirect-uri"
                  value={state.provider.redirectUri}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      provider: { ...current.provider, redirectUri: event.target.value },
                    }))
                  }
                  disabled={isPending}
                  placeholder={`e.g. ${OPENAI_CODEX_REDIRECT_URI}`}
                  aria-describedby="llm-provider-redirect-uri-feedback"
                />
              </FormField>
              <FormField
                label="OAuth profile"
                htmlFor="llm-provider-auth-profile-id"
                description="Use a stable account alias such as default or work."
                optional
              >
                <Input
                  id="llm-provider-auth-profile-id"
                  value={state.provider.authProfileId}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      provider: { ...current.provider, authProfileId: event.target.value },
                    }))
                  }
                  disabled={isPending}
                  placeholder="default"
                  aria-describedby="llm-provider-auth-profile-id-feedback"
                />
              </FormField>
            </FormFieldGroup>
          )}
        </div>
      )}
    </FormSection>
  );
}
