import { useId, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { AppDialog } from '@/components/app-shell/AppOverlay';
import { FormField } from '@/components/app-shell/FormSection';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  modelProvidersApi,
  type ModelProviderModelOption,
} from '@/lib/api/backend/models';
import type { BehaviorTuningProfile } from '@/types/agents';
import type { ModelProviderDefinition } from '@/types/integrations';

export function useModelCatalog(providers: ModelProviderDefinition[]) {
  // Refresh independently so a slow or disconnected provider cannot hold up
  // the other pickers. React Query suspends polling in background tabs.
  const queries = useQueries({
    queries: providers.map(({ id }) => ({
      queryKey: ['backendModelProviderModels', id],
      queryFn: async () => {
        const result = await modelProvidersApi.listProviderModels(id);
        const distinct = new Map<string, ModelProviderModelOption>();
        for (const option of result.models) {
          if (option.id?.trim()) distinct.set(option.id, option);
        }
        // Only catalog metadata belongs in the cache. Provider errors may
        // contain endpoint details and should not be shown as user guidance.
        return { source: result.source, models: [...distinct.values()] };
      },
      refetchInterval: 5 * 60_000,
      refetchOnWindowFocus: true,
      refetchOnMount: 'always' as const,
      staleTime: 60_000,
      retry: false,
    })),
  });
  const entries = providers.map((provider, i) => {
    const query = queries[i];
    const source = query.isError
      ? 'unverified'
      : (query.data?.source ?? 'loading');
    const models = query.isError ? [] : (query.data?.models ?? []);
    // Two endpoints can share a display name. Keep the connection ID visible
    // through confirmation, even when search hides the other connection.
    const duplicate = providers.some(
      (item) => item.id !== provider.id && item.name === provider.name
    );
    return {
      provider: {
        id: provider.id,
        provider_type: provider.provider_type,
        name: duplicate ? provider.name + ' · ' + provider.id : provider.name,
      },
      models,
      source,
      checking: query.isFetching,
      checked: query.dataUpdatedAt,
      refresh: query.refetch,
    };
  });
  return {
    entries,
    count: entries.reduce(
      (n, item) => n + (item.source === 'live' ? item.models.length : 0),
      0
    ),
    fetching: entries.some((entry) => entry.checking),
    refresh: () => Promise.all(queries.map((q) => q.refetch())),
  };
}

type Entry = ReturnType<typeof useModelCatalog>['entries'][number];

export type CatalogChoice = {
  provider: Pick<ModelProviderDefinition, 'id' | 'name'>;
  model: ModelProviderModelOption;
};

type ChoiceProps = {
  choice: CatalogChoice;
  profiles: BehaviorTuningProfile[];
  listed: boolean;
  onClose: () => void;
  onSave: (
    choice: CatalogChoice,
    name: string,
    target?: BehaviorTuningProfile
  ) => Promise<void>;
};

function ModelChoiceDialog({
  choice,
  profiles,
  listed,
  onClose,
  onSave,
}: ChoiceProps) {
  const { provider, model } = choice;
  const field = useId();
  const [name, setName] = useState(model.name || model.id);
  const [targetId, setTargetId] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const eligible = profiles.filter(
    (p) => p.provider === provider.id && p.model !== model.id
  );
  const target = eligible.find((p) => p.id === targetId);
  const ready = listed && (targetId ? !!target : !!name.trim());
  const save = async () => {
    if (!ready || pending) return;
    setPending(true);
    setError('');
    try {
      await onSave(choice, name.trim(), target);
      onClose();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not save this model. Try again.'
      );
      setPending(false);
    }
  };
  return (
    <AppDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      size="sm"
      title="Use model"
      description={provider.name + ' · ' + model.id}
      busy={pending}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="brand"
            disabled={!ready || pending}
            onClick={() => void save()}
          >
            {pending
              ? 'Checking and saving…'
              : targetId
                ? 'Switch model'
                : 'Create preset'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <FormField label="Where to use this model" htmlFor={field}>
          <NativeSelect
            id={field}
            disabled={pending}
            value={targetId}
            onChange={(event) => {
              setTargetId(event.target.value);
              setError('');
            }}
          >
            <option value="">Create a new preset</option>
            {eligible.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.model}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        {targetId ? (
          <p className="text-sm break-words">
            {target ? (
              <>
                Switch <strong>{target.name}</strong> from{' '}
                <strong>{target.model}</strong> to <strong>{model.id}</strong>{' '}
                for every agent and workflow using this preset. Its tuning, desk
                access and tool permissions stay the same.
              </>
            ) : (
              'This preset has changed. Choose another preset.'
            )}
          </p>
        ) : (
          <FormField
            label="Preset name"
            htmlFor={field + '-name'}
            required
            description="Choose the saved preset in Agents or Workflows. Review its capabilities in Model presets before assigning it."
          >
            <Input
              id={field + '-name'}
              required
              aria-describedby={field + '-name-feedback'}
              value={name}
              disabled={pending}
              onChange={(e) => setName(e.target.value)}
            />
          </FormField>
        )}
        {(!listed || error) && (
          <p role="alert" className="text-sm text-(--agency-warning-text)">
            {listed
              ? error
              : 'This model is no longer on the live list. Refresh the connection and try again.'}
          </p>
        )}
      </div>
    </AppDialog>
  );
}

export function ModelCatalog({
  entries,
  profiles,
  search,
  editing,
  onSave,
}: {
  entries: Entry[];
  profiles: BehaviorTuningProfile[];
  search: string;
  editing: boolean;
  onSave: ChoiceProps['onSave'];
}) {
  const [choice, setChoice] = useState<CatalogChoice>();
  const [unused, setUnused] = useState(false);
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (text: string) =>
    terms.every((term) => text.toLowerCase().includes(term));
  const groups = entries
    .map((entry) => {
      const { provider, source, models } = entry;
      const title =
        provider.name + ' ' + provider.id + ' ' + provider.provider_type;
      const saved = profiles.filter((p) => p.provider === provider.id);
      const options =
        source === 'live'
          ? models.flatMap((model) => {
              const presets = saved.filter((p) => p.model === model.id);
              if (unused && presets.length) return [];
              const names = presets.map((p) => p.name).join(', ');
              return matches([title, model.id, model.name, names].join(' '))
                ? [{ model, names }]
                : [];
            })
          : [];
      return {
        entry,
        options,
        show:
          options.length > 0 ||
          (matches(title) && !unused && (source !== 'live' || !models.length)),
      };
    })
    .filter((group) => group.show);
  return (
    <section className="grid min-w-0 gap-4" aria-label="Available models">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-(--agency-shell-muted)">
          Each connection refreshes every five minutes while this page is open.
          Saved presets change only when you choose.
        </p>
        <Button
          size="sm"
          variant={unused ? 'secondary' : 'outline'}
          aria-pressed={unused}
          onClick={() => setUnused(!unused)}
        >
          Without presets
        </Button>
      </div>
      {editing && (
        <p role="status" className="text-sm">
          Finish editing the current preset before using a model.
        </p>
      )}
      {!groups.length && (
        <p className="text-sm">
          {!entries.length
            ? 'Add a connection to discover models.'
            : 'No matching models. Try another search or filter.'}
        </p>
      )}
      {groups.map(({ entry, options }) => {
        const { provider, checked, checking, source, refresh } = entry;
        return (
          <section
            key={provider.id}
            className="min-w-0 overflow-hidden rounded-xl border bg-card"
            aria-label={provider.name}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-4 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h3 className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                  {provider.name}
                </h3>
                <Badge variant="outline">
                  {source === 'live'
                    ? options.length === entry.models.length
                      ? options.length + ' listed'
                      : options.length +
                        ' of ' +
                        entry.models.length +
                        ' listed'
                    : source === 'loading'
                      ? 'Checking…'
                      : 'Unverified'}
                </Badge>
                {source === 'live' && !!checked && (
                  <span className="text-xs text-(--agency-shell-muted)">
                    Checked{' '}
                    {new Date(checked).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={checking}
                aria-label={'Refresh models for ' + provider.name}
                onClick={() => void refresh()}
              >
                <RefreshCw
                  aria-hidden
                  className={checking ? 'animate-spin' : ''}
                />
                Refresh
              </Button>
            </div>
            {!options.length && (
              <p className="p-4 text-sm text-(--agency-shell-muted)">
                {source === 'loading'
                  ? 'Checking this connection…'
                  : source === 'live'
                    ? 'The provider returned no models.'
                    : 'No live list available. Check the connection or enter a custom model ID with Add Model.'}
              </p>
            )}
            {options.length > 0 && (
              <ul className="max-h-[28rem] divide-y overflow-y-auto">
                {options.map(({ model, names }) => (
                  <li
                    key={model.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <p className="font-medium">{model.name || model.id}</p>
                      {(model.version || model.size || model.digest) && (
                        <p className="text-xs text-(--agency-shell-muted)">
                          {[
                            model.version && 'Version ' + model.version,
                            model.size && (model.size / 1024 ** 3).toFixed(1) + ' GiB',
                            model.quantization,
                            model.digest && 'Digest ' + model.digest.replace(/^sha256:/, '').slice(0, 12),
                          ].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {model.name && model.name !== model.id && (
                        <p className="text-xs text-(--agency-shell-muted)">
                          {model.id}
                        </p>
                      )}
                      {names && (
                        <p className="text-xs text-(--agency-shell-muted)">
                          Saved in {names}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={
                        'Use model ' + model.id + ' on ' + provider.name
                      }
                      disabled={editing || checking}
                      onClick={() => setChoice({ provider, model })}
                    >
                      Use model
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {choice && (
        <ModelChoiceDialog
          choice={choice}
          listed={entries.some(
            (entry) =>
              entry.provider.id === choice.provider.id &&
              entry.source === 'live' &&
              entry.models.some((m) => m.id === choice.model.id)
          )}
          profiles={profiles}
          onClose={() => setChoice(undefined)}
          onSave={onSave}
        />
      )}
    </section>
  );
}
