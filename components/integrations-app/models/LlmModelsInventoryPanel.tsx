import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type {
  ModelProfileDefinition,
  IntegrationProvider,
  IntegrationCategory,
  ModelProviderDefinition,
} from '@/types/integrations';
import { cn } from '@/lib/utils';
import { EmptyCard } from '@/components/agent-app/StatePanels';
import { Button } from '../../library/shadcn/button';
import { integrationStatusCue, statusVariant, providerStatusLabel } from '../connectors/format';
import { Badge } from '../../library/shadcn/badge';
import { supportedCategoryTheme } from '../categories/categoryTheme';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../library/shadcn/card';

export function ManageModelProfilesButton() {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" asChild>
        <Link href="/models">
          <ArrowRight className="mr-2 h-4 w-4" />
          Manage models
        </Link>
      </Button>
    </div>
  );
}

function isEmbeddingModelProfile(profile?: ModelProfileDefinition) {
  // Deployment aliases and descriptions can change without changing capabilities.
  const parameters = profile?.parameters;
  if (typeof parameters?.supports_embeddings === 'boolean') {
    return parameters.supports_embeddings;
  }
  const dimensions = parameters?.embedding_dimensions;
  return typeof dimensions === 'number' && Number.isInteger(dimensions) && dimensions > 0;
}

function LlmPresetSummary({ preset }: { preset: IntegrationProvider }) {
  const rawProfile = preset.raw as unknown as ModelProfileDefinition | undefined;
  const capabilities = preset.capabilities ?? [];
  const embeddingReady = isEmbeddingModelProfile(rawProfile);
  const cue = integrationStatusCue(preset.status);

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-lg border px-3 py-2 shadow-sm shadow-black/5 dark:shadow-none',
        cue.card
      )}
    >
      <span className={cn('absolute inset-y-0 left-0 w-1', cue.accent)} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="pl-2">
          <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">{preset.name}</p>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-slate-300">
            {rawProfile?.model ?? 'No model id set'}
          </p>
        </div>
        <Badge variant={statusVariant(preset.status)} className={cue.badge}>
          {providerStatusLabel(preset.status)}
        </Badge>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 pl-2">
        {rawProfile?.temperature !== null && rawProfile?.temperature !== undefined ? (
          <Badge variant="outline">Temp {rawProfile.temperature}</Badge>
        ) : null}
        {rawProfile?.max_tokens !== null && rawProfile?.max_tokens !== undefined ? (
          <Badge variant="outline">Max {rawProfile.max_tokens}</Badge>
        ) : null}
        {capabilities.map((capability) => (
          <Badge key={capability} variant="outline">
            {capability}
          </Badge>
        ))}
        {embeddingReady ? <Badge variant="successful">Memory embedding candidate</Badge> : null}
      </div>
    </div>
  );
}

export function LlmModelsInventoryPanel({ category }: { category: IntegrationCategory }) {
  const theme = supportedCategoryTheme(category.id);
  const connections = category.providers
    .filter((provider) => provider.kind === 'model_provider')
    .map((provider) => ({
      provider,
      raw: provider.raw as unknown as ModelProviderDefinition | undefined,
    }));
  const presets = category.providers.filter((provider) => provider.kind === 'model_profile');
  const connectionIds = new Set(connections.map(({ provider }) => provider.id));
  const unlinkedPresets = presets.filter((preset) => {
    const rawProfile = preset.raw as unknown as ModelProfileDefinition | undefined;
    return !rawProfile?.provider || !connectionIds.has(rawProfile.provider);
  });
  const embeddingPresetCount = presets.filter((preset) =>
    isEmbeddingModelProfile(preset.raw as unknown as ModelProfileDefinition | undefined)
  ).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-start justify-between gap-3 border-b border-neutral-200 pb-4 sm:flex-row dark:border-white/10">
        <div>
          <h2 className={cn('text-xl font-semibold text-neutral-900', theme.title)}>
            {category.name}
          </h2>
          <p className={cn('mt-1 text-sm text-neutral-500', theme.description)}>
            Agent configuration starts here: provider connections hold endpoint/auth, model presets
            bind agents, and embedding presets can power memory retrieval.
          </p>
        </div>
        <ManageModelProfilesButton />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div
          className={cn(
            'rounded-lg border border-neutral-200 bg-white px-3 py-2.5 sm:px-4 sm:py-3',
            theme.panelMuted
          )}
        >
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
            Connections
          </p>
          <p className="mt-1 text-xl font-semibold text-neutral-900 sm:text-2xl dark:text-slate-100">
            {connections.length}
          </p>
        </div>
        <div
          className={cn(
            'rounded-lg border border-neutral-200 bg-white px-3 py-2.5 sm:px-4 sm:py-3',
            theme.panelMuted
          )}
        >
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
            Model presets
          </p>
          <p className="mt-1 text-xl font-semibold text-neutral-900 sm:text-2xl dark:text-slate-100">
            {presets.length}
          </p>
        </div>
        <div
          className={cn(
            'rounded-lg border border-neutral-200 bg-white px-3 py-2.5 sm:px-4 sm:py-3',
            theme.panelMuted
          )}
        >
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
            Memory candidates
          </p>
          <p className="mt-1 text-xl font-semibold text-neutral-900 sm:text-2xl dark:text-slate-100">
            {embeddingPresetCount}
          </p>
        </div>
      </div>

      {connections.length === 0 ? (
        <EmptyCard
          title="No LLM connections found"
          description="Create a model to add a provider connection and first model preset."
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-3">
          {connections.map(({ provider, raw }) => {
            const linkedPresets = presets.filter((preset) => {
              const rawProfile = preset.raw as unknown as ModelProfileDefinition | undefined;
              return rawProfile?.provider === provider.id;
            });
            const baseUrl = raw?.endpoint?.base_url;
            const providerFamily =
              typeof raw?.config?.provider_family === 'string'
                ? raw.config.provider_family
                : raw?.provider_type;
            const hasConfigApiKey = Boolean(raw?.config?.api_key);
            const cue = integrationStatusCue(provider.status);

            return (
              <Card
                key={provider.id}
                className={cn('relative overflow-hidden rounded-xl shadow-none', cue.card)}
              >
                <span className={cn('absolute inset-x-0 top-0 h-1', cue.accent)} />
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-lg dark:text-slate-100">{provider.name}</CardTitle>
                      <CardDescription className="dark:text-slate-300">
                        {provider.description || 'LLM provider connection'}
                      </CardDescription>
                    </div>
                    <Badge variant={statusVariant(provider.status)} className={cue.badge}>
                      {providerStatusLabel(provider.status)}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{raw?.provider_type ?? provider.kind}</Badge>
                    {providerFamily ? <Badge variant="outline">{providerFamily}</Badge> : null}
                    <Badge variant="outline">
                      {linkedPresets.length} preset{linkedPresets.length === 1 ? '' : 's'}
                    </Badge>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <div
                      className={cn(
                        'rounded-md border border-neutral-200 bg-white px-3 py-2',
                        theme.panel
                      )}
                    >
                      <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                        Endpoint
                      </p>
                      <p className="mt-1 wrap-break-word text-sm text-neutral-800 dark:text-slate-100">
                        {baseUrl || 'Not set'}
                      </p>
                    </div>
                    <div
                      className={cn(
                        'rounded-md border border-neutral-200 bg-white px-3 py-2',
                        theme.panel
                      )}
                    >
                      <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                        Credentials
                      </p>
                      <p className="mt-1 text-sm text-neutral-800 dark:text-slate-100">
                        {provider.credentialStatus.refs.length > 0 || hasConfigApiKey
                          ? 'Configured'
                          : provider.credentialStatus.message}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                      Model presets
                    </p>
                    {linkedPresets.length > 0 ? (
                      <div className="space-y-2">
                        {linkedPresets.map((preset) => (
                          <LlmPresetSummary key={preset.id} preset={preset} />
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-dashed border-neutral-300 bg-white px-3 py-3 text-sm text-neutral-500 dark:border-white/10 dark:bg-slate-950/72 dark:text-slate-400">
                        No model presets are attached to this connection yet.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {unlinkedPresets.length > 0 ? (
        <Card className="border-amber-200 bg-amber-50 dark:border-amber-400/25 dark:bg-amber-500/10">
          <CardHeader>
            <CardTitle className="text-lg dark:text-amber-100">Unlinked model presets</CardTitle>
            <CardDescription className="dark:text-amber-200">
              These presets reference a provider id that is not currently present in the connection
              list.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {unlinkedPresets.map((preset) => (
              <LlmPresetSummary key={preset.id} preset={preset} />
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
