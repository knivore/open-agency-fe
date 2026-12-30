import { useId, useState } from 'react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Wrench, PlugZap, Trash2 } from 'lucide-react';
import type { IntegrationProvider } from '@/types/integrations';
import type { ToolDefinition } from '@/types/tools';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { providersApi } from '@/lib/api/backend/providers';
import { mcpServersApi } from '@/lib/api/backend/mcpServers';
import { toolsApi } from '@/lib/api/backend/tools';
import { profileApi } from '@/lib/api/backend/profile';
import { cn } from '@/lib/utils';
import { FormField } from '@/components/app-shell/FormSection';
import { ErrorAlert } from '@/components/agent-app/StatePanels';
import {
  toStringValue,
  integrationStatusCue,
  statusVariant,
  providerStatusLabel,
  formatDisplayLabel,
} from './format';
import { supportedCategoryTheme } from '../categories/categoryTheme';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../library/shadcn/card';
import { Badge } from '../../library/shadcn/badge';
import { ManageModelProfilesButton } from '../models/LlmModelsInventoryPanel';
import { ToolIntegrationSummary } from '../tools/CreateToolCard';
import { Textarea } from '../../library/shadcn/textarea';
import { Input } from '../../library/shadcn/input';
import { Button } from '../../library/shadcn/button';

export function ProviderEditor({
  provider,
  onRefresh,
  isSelected,
  onSelect,
}: {
  provider: IntegrationProvider;
  onRefresh: () => Promise<void>;
  isSelected: boolean;
  onSelect: (providerId: string) => void;
}) {
  const fieldIdPrefix = useId();
  const queryClient = useQueryClient();
  const rawTool =
    provider.kind === 'tool' ? (provider.raw as unknown as ToolDefinition | undefined) : undefined;
  const [formValues, setFormValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      provider.configFields.map((field) => [field.key, toStringValue(field.value)])
    )
  );
  const [deleteMode, setDeleteMode] = useState(false);

  const refreshIntegrations = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.backendIntegrations() });
    await onRefresh();
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!provider.actions.canSaveConfig) {
        return null;
      }

      if (provider.kind === 'mcp_server') {
        return providersApi.updateMcpServer(provider.id, {
          command: formValues.command || '',
          args: formValues.args
            ? formValues.args
                .split(',')
                .map((value) => value.trim())
                .filter(Boolean)
            : [],
          url: formValues.url || null,
          enabled: formValues.enabled === 'true',
        });
      }

      return null;
    },
    onSuccess: async () => {
      await refreshIntegrations();
      toast.success('Configuration saved.', { position: 'top-right' });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async () => {
      if (provider.kind !== 'mcp_server' || !provider.actions.canEnableDisable) {
        return null;
      }

      const nextEnabled = provider.status !== 'enabled';
      return providersApi.updateMcpServer(provider.id, { enabled: nextEnabled });
    },
    onSuccess: async () => {
      await refreshIntegrations();
      toast.success('Provider state updated.', { position: 'top-right' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (provider.kind === 'mcp_server') {
        return mcpServersApi.deleteMcpServer(provider.id);
      }

      if (provider.kind === 'tool') {
        return toolsApi.deleteTool(provider.id);
      }

      return null;
    },
    onSuccess: async () => {
      await refreshIntegrations();
      toast.success('Integration deleted.', { position: 'top-right' });
    },
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      if (!provider.actions.canTestConnection) {
        return null;
      }

      if (provider.kind === 'mcp_server') {
        return providersApi.discoverMcpServer(provider.id);
      }

      if (provider.kind === 'model_provider') {
        return providersApi.testModelProvider(provider.id);
      }

      if (provider.kind === 'model_profile') {
        return providersApi.testModelProfile(provider.id);
      }

      if (provider.kind === 'tool') {
        return toolsApi.testTool(provider.id, { input: {} });
      }

      return null;
    },
  });

  const canDelete = provider.kind === 'mcp_server' || provider.kind === 'tool';
  const credentialCapability = profileApi.getIntegrationCredentialCapability();
  const isChatProvider = provider.kind === 'model_provider' || provider.kind === 'model_profile';
  const cue = integrationStatusCue(provider.status);
  const categoryTheme = supportedCategoryTheme(provider.categoryId);
  const credentialDetails =
    provider.kind === 'tool' ? null : (
      <div
        className={cn(
          'rounded-xl border border-neutral-200 bg-neutral-50 p-4',
          categoryTheme.panelMuted
        )}
      >
        <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
          Credential handling
        </p>
        <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
          {provider.credentialStatus.message}
        </p>
        {!isChatProvider && !credentialCapability.writeSupported ? (
          <p className="mt-2 text-xs text-neutral-500 dark:text-slate-400">
            {credentialCapability.message}
          </p>
        ) : null}
        {provider.credentialStatus.refs.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {provider.credentialStatus.refs.map((reference, index) => (
              <Badge key={`${reference.source ?? reference.name}-${index}`} variant="outline">
                {reference.name}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>
    );

  return (
    <Card
      className={cn(
        'relative overflow-hidden transition-colors',
        cue.card,
        categoryTheme.cardShell,
        isSelected ? 'ring-2 ring-primary-100' : ''
      )}
      onClickCapture={() => onSelect(provider.id)}
      onFocusCapture={() => onSelect(provider.id)}
    >
      <span className={cn('absolute inset-x-0 top-0 h-1', cue.accent)} />
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className={cn('text-lg', categoryTheme.title)}>{provider.name}</CardTitle>
            <CardDescription className={categoryTheme.description}>
              {provider.description || 'No provider description available.'}
            </CardDescription>
          </div>
          <Badge variant={statusVariant(provider.status)} className={cue.badge}>
            {providerStatusLabel(provider.status)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">{formatDisplayLabel(provider.kind)}</Badge>
          {provider.capabilities?.map((capability) => (
            <Badge key={capability} variant="outline">
              {formatDisplayLabel(capability)}
            </Badge>
          ))}
        </div>

        {isChatProvider ? (
          <>
            <div className="space-y-3">
              <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                Configuration snapshot
              </p>
              {provider.configFields.map((field) => (
                <div
                  key={field.key}
                  className={cn(
                    'rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2',
                    categoryTheme.panelMuted
                  )}
                >
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                    {field.label}
                  </p>
                  <p className="mt-1 wrap-break-word text-sm text-neutral-800 dark:text-slate-100">
                    {toStringValue(field.value) || 'Not set'}
                  </p>
                </div>
              ))}
            </div>
            {credentialDetails}
            <ManageModelProfilesButton />
          </>
        ) : (
          <>
            {provider.kind === 'tool' ? (
              <ToolIntegrationSummary provider={provider} tool={rawTool} />
            ) : provider.configFields.length > 0 ? (
              <div className="space-y-3">
                <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                  Required / available configuration
                </p>
                {provider.configFields.map((field) => (
                  <FormField
                    key={field.key}
                    label={field.label}
                    htmlFor={fieldIdPrefix + '-config-' + field.key}
                    required={field.required}
                    description={field.description}
                  >
                    {field.type === 'textarea' || field.type === 'json' ? (
                      <Textarea
                        id={fieldIdPrefix + '-config-' + field.key}
                        value={formValues[field.key] ?? ''}
                        readOnly={!field.editable}
                        onChange={(event) =>
                          setFormValues((current) => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                        className="min-h-24"
                      />
                    ) : (
                      <Input
                        id={fieldIdPrefix + '-config-' + field.key}
                        value={formValues[field.key] ?? ''}
                        readOnly={!field.editable}
                        onChange={(event) =>
                          setFormValues((current) => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                      />
                    )}
                  </FormField>
                ))}
              </div>
            ) : (
              <p className="text-sm text-neutral-500 dark:text-slate-400">
                No configuration schema is currently exposed for this provider.
              </p>
            )}

            {credentialDetails}

            <div className="flex flex-wrap gap-2">
              {provider.actions.canSaveConfig ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                >
                  <Wrench className="mr-2 h-4 w-4" />
                  {saveMutation.isPending ? 'Saving...' : 'Save Config'}
                </Button>
              ) : null}
              {provider.actions.canEnableDisable ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => toggleMutation.mutate()}
                  disabled={toggleMutation.isPending}
                >
                  <PlugZap className="mr-2 h-4 w-4" />
                  {provider.status === 'enabled' ? 'Disable' : 'Enable'}
                </Button>
              ) : null}
              {provider.actions.canTestConnection ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => testMutation.mutate()}
                  disabled={testMutation.isPending}
                >
                  {testMutation.isPending
                    ? 'Testing...'
                    : provider.kind === 'mcp_server'
                      ? 'Discover'
                      : 'Test'}
                </Button>
              ) : null}
              {canDelete ? (
                deleteMode ? (
                  <>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => deleteMutation.mutate()}
                      disabled={deleteMutation.isPending}
                    >
                      {deleteMutation.isPending ? 'Deleting...' : 'Confirm delete'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={deleteMutation.isPending}
                      onClick={() => setDeleteMode(false)}
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button type="button" variant="outline" onClick={() => setDeleteMode(true)}>
                    <Trash2 className="mr-2 h-4 w-4" />
                    Delete
                  </Button>
                )
              ) : null}
            </div>

            {saveMutation.isError ? (
              <ErrorAlert
                title="Failed to save configuration"
                message={saveMutation.error.message}
              />
            ) : null}
            {toggleMutation.isError ? (
              <ErrorAlert
                title="Failed to update provider state"
                message={toggleMutation.error.message}
              />
            ) : null}
            {deleteMutation.isError ? (
              <ErrorAlert
                title="Failed to delete integration"
                message={deleteMutation.error.message}
              />
            ) : null}
            {testMutation.isError ? (
              <ErrorAlert
                title="Connection or discovery failed"
                message={testMutation.error.message}
              />
            ) : null}
            {testMutation.isSuccess && testMutation.data ? (
              <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-100">
                Test/discovery completed. The backend returned a response successfully.
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
