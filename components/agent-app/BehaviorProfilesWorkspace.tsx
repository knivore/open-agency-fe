'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { behaviorProfilesApi } from '@/lib/api/backend/behaviorProfiles';
import { modelProvidersApi, modelProfilesApi } from '@/lib/api/backend/models';
import type { BehaviorTuningProfile } from '@/types/agents';
import { useRegisterAssistantPageContext } from '@/components/assistant/AssistantPageContext';
import { LoadingCard, ErrorAlert, EmptyCard } from '@/components/agent-app/StatePanels';
import PageHeader from '@/components/app-shell/PageHeader';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/library/shadcn/tabs';
import WorkspaceToolbar from '@/components/app-shell/WorkspaceToolbar';
import { NativeSelect } from '@/components/library/shadcn/select';
import { useModelCatalog, type CatalogChoice, ModelCatalog } from './ModelCatalog';
import {
  type ProviderModelOptionsById,
  defaultCreateLlmModelState,
} from './model-settings/providerSettings';
import { profilePayload, profileConnection } from './modelProfileForm';
import { CreateLlmModelDialog } from './model-settings/CreateLlmModelDialog';
import { Button } from '../library/shadcn/button';
import { Badge } from '../library/shadcn/badge';
import { ProviderConnectionCard } from './model-settings/ProviderConnectionCard';
import { ProfileCard } from './model-settings/ProfileCard';

export default function BehaviorProfilesWorkspace() {
  const profilesQuery = useQuery({
    queryKey: queryKeys.backendBehaviorProfiles(),
    queryFn: () => behaviorProfilesApi.listProfiles(),
  });
  const providersQuery = useQuery({
    queryKey: ['backendModelProviders'],
    queryFn: async () => {
      const response = await modelProvidersApi.listProviders();
      return response.items;
    },
  });

  const providers = useMemo(() => providersQuery.data ?? [], [providersQuery.data]);
  const catalog = useModelCatalog(providers);
  const modelOptionsByProvider: ProviderModelOptionsById = Object.fromEntries(
    catalog.entries.map(({ provider, models }) => [provider.id, models])
  );
  const profiles = useMemo(() => profilesQuery.data ?? [], [profilesQuery.data]);
  const [search, setSearch] = useState('');
  const [modelTab, setModelTab] = useState('presets');
  const [capabilityFilter, setCapabilityFilter] = useState('all');
  const [activePresetEditId, setActivePresetEditId] = useState<string | null>(null);
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (values: unknown[]) =>
    terms.every((term) => values.join(' ').toLowerCase().includes(term));
  // Search affects only presentation. Provider/profile relationships keep the complete catalog.
  const visibleProfiles = profiles.filter(
    (profile) =>
      (capabilityFilter === 'all' ||
        profile[capabilityFilter as keyof BehaviorTuningProfile] === true) &&
      matches([
        profile.name,
        profile.model,
        profile.id,
        profile.description,
        profile.provider,
        providers.find((provider) => provider.id === profile.provider)?.name,
      ])
  );
  const visibleProviders = providers.filter(
    (provider) =>
      matches([provider.name, provider.id, provider.endpoint?.base_url, provider.provider_type]) ||
      profiles.some(
        (profile) => profile.provider === provider.id && visibleProfiles.includes(profile)
      )
  );
  const assistantPageContext = useMemo(
    () => ({
      surface: 'model.list' as const,
      title: 'Models',
      description: 'LLM connections and selectable model presets for agents and workflows.',
      entities: [
        ...providers.slice(0, 8).map((provider) => ({
          type: 'model_provider',
          id: provider.id,
          name: provider.name,
        })),
        ...profiles.slice(0, 8).map((profile) => ({
          type: 'model_profile',
          id: profile.id,
          name: profile.name,
        })),
      ],
      summary: {
        providerCount: providers.length,
        profileCount: profiles.length,
        loading: profilesQuery.isLoading || providersQuery.isLoading,
        providerError: providersQuery.isError ? providersQuery.error.message : null,
        profileError: profilesQuery.isError ? profilesQuery.error.message : null,
      },
      allowedActions: ['model.inspect', 'model.configure', 'model.test'],
    }),
    [
      profiles,
      profilesQuery.error,
      profilesQuery.isError,
      profilesQuery.isLoading,
      providers,
      providersQuery.error,
      providersQuery.isError,
      providersQuery.isLoading,
    ]
  );
  useRegisterAssistantPageContext(assistantPageContext);

  const refreshAll = async () => {
    await Promise.all([profilesQuery.refetch(), providersQuery.refetch(), catalog.refresh()]);
  };

  const saveCatalogModel = async (
    { provider, model }: CatalogChoice,
    name: string,
    target?: BehaviorTuningProfile
  ) => {
    // Revalidate before committing. Never write an option from a curated
    // fallback or quietly move a preset to another provider or account.
    const entry = catalog.entries.find((item) => item.provider.id === provider.id);
    const fresh = await entry?.refresh();
    if (
      fresh?.isError ||
      fresh?.data?.source !== 'live' ||
      !fresh.data.models.some((item) => item.id === model.id)
    ) {
      throw new Error('Could not verify this model. Refresh the connection and try again.');
    }
    if (target) {
      const current = await modelProfilesApi.getProfile(target.id);
      if (current.provider !== provider.id || current.model !== target.model) {
        await profilesQuery.refetch();
        throw new Error('This preset changed. Review its current model before switching.');
      }
      // A model-only patch preserves tuning, OAuth selection and access rules.
      await modelProfilesApi.updateProfile(target.id, { model: model.id });
    } else {
      const state = {
        ...defaultCreateLlmModelState(providers),
        selectedProviderId: provider.id,
        model: model.id,
        name,
      };
      await modelProfilesApi.createProfile(
        profilePayload(state, profileConnection(providers, provider.id))
      );
    }
    await profilesQuery.refetch();
    toast.success(target ? 'Model switched.' : 'Model preset created.');
  };

  if (profilesQuery.isLoading || providersQuery.isLoading) {
    return <LoadingCard title="Models" description="Loading model configuration." />;
  }

  if (profilesQuery.isError) {
    return (
      <ErrorAlert
        title="Failed to load models"
        message={profilesQuery.error.message}
        onRetry={() => void refreshAll()}
      />
    );
  }

  if (providersQuery.isError) {
    return (
      <ErrorAlert
        title="Failed to load LLM connections"
        message={providersQuery.error.message}
        onRetry={() => void refreshAll()}
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        tone="model"
        title="Models"
        description="Set up LLM connections and selectable model presets for agents and workflows."
        actions={
          <>
            <CreateLlmModelDialog
              providers={providers}
              modelOptionsByProvider={modelOptionsByProvider}
              onRefresh={refreshAll}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => void refreshAll()}
              disabled={profilesQuery.isFetching || providersQuery.isFetching || catalog.fetching}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${profilesQuery.isFetching || providersQuery.isFetching || catalog.fetching ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
          </>
        }
      />

      <Tabs
        value={modelTab}
        onValueChange={setModelTab}
        activationMode="manual"
        className="flex min-w-0 flex-col gap-4"
      >
        <TabsList
          aria-label="Model configuration sections"
          className="h-auto flex-wrap justify-start"
        >
          <TabsTrigger value="presets">
            Model presets <Badge variant="secondary">{profiles.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="available">
            Available models <Badge variant="secondary">{catalog.count}</Badge>
          </TabsTrigger>
          <TabsTrigger value="connections">
            Connections <Badge variant="secondary">{providers.length}</Badge>
          </TabsTrigger>
        </TabsList>
        <WorkspaceToolbar
          search={{ label: 'Search models and connections', value: search, onChange: setSearch }}
          summary={
            modelTab === 'available'
              ? catalog.count + ' models across ' + providers.length + ' connections'
              : modelTab === 'presets'
                ? `${visibleProfiles.length} of ${profiles.length} presets`
                : `${visibleProviders.length} of ${providers.length} connections`
          }
          onReset={
            search || capabilityFilter !== 'all'
              ? () => {
                  setSearch('');
                  setCapabilityFilter('all');
                }
              : undefined
          }
        >
          {modelTab === 'presets' ? (
            <NativeSelect
              aria-label="Model capability"
              value={capabilityFilter}
              onChange={(event) => setCapabilityFilter(event.target.value)}
              className="w-full sm:w-56"
            >
              <option value="all">All capabilities</option>
              <option value="supportsTools">Tool calling</option>
              <option value="supportsVision">Vision</option>
              <option value="supportsStructuredOutput">Structured output</option>
              <option value="supportsStreaming">Streaming</option>
            </NativeSelect>
          ) : null}
        </WorkspaceToolbar>
        <TabsContent value="available">
          <ModelCatalog
            entries={catalog.entries}
            profiles={profiles}
            search={search}
            editing={!!activePresetEditId}
            onSave={saveCatalogModel}
          />
        </TabsContent>
        <TabsContent
          value="connections"
          forceMount
          hidden={modelTab !== 'connections'}
          className="data-[state=inactive]:hidden"
        >
          <section className="flex flex-col gap-3" aria-labelledby="llm-connections-heading">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2
                  id="llm-connections-heading"
                  className="agency-display text-[1.35rem] text-foreground"
                >
                  LLM connections
                </h2>
                <p className="mt-1 text-sm text-neutral-500 dark:text-slate-400">
                  Provider endpoints and authentication shared by your model presets.
                </p>
              </div>
              <Badge variant="secondary">
                {search ? visibleProviders.length + ' of ' + providers.length : providers.length}{' '}
                connection{providers.length === 1 ? '' : 's'}
              </Badge>
            </div>
            {providers.length > 0 && !visibleProviders.length ? (
              <EmptyCard
                title="No matching connections"
                description="Try another name, provider, endpoint, or model."
              />
            ) : null}
            {providers.length === 0 ? (
              <EmptyCard
                title={search ? 'No matching connections' : 'No LLM connections found'}
                description={
                  search
                    ? 'Try another name, provider, endpoint, or model.'
                    : 'Use Add Model to create a connection and first model preset together.'
                }
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-950/45 dark:shadow-none">
                <div className="hidden grid-cols-[minmax(12rem,1.1fr)_minmax(15rem,1.5fr)_minmax(12rem,1fr)_auto] gap-4 border-b border-neutral-200 bg-neutral-50/80 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-neutral-500 min-[87.5rem]:grid dark:border-white/10 dark:bg-white/[0.035] dark:text-slate-400">
                  <span>Connection</span>
                  <span>Endpoint</span>
                  <span>Auth / status</span>
                  <span className="text-right">Actions</span>
                </div>
                {providers.map((provider) => (
                  <div
                    key={provider.id}
                    className="border-b last:border-b-0"
                    hidden={!visibleProviders.includes(provider)}
                  >
                    <ProviderConnectionCard
                      provider={provider}
                      linkedProfiles={profiles.filter(
                        (profile) => profile.provider === provider.id
                      )}
                      onRefresh={refreshAll}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </TabsContent>
        <TabsContent
          value="presets"
          forceMount
          hidden={modelTab !== 'presets'}
          className="data-[state=inactive]:hidden"
        >
          <section className="flex flex-col gap-3" aria-labelledby="model-presets-heading">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2
                  id="model-presets-heading"
                  className="agency-display text-[1.35rem] text-foreground"
                >
                  Model presets
                </h2>
                <p className="mt-1 text-sm text-neutral-500 dark:text-slate-400">
                  Reusable model defaults that agents and workflows can select.
                </p>
              </div>
              <Badge variant="secondary">
                {search || capabilityFilter !== 'all'
                  ? visibleProfiles.length + ' of ' + profiles.length
                  : profiles.length}{' '}
                preset
                {profiles.length === 1 ? '' : 's'}
              </Badge>
            </div>
            {profiles.length > 0 && !visibleProfiles.length ? (
              <EmptyCard title="No matching models" description="Try another name or capability." />
            ) : null}
            {profiles.length === 0 ? (
              <EmptyCard
                title={search ? 'No matching models' : 'No models found'}
                description={
                  search
                    ? 'Try another name, provider, or model.'
                    : 'Create the first model preset to bind models to agents and workflows.'
                }
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-950/45 dark:shadow-none">
                <div className="hidden grid-cols-[minmax(12rem,1.15fr)_minmax(13rem,1.2fr)_minmax(9rem,0.75fr)_minmax(12rem,1fr)_auto] gap-4 border-b border-neutral-200 bg-neutral-50/80 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-neutral-500 min-[87.5rem]:grid dark:border-white/10 dark:bg-white/[0.035] dark:text-slate-400">
                  <span>Preset</span>
                  <span>Model</span>
                  <span>Tuning</span>
                  <span>Capabilities</span>
                  <span className="text-right">Actions</span>
                </div>
                {profiles.map((profile) => (
                  <div
                    key={profile.id}
                    className="border-b last:border-b-0"
                    hidden={!visibleProfiles.includes(profile)}
                  >
                    <ProfileCard
                      profile={profile}
                      notListed={catalog.entries.some(
                        (entry) =>
                          entry.provider.id === profile.provider &&
                          entry.source === 'live' &&
                          !entry.models.some((model) => model.id === profile.model)
                      )}
                      editDisabled={Boolean(
                        activePresetEditId && activePresetEditId !== profile.id
                      )}
                      onEditingChange={setActivePresetEditId}
                      providers={providers}
                      modelOptionsByProvider={modelOptionsByProvider}
                      onRefresh={refreshAll}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
