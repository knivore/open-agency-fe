import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { BrainCog, Sparkles, RefreshCw } from 'lucide-react';
import type { ModelProviderDefinition } from '@/types/integrations';
import {
  type ProviderAuthorizeResponse,
  modelProvidersApi,
  modelProfilesApi,
} from '@/lib/api/backend/models';
import { AppDialog } from '@/components/app-shell/AppOverlay';
import {
  FormSection,
  FormFieldGroup,
  FormField,
  FieldFeedback,
} from '@/components/app-shell/FormSection';
import {
  type ProviderModelOptionsById,
  defaultCreateLlmModelState,
  providerPatchFromForm,
  modelOptionsForProvider,
  modelHintForProvider,
} from './providerSettings';
import { type CreateLlmModelState, slugify, providerPresetForFamily } from './providerPresets';
import { type ModelField, ModelConnectionFields } from './ModelConnectionFields';
import { hasRuntimeTuningErrors, ModelSettingsFields } from './ModelSettingsFields';
import { profileConnection, profilePayload } from '../modelProfileForm';
import { completeProviderAuthorization, useOAuthRedirect } from './providerAuthorization';
import { Button } from '../../library/shadcn/button';
import { DialogClose } from '../../library/shadcn/dialog';
import { Input } from '../../library/shadcn/input';
import { ModelSelector } from './ModelSelector';
import { Textarea } from '../../library/shadcn/textarea';

export function CreateLlmModelDialog({
  providers,
  modelOptionsByProvider,
  onRefresh,
}: {
  providers: ModelProviderDefinition[];
  modelOptionsByProvider: ProviderModelOptionsById;
  onRefresh: () => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [state, setState] = useState<CreateLlmModelState>(() =>
    defaultCreateLlmModelState(providers)
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [touched, setTouched] = useState<Set<ModelField>>(new Set());

  // OAuth specific state
  const [oauthStep, setOauthStep] = useState<'idle' | 'waiting' | 'manual'>('idle');
  const [oauthData, setOauthData] = useState<ProviderAuthorizeResponse | null>(null);
  const [completionInput, setCompletionInput] = useState('');
  const [createdProviderId, setCreatedProviderId] = useState<string | null>(null);
  const formIsDirty =
    JSON.stringify(state) !== JSON.stringify(defaultCreateLlmModelState(providers)) ||
    oauthStep !== 'idle' ||
    Boolean(completionInput);

  const reset = useCallback(() => {
    setState(defaultCreateLlmModelState(providers));
    setError(null);
    setOauthStep('idle');
    setOauthData(null);
    setCompletionInput('');
    setCreatedProviderId(null);
    setTouched(new Set());
  }, [providers]);

  const handleCreate = async () => {
    if (isPending) return;
    if (hasRuntimeTuningErrors(state)) {
      setError('Fix the runtime tuning values before adding this model.');
      return;
    }
    setError(null);
    setIsPending(true);
    try {
      let connection = profileConnection(providers, state.selectedProviderId);

      if (state.mode === 'new') {
        const providerPayload = providerPatchFromForm({}, state.provider);
        const providerId = state.provider.providerId.trim() || slugify(state.provider.name);
        connection = {
          providerId,
          baseUrl: state.provider.baseUrl.trim() || null,
          apiKey: state.provider.apiKey.trim() || null,
        };
        const newProvider = await modelProvidersApi.createProvider({
          id: providerId,
          ...providerPayload,
        });

        const preset = providerPresetForFamily(state.provider.family);
        if (preset.requiresOAuth) {
          const authProfileId = state.provider.authProfileId?.trim() || 'default';
          const res = await modelProvidersApi.authorizeProvider(newProvider.id, {
            clientId: state.provider.clientId,
            authProfileId,
          });
          setOauthData(res);
          setCreatedProviderId(newProvider.id);
          window.open(res.auth_url, '_blank');
          setOauthStep('waiting');
          toast.info(
            'OAuth flow started in a new tab. Please complete authorization to finish model creation.',
            {
              duration: 10000,
            }
          );
          return; // Stop here, wait for OAuth
        }
      }

      await modelProfilesApi.createProfile(profilePayload(state, connection));
      await onRefresh();
      toast.success('Model added.', { position: 'top-right' });
      reset();
      setIsOpen(false);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Failed to add model.');
    } finally {
      setIsPending(false);
    }
  };

  const completeOAuthAndCreateModel = useCallback(
    async (input: string) => {
      if (isPending) return;
      if (!oauthData || !createdProviderId) return;
      const trimmedInput = input.trim();
      if (!trimmedInput) return;
      setError(null);
      setIsPending(true);
      try {
        const oauthProfileId =
          oauthData.auth_profile_id || state.provider.authProfileId || 'default';
        await completeProviderAuthorization(
          createdProviderId,
          oauthData,
          trimmedInput,
          oauthProfileId
        );
        const preset = providerPresetForFamily(state.provider.family);
        const modelState = {
          ...state,
          // OAuth fills in the profile metadata after the model picker has been used. Keep that
          // explicit selection; the preset's latest model is only a no-selection fallback.
          model: state.model.trim() || preset.modelOptions[0]?.id || preset.modelHint,
        };
        await modelProfilesApi.createProfile(
          profilePayload(
            {
              ...modelState,
              ...preset.defaultProfile,
              oauthProfileId,
            },
            {
              providerId: createdProviderId,
              baseUrl: state.provider.baseUrl.trim() || null,
              apiKey: null,
            }
          )
        );

        await onRefresh();
        toast.success('OAuth successful and model created!');
        reset();
        setIsOpen(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to complete OAuth and create model');
      } finally {
        setIsPending(false);
      }
    },
    [createdProviderId, oauthData, onRefresh, reset, isPending, state]
  );

  useOAuthRedirect(
    isOpen && oauthStep === 'waiting',
    oauthData,
    setCompletionInput,
    completeOAuthAndCreateModel
  );

  const handleOAuthComplete = () => {
    completeOAuthAndCreateModel(completionInput);
  };

  const selectedPreset = providerPresetForFamily(state.provider.family);

  const selectedExistingModelOptions = modelOptionsForProvider(
    providers,
    state.selectedProviderId,
    modelOptionsByProvider
  );
  const newCodex = state.mode === 'new' && state.provider.family === 'openai_codex';
  const codexCatalog = useQuery({
    queryKey: ['codexCliModels'],
    queryFn: () => modelProvidersApi.listCodexCliModels(),
    enabled: isOpen && newCodex,
    retry: false,
    gcTime: 0,
  });
  const newProviderModelOptions = newCodex
    ? (codexCatalog.data?.models ?? [])
    : selectedPreset.modelOptions;
  const primaryProviderId =
    state.mode === 'existing' ? state.selectedProviderId : state.provider.providerId;
  const canCreate =
    (selectedPreset.requiresOAuth ? true : state.name.trim()) &&
    state.model.trim() &&
    (state.mode === 'existing'
      ? state.selectedProviderId
      : state.provider.name.trim() &&
        state.provider.providerId.trim() &&
        (!selectedPreset.requiresApiKey || state.provider.apiKey.trim())) &&
    !hasRuntimeTuningErrors(state);
  const markTouched = (field: ModelField) => setTouched((current) => new Set(current).add(field));
  const profileNameError =
    !selectedPreset.requiresOAuth && touched.has('name') && !state.name.trim()
      ? 'Enter a preset name.'
      : null;
  const modelError = touched.has('model') && !state.model.trim() ? 'Choose a model.' : null;

  return (
    <>
      <Button type="button" variant="default" onClick={() => setIsOpen(true)}>
        Add Model
      </Button>
      <AppDialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open && !isPending) {
            reset();
          }
        }}
        dirty={formIsDirty}
        busy={isPending}
        onDiscard={reset}
        size="lg"
        icon={<BrainCog className="size-4" aria-hidden="true" />}
        title="Add model"
        description="Create a selectable model preset and connect it to an existing or new provider."
        bodyClassName="flex flex-col gap-5"
        footer={
          <>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Cancel
              </Button>
            </DialogClose>
            {oauthStep === 'idle' ? (
              <Button
                type="button"
                variant="brand"
                disabled={isPending || !canCreate}
                onClick={handleCreate}
              >
                {isPending
                  ? 'Creating...'
                  : selectedPreset.requiresOAuth
                    ? 'Authorize & Add'
                    : 'Add model'}
              </Button>
            ) : null}
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <ModelConnectionFields
            state={state}
            setState={setState}
            providers={providers}
            modelOptionsByProvider={modelOptionsByProvider}
            touched={touched}
            markTouched={markTouched}
            isPending={isPending}
            setError={setError}
          />
          {oauthStep === 'idle' ? (
            <>
              <FormSection
                title="Model preset"
                description="Name the reusable preset and choose the model agents will call."
                icon={<Sparkles className="size-4" aria-hidden="true" />}
                contentClassName="flex flex-col gap-4"
              >
                <FormFieldGroup columns={2}>
                  <FormField
                    label="Preset name"
                    htmlFor="llm-profile-name"
                    description={
                      selectedPreset.requiresOAuth
                        ? 'Filled from the provider preset after OAuth completes.'
                        : 'Use a name that explains the model’s intended role.'
                    }
                    error={profileNameError}
                    required={!selectedPreset.requiresOAuth}
                    optional={selectedPreset.requiresOAuth}
                  >
                    <Input
                      id="llm-profile-name"
                      required={!selectedPreset.requiresOAuth}
                      value={state.name}
                      onChange={(event) =>
                        setState((current) => ({ ...current, name: event.target.value }))
                      }
                      onBlur={() => markTouched('name')}
                      disabled={isPending}
                      aria-invalid={Boolean(profileNameError)}
                      aria-describedby="llm-profile-name-feedback"
                      placeholder={selectedPreset.requiresOAuth ? '(Auto-filled after OAuth)' : ''}
                    />
                  </FormField>
                  <ModelSelector
                    key={`${state.mode}-${state.mode === 'new' ? state.provider.family : state.selectedProviderId}`}
                    id="llm-model"
                    value={state.model}
                    onChange={(model) => setState((current) => ({ ...current, model }))}
                    options={
                      state.mode === 'new' ? newProviderModelOptions : selectedExistingModelOptions
                    }
                    placeholder={
                      state.mode === 'new'
                        ? selectedPreset.modelHint
                        : modelHintForProvider(providers, state.selectedProviderId)
                    }
                    disabled={isPending}
                    error={modelError}
                    required
                    onBlur={() => markTouched('model')}
                  />
                  {newCodex && (codexCatalog.isLoading || !newProviderModelOptions.length) && (
                    <p className="text-xs text-(--agency-shell-muted)" role="status">
                      {codexCatalog.isLoading
                        ? 'Checking available Codex models…'
                        : 'No Codex models verified. Check the backend sign-in or enter a model ID.'}
                    </p>
                  )}
                </FormFieldGroup>
                <FormField
                  label="Description"
                  htmlFor="llm-profile-description"
                  description="Explain when agents and workflows should choose this preset."
                  optional
                >
                  <Textarea
                    id="llm-profile-description"
                    value={state.description}
                    onChange={(event) =>
                      setState((current) => ({
                        ...current,
                        description: event.target.value,
                      }))
                    }
                    disabled={isPending}
                    aria-describedby="llm-profile-description-feedback"
                    placeholder={selectedPreset.requiresOAuth ? '(Auto-filled after OAuth)' : ''}
                  />
                </FormField>
              </FormSection>
              <FormSection
                title="Runtime and fallback"
                description="Tune generation, capabilities, and recovery only when the defaults are not enough."
                advanced
                advancedLabel="Show runtime settings"
                contentClassName="flex flex-col gap-4"
              >
                <ModelSettingsFields
                  idPrefix="llm"
                  form={state}
                  providers={providers}
                  primaryProviderId={primaryProviderId}
                  modelOptionsByProvider={modelOptionsByProvider}
                  disabled={isPending}
                  onChange={(patch) => setState((current) => ({ ...current, ...patch }))}
                />
              </FormSection>
            </>
          ) : (
            <FormSection
              title="OAuth authorization in progress"
              description="Complete authorization in the opened tab. Paste the redirect value only if the flow does not return automatically."
              icon={<RefreshCw className="size-4" aria-hidden="true" />}
              contentClassName="flex flex-col gap-4"
            >
              <FormField
                label="Redirect URL or authorization code"
                htmlFor="oauth-manual-code"
                description="The full redirect URL is preferred; a raw code is also accepted."
                required
              >
                <Input
                  id="oauth-manual-code"
                  required
                  value={completionInput}
                  onChange={(e) => setCompletionInput(e.target.value)}
                  placeholder="Paste redirect URL or code"
                  aria-describedby="oauth-manual-code-feedback"
                />
              </FormField>
              <div className="flex gap-2">
                <Button
                  onClick={handleOAuthComplete}
                  disabled={isPending || !completionInput.trim()}
                  variant="brand"
                >
                  {isPending ? 'Completing...' : 'Complete & Create Model'}
                </Button>
                <Button variant="outline" onClick={() => setOauthStep('idle')} disabled={isPending}>
                  Cancel
                </Button>
              </div>
            </FormSection>
          )}
          <FieldFeedback error={error} />
        </div>
      </AppDialog>
    </>
  );
}
