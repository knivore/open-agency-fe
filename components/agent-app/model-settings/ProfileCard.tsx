import { type Dispatch, type SetStateAction, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { ModelProviderDefinition } from '@/types/integrations';
import { FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { BehaviorTuningProfile } from '@/types/agents';
import { useDraftDiscardGuard } from '@/hooks/useUnsavedChangesGuard';
import { modelProfilesApi } from '@/lib/api/backend/models';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import InlineEditActions from '@/components/app-shell/InlineEditActions';
import {
  type ProfileFormState,
  toFormState,
  profilePayload,
  profileConnection,
  deskAccessFor,
  deskAccessLabels,
} from '../modelProfileForm';
import {
  type ProviderModelOptionsById,
  modelOptionsForProvider,
  firstModelForProvider,
  modelHintForProvider,
  llmCardTone,
  providerNameFromId,
  fallbackBadgeLabel,
} from './providerSettings';
import { Input } from '../../library/shadcn/input';
import { Textarea } from '../../library/shadcn/textarea';
import { ModelSelector, OAuthAccountField } from './ModelSelector';
import { ModelSettingsFields, hasRuntimeTuningErrors } from './ModelSettingsFields';
import { providerFamilyFromProvider } from './providerPresets';
import { ModelSettingsCard } from './ModelSettingsCard';
import { Badge } from '../../library/shadcn/badge';
import { Button } from '../../library/shadcn/button';

function ProfileFields({
  form,
  setForm,
  providers,
  modelOptionsByProvider,
  disabled,
  idPrefix,
}: {
  form: ProfileFormState;
  setForm: Dispatch<SetStateAction<ProfileFormState>>;
  providers: ModelProviderDefinition[];
  modelOptionsByProvider?: ProviderModelOptionsById;
  disabled: boolean;
  idPrefix: string;
}) {
  const selectedProvider = providers.find((provider) => provider.id === form.provider);
  const selectedModelOptions = modelOptionsForProvider(
    providers,
    form.provider,
    modelOptionsByProvider
  );

  return (
    <div className="space-y-3">
      <FormField label="Name" htmlFor={`${idPrefix}-name`}>
        <Input
          id={`${idPrefix}-name`}
          value={form.name}
          onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          disabled={disabled}
        />
      </FormField>
      <FormField label="Description" htmlFor={`${idPrefix}-description`}>
        <Textarea
          id={`${idPrefix}-description`}
          value={form.description}
          onChange={(event) =>
            setForm((current) => ({ ...current, description: event.target.value }))
          }
          disabled={disabled}
        />
      </FormField>
      <div className="grid gap-3 md:grid-cols-2">
        <FormField label="Provider" htmlFor={`${idPrefix}-provider`}>
          <NativeSelect
            id={`${idPrefix}-provider`}
            value={form.provider}
            onChange={(event) => {
              const providerId = event.target.value;
              setForm((current) => ({
                ...current,
                provider: providerId,
                model: providerId
                  ? firstModelForProvider(providers, providerId, modelOptionsByProvider)
                  : '',
                oauthProfileId: '',
              }));
            }}
            disabled={disabled || providers.length === 0}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">Select a provider</option>
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <ModelSelector
          key={form.provider}
          id={`${idPrefix}-model`}
          value={form.model}
          onChange={(model) => setForm((current) => ({ ...current, model }))}
          options={selectedModelOptions}
          placeholder={form.provider ? modelHintForProvider(providers, form.provider) : 'model-id'}
          disabled={disabled}
        />
      </div>
      <OAuthAccountField
        provider={selectedProvider}
        id={idPrefix + '-oauth-profile'}
        value={form.oauthProfileId}
        onChange={(oauthProfileId) => setForm((current) => ({ ...current, oauthProfileId }))}
        disabled={disabled}
      />
      <ModelSettingsFields
        compact
        idPrefix={idPrefix}
        form={form}
        providers={providers}
        primaryProviderId={form.provider}
        modelOptionsByProvider={modelOptionsByProvider}
        disabled={disabled}
        onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
      />
    </div>
  );
}

export function ProfileCard({
  profile,
  notListed,
  providers,
  modelOptionsByProvider,
  onRefresh,
  editDisabled = false,
  onEditingChange,
}: {
  profile: BehaviorTuningProfile;
  notListed: boolean;
  providers: ModelProviderDefinition[];
  modelOptionsByProvider: ProviderModelOptionsById;
  onRefresh: () => Promise<void>;
  editDisabled?: boolean;
  onEditingChange?: (id: string | null) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<ProfileFormState>(() => toFormState(profile));
  const [isPending, setIsPending] = useState(false);
  const router = useRouter();
  const provider = providers.find((candidate) => candidate.id === profile.provider) ?? null;
  const tone = llmCardTone(provider ? providerFamilyFromProvider(provider) : null);
  const runtimeTuningIsValid = !hasRuntimeTuningErrors(form);

  const reset = () => {
    setForm(toFormState(profile));
    setDeleteMode(false);
    setError(null);
  };

  const presetGuard = useDraftDiscardGuard({
    dirty: isEditing && JSON.stringify(form) !== JSON.stringify(toFormState(profile)),
    busy: isPending,
    onDiscard: () => {
      reset();
      setIsEditing(false);
      onEditingChange?.(null);
    },
    onNavigate: (href) => router.push(href),
  });
  const handleSave = async () => {
    if (isPending) return;
    if (!runtimeTuningIsValid) {
      setError('Fix the runtime tuning values before saving this model preset.');
      return;
    }
    setError(null);
    setIsPending(true);
    try {
      await modelProfilesApi.updateProfile(
        profile.id,
        profilePayload(form, profileConnection(providers, form.provider), profile)
      );
      await onRefresh();
      toast.success('Model preset updated.', { position: 'top-right' });
      setIsEditing(false);
      onEditingChange?.(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to update model preset.');
    } finally {
      setIsPending(false);
    }
  };

  const handleDelete = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await modelProfilesApi.deleteProfile(profile.id);
      await onRefresh();
      toast.success('Model preset deleted.', { position: 'top-right' });
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'Failed to delete model preset.'
      );
    } finally {
      setIsPending(false);
    }
  };

  return (
    <ModelSettingsCard
      isEditing={isEditing}
      tone={tone}
      title={profile.name}
      description={
        profile.description ||
        `${providerNameFromId(providers, profile.provider)} / ${profile.model}`
      }
      badge={providerNameFromId(providers, profile.provider)}
    >
      <ConfirmActionDialog
        trigger={null}
        {...presetGuard}
        title="Discard model preset changes?"
        description="Your unsaved tuning and fallback changes will be discarded."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        pending={isPending}
      />
      {isEditing ? (
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-slate-950/60">
          <ProfileFields
            form={form}
            setForm={setForm}
            providers={providers}
            modelOptionsByProvider={modelOptionsByProvider}
            disabled={isPending}
            idPrefix={profile.id}
          />
          {error ? <p className="text-xs text-red-600">{error}</p> : null}
          <InlineEditActions
            editing
            busy={isPending}
            disabled={
              !form.name.trim() || !form.provider || !form.model.trim() || !runtimeTuningIsValid
            }
            saveLabel="Save"
            onEdit={() => setIsEditing(true)}
            onSave={handleSave}
            onCancel={() =>
              presetGuard.requestLeave(() => {
                reset();
                setIsEditing(false);
                onEditingChange?.(null);
              })
            }
          />
        </div>
      ) : (
        <div className="grid gap-4 px-5 py-4 sm:grid-cols-2 min-[87.5rem]:grid-cols-[minmax(12rem,1.15fr)_minmax(13rem,1.2fr)_minmax(9rem,0.75fr)_minmax(12rem,1fr)_auto] min-[87.5rem]:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-neutral-950 dark:text-slate-50">{profile.name}</p>
              <Badge variant="outline" className={tone.badge}>
                {providerNameFromId(providers, profile.provider)}
              </Badge>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-neutral-500 dark:text-slate-400">
              {profile.description || fallbackBadgeLabel(profile)}
            </p>
          </div>

          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400 min-[87.5rem]:hidden">
              Model
            </p>
            <p className="mt-1 truncate text-sm font-medium text-neutral-800 dark:text-slate-100 min-[87.5rem]:mt-0">
              {profile.model}
            </p>
            {notListed && <Badge variant="outline">Missing from live list</Badge>}
            <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
              {fallbackBadgeLabel(profile)}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {profile.temperature !== null && profile.temperature !== undefined ? (
              <Badge variant="outline">Temp: {profile.temperature}</Badge>
            ) : null}
            {profile.maxTokens !== null && profile.maxTokens !== undefined ? (
              <Badge variant="outline">Max tokens: {profile.maxTokens}</Badge>
            ) : null}
            {profile.topP !== null && profile.topP !== undefined ? (
              <Badge variant="outline">Top p: {profile.topP}</Badge>
            ) : null}
          </div>

          <div className="flex min-h-7 flex-wrap gap-2">
            {deskAccessFor(profile) !== 'auto' && (
              <Badge variant="outline">{deskAccessLabels[deskAccessFor(profile)]}</Badge>
            )}
            {profile.supportsTools ? <Badge variant="outline">Tools</Badge> : null}
            {profile.supportsStructuredOutput ? (
              <Badge variant="outline">Structured output</Badge>
            ) : null}
            {profile.supportsVision ? <Badge variant="outline">Vision</Badge> : null}
            {profile.supportsStreaming ? <Badge variant="outline">Streaming</Badge> : null}
            {!profile.supportsTools &&
            !profile.supportsStructuredOutput &&
            !profile.supportsVision &&
            !profile.supportsStreaming ? (
              <span className="text-xs text-neutral-500 dark:text-slate-400">
                No optional capabilities
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2 min-[87.5rem]:justify-end">
            <Button
              disabled={editDisabled || isPending}
              title={editDisabled ? 'Finish editing the current preset first.' : undefined}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                reset();
                setIsEditing(true);
                onEditingChange?.(profile.id);
              }}
            >
              Edit preset
            </Button>
            {deleteMode ? (
              <>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isPending}
                  onClick={handleDelete}
                >
                  {isPending ? 'Deleting...' : 'Confirm delete'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => setDeleteMode(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={() => setDeleteMode(true)}>
                Delete preset
              </Button>
            )}
          </div>
          {error ? (
            <p className="text-xs text-red-600 sm:col-span-2 min-[87.5rem]:col-span-5">{error}</p>
          ) : null}
        </div>
      )}
    </ModelSettingsCard>
  );
}
