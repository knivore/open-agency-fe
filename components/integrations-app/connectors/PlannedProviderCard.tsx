import { credentialInstanceLabel } from '@/lib/integrations/credentialLabels';
import { ChevronDown, Trash2, CheckCircle2, CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import { useConnectorSetup } from './useConnectorSetup';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../library/shadcn/card';
import { Badge } from '../../library/shadcn/badge';
import {
  plannedReadinessBadgeVariant,
  plannedReadinessLabel,
  priorityLabel,
} from '../categories/readiness';
import { capabilitySurfaceLabel } from './metadata';
import { Button } from '../../library/shadcn/button';
import { toStringValue, formatShortTimestamp } from './format';
import { ConnectorSetupDialog, ConnectorEntityPreview } from './ConnectorSetupDialog';

export function PlannedProviderCard(props: Parameters<typeof useConnectorSetup>[0]) {
  const model = useConnectorSetup(props);
  const {
    provider,
    readinessCue,
    isSelected,
    cardRef,
    onSelect,
    hasCredentials,
    matchedCredentialIds,
    planned,
    cardReadinessState,
    capabilitySurface,
    moduleCapabilities,
    agencyCapabilityDependencies,
    matchedCredentials,
    handleCardActionClick,
    handleCardActionKeyDown,
    selectedCredential,
    deleteMutation,
    backendKey,
    setupSupported,
    openSetupDialog,
    healthSupported,
    healthMutation,
    smartHomeAvailabilityQuery,
    effectiveLastHealthResult,
    lastHealthOk,
    healthFailureHint,
    historyItems,
    historyQuery,
    lastHealthResult,
  } = model;
  return (
    <>
      <Card
        data-testid={`planned-provider-card-${provider.id}`}
        className={cn(
          'relative overflow-hidden border-dashed transition-colors dark:text-slate-100',
          readinessCue.card,
          isSelected ? 'border-primary-500 ring-2 ring-primary-100 xl:col-span-2' : ''
        )}
      >
        <span className={cn('absolute inset-x-0 top-0 h-1', readinessCue.accent)} />
        <CardHeader className="p-0">
          <button
            ref={cardRef}
            type="button"
            data-testid={`planned-provider-toggle-${provider.id}`}
            aria-expanded={isSelected}
            aria-controls={`planned-provider-details-${provider.id}`}
            className="w-full px-5 py-5 text-left outline-none transition-colors hover:bg-(--agency-row-hover) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => onSelect(isSelected ? null : provider.id)}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <CardTitle className="text-lg text-neutral-950 dark:text-slate-50">
                  {provider.name}
                </CardTitle>
                <CardDescription className="mt-1 line-clamp-2 text-neutral-600 dark:text-slate-300">
                  {provider.description || 'OneCLI-ready connector.'}
                </CardDescription>
                <p className="mt-3 text-xs text-(--agency-shell-muted)">
                  {hasCredentials
                    ? `${matchedCredentialIds.length} saved ${matchedCredentialIds.length === 1 ? 'credential' : 'credentials'}`
                    : 'No saved credentials'}{' '}
                  · {planned?.authModel || 'Authentication not specified'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge
                  data-testid={`planned-provider-status-${provider.id}`}
                  variant={plannedReadinessBadgeVariant(cardReadinessState)}
                  className={readinessCue.badge}
                >
                  {plannedReadinessLabel(cardReadinessState)}
                </Badge>
                <ChevronDown
                  className={cn(
                    'size-4 text-(--agency-shell-muted) transition-transform motion-reduce:transition-none',
                    isSelected ? 'rotate-180' : null
                  )}
                  aria-hidden="true"
                />
              </div>
            </div>
          </button>
        </CardHeader>
        {isSelected ? (
          <CardContent
            id={`planned-provider-details-${provider.id}`}
            className="space-y-4 border-t border-(--agency-shell-border) pt-5"
          >
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">Backend key: {planned?.backendKey || 'tbd'}</Badge>
              <Badge variant="outline">Auth: {planned?.authModel || 'tbd'}</Badge>
              <Badge variant="outline">Priority: {priorityLabel(planned?.launchPriority)}</Badge>
              <Badge variant="outline">{capabilitySurfaceLabel(capabilitySurface)}</Badge>
            </div>
            {capabilitySurface === 'module' ||
            moduleCapabilities.length > 0 ||
            agencyCapabilityDependencies.length > 0 ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-400/20 dark:bg-sky-500/10">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-sky-950 dark:text-sky-100">
                      Module ownership
                    </p>
                    <p className="mt-1 text-sm text-sky-900 dark:text-sky-200">
                      Smart Home owns smart-home control and context. Voice and vision stay reusable
                      Open Agency capabilities that smart-home flows call into.
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className="border-sky-300 bg-white text-sky-800 dark:border-sky-400/30 dark:bg-white/10 dark:text-sky-100"
                  >
                    {capabilitySurfaceLabel(capabilitySurface)}
                  </Badge>
                </div>
                {moduleCapabilities.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-xs font-medium uppercase tracking-[0.14em] text-sky-800 dark:text-sky-200">
                      Smart Home owns
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {moduleCapabilities.map((item) => (
                        <Badge key={item} variant="secondary">
                          {item}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}
                {agencyCapabilityDependencies.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-xs font-medium uppercase tracking-[0.14em] text-sky-800 dark:text-sky-200">
                      Uses Open Agency capabilities
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {agencyCapabilityDependencies.map((item) => (
                        <Badge key={item} variant="outline">
                          {item}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-slate-950/70">
              <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                Credential inventory
              </p>
              <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
                {provider.credentialStatus.message}
              </p>
              {provider.credentialStatus.refs.length ? (
                <details className="group mt-3 rounded-lg border border-(--agency-shell-border) bg-(--agency-row-hover)/40">
                  <summary className="cursor-pointer list-none px-3 py-2 text-xs font-semibold text-(--agency-shell-muted) outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    Credential references (advanced)
                  </summary>
                  <div className="space-y-2 border-t border-(--agency-shell-border) px-3 py-3">
                    {provider.credentialStatus.refs.map((reference, index) => (
                      <div
                        key={`${reference.source ?? reference.name}-${index}`}
                        className="space-y-1"
                      >
                        <Badge variant="outline">{reference.name}</Badge>
                        {reference.description ? (
                          <p className="wrap-break-word text-xs text-neutral-500 dark:text-slate-400">
                            {reference.description}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}
              {matchedCredentials.length > 1 ? (
                <FormField
                  label="Active instance"
                  htmlFor={`${provider.id}-active-instance`}
                  className="mt-4 "
                >
                  <NativeSelect
                    id={`${provider.id}-active-instance`}
                    className="h-10 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm text-neutral-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring dark:border-white/10 dark:bg-slate-900 dark:text-slate-100"
                    value={model.matchedCredentialId ?? ''}
                    onChange={(event) => model.setSelectedCredentialId(event.target.value)}
                    onClick={handleCardActionClick}
                    onKeyDown={handleCardActionKeyDown}
                  >
                    {matchedCredentials.map((credential) => (
                      <option key={credential.id} value={credential.id}>
                        {credentialInstanceLabel(credential)}
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
              ) : null}
              {hasCredentials ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <ConfirmActionDialog
                    title={`Delete ${selectedCredential?.name ?? provider.name} instance?`}
                    description="This permanently removes the selected connector installation and its Open Agency credential reference. Workflows using this instance will need another configured credential."
                    cancelLabel="Keep instance"
                    confirmLabel="Delete instance"
                    pendingLabel="Deleting..."
                    pending={deleteMutation.isPending}
                    destructive
                    onConfirm={async () => {
                      await deleteMutation.mutateAsync();
                    }}
                    trigger={
                      <Button
                        type="button"
                        variant="outline"
                        disabled={deleteMutation.isPending || !model.selectedDeleteInstallationId}
                      >
                        <Trash2 data-icon="inline-start" className="h-4 w-4" />
                        Delete selected instance
                      </Button>
                    }
                  />
                </div>
              ) : null}
              {matchedCredentials.length > 1 ? (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-300/25 dark:bg-amber-400/10">
                  <p className="text-sm font-medium text-amber-950 dark:text-amber-100">
                    Multiple instances detected
                  </p>
                  <p className="mt-1 text-xs text-amber-900 dark:text-amber-200/90">
                    Fill instance identity fields so agents can resolve the intended workspace,
                    channel, sender, repository, bucket, folder, or mailbox before using this
                    connector.
                  </p>
                </div>
              ) : null}
              {selectedCredential ? (
                <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 dark:border-white/10 dark:bg-white/4">
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                    How agents identify this instance
                  </p>
                  <p className="mt-1 wrap-break-word text-sm text-neutral-700 dark:text-slate-300">
                    {model.agentSelectionHint ||
                      'Add instance identity metadata so agents do not guess between repeated connector installations.'}
                  </p>
                </div>
              ) : null}
            </div>
            <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-slate-950/70">
              <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                Connector setup
              </p>
              <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
                {backendKey === 'home-assistant'
                  ? 'Use the guided Smart Home setup first. Open Agency still stores the bridge URL and token securely behind the same connector flow.'
                  : setupSupported
                    ? 'Start a backend-owned OneCLI setup session for this connector.'
                    : 'Review the researched guide. Activation stays disabled until OneCLI can verify this connector’s credential shape.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {backendKey === 'home-assistant' ? (
                  <Button asChild className="agency-gradient text-white hover:brightness-105">
                    <Link
                      href="/integrations/smart-home"
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      Open guided setup
                    </Link>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    className="agency-gradient text-white hover:brightness-105"
                    onClick={(event) => {
                      handleCardActionClick(event);
                      void openSetupDialog('new');
                    }}
                    onKeyDown={handleCardActionKeyDown}
                  >
                    {hasCredentials
                      ? 'Add another setup'
                      : setupSupported
                        ? 'Set up connector'
                        : 'View setup guide'}
                  </Button>
                )}
                {backendKey === 'home-assistant' ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={(event) => {
                      handleCardActionClick(event);
                      void openSetupDialog(hasCredentials ? 'update' : 'new');
                    }}
                    onKeyDown={handleCardActionKeyDown}
                  >
                    {hasCredentials ? 'Advanced connector setup' : 'Open connector setup'}
                  </Button>
                ) : null}
                {hasCredentials ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={(event) => {
                      handleCardActionClick(event);
                      void openSetupDialog('update');
                    }}
                    onKeyDown={handleCardActionKeyDown}
                  >
                    Update credential
                  </Button>
                ) : null}
                {hasCredentials && healthSupported ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={healthMutation.isPending}
                    onClick={(event) => {
                      handleCardActionClick(event);
                      healthMutation.mutate();
                    }}
                    onKeyDown={handleCardActionKeyDown}
                  >
                    {healthMutation.isPending ? 'Testing...' : 'Test connection'}
                  </Button>
                ) : null}
                {backendKey === 'home-assistant' ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={smartHomeAvailabilityQuery.isFetching || !model.smartHomeAvailable}
                    onClick={(event) => {
                      handleCardActionClick(event);
                      model.setSmartHomePreviewOpen(true);
                    }}
                    onKeyDown={handleCardActionKeyDown}
                  >
                    {smartHomeAvailabilityQuery.isFetching
                      ? 'Checking Smart Home...'
                      : 'List entities'}
                  </Button>
                ) : null}
              </div>
            </div>
            {effectiveLastHealthResult ? (
              <div
                role={lastHealthOk ? 'status' : 'alert'}
                className={`rounded-xl border p-4 ${
                  lastHealthOk
                    ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-400/25 dark:bg-emerald-500/10'
                    : 'border-red-200 bg-red-50 dark:border-red-400/25 dark:bg-red-500/10'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-lg border',
                        lastHealthOk
                          ? 'border-emerald-200 bg-white/75 text-emerald-700 dark:border-emerald-300/20 dark:bg-slate-950/45 dark:text-emerald-200'
                          : 'border-red-200 bg-white/75 text-red-700 dark:border-red-300/20 dark:bg-slate-950/45 dark:text-red-200'
                      )}
                    >
                      {lastHealthOk ? (
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                      ) : (
                        <CircleAlert className="size-4" aria-hidden="true" />
                      )}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-neutral-900 dark:text-slate-100">
                        {lastHealthOk ? 'Connection healthy' : 'Connection test failed'}
                      </p>
                      <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
                        {lastHealthOk
                          ? 'Backend health check succeeded for the saved connector credential.'
                          : toStringValue(effectiveLastHealthResult.error) ||
                            'Backend health check failed.'}
                      </p>
                      {healthFailureHint ? (
                        <p className="mt-2 text-sm font-medium text-amber-800 dark:text-amber-200">
                          {healthFailureHint}
                        </p>
                      ) : null}
                      <p className="mt-2 text-xs text-neutral-500 dark:text-slate-400">
                        {historyItems[0]
                          ? `Tested ${formatShortTimestamp(historyItems[0].startedAt ?? historyItems[0].completedAt ?? null)}`
                          : 'Test completed in this session'}
                      </p>
                    </div>
                  </div>
                  <Badge variant={lastHealthOk ? 'successful' : 'failed'}>
                    {lastHealthOk ? 'Healthy' : 'Failed'}
                  </Badge>
                </div>
                {'audit_execution_id' in effectiveLastHealthResult ? (
                  <p className="mt-3 text-xs text-neutral-500 dark:text-slate-400">
                    Audit execution: {toStringValue(effectiveLastHealthResult.audit_execution_id)}
                  </p>
                ) : null}
              </div>
            ) : null}
            {hasCredentials ? (
              <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-slate-950/70">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                      Recent test history
                    </p>
                    <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
                      Latest backend audit runs for this connector credential.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={(event) => {
                      handleCardActionClick(event);
                      void historyQuery.refetch();
                    }}
                    onKeyDown={handleCardActionKeyDown}
                    disabled={historyQuery.isFetching}
                  >
                    {historyQuery.isFetching ? 'Refreshing...' : 'Refresh'}
                  </Button>
                </div>
                {historyQuery.isLoading ? (
                  <p className="mt-3 text-sm text-neutral-500 dark:text-slate-400">
                    Loading connector history…
                  </p>
                ) : historyQuery.isError ? (
                  <p className="mt-3 text-sm text-red-600">{historyQuery.error.message}</p>
                ) : historyItems.length > 0 ? (
                  <div className="mt-4 space-y-3">
                    {historyItems.slice(0, 3).map((item) => (
                      <div
                        key={item.executionId}
                        className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-3 dark:border-white/10 dark:bg-white/4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                              {formatShortTimestamp(item.startedAt ?? item.completedAt ?? null)}
                            </p>
                            <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                              {item.executionId}
                            </p>
                          </div>
                          <Badge
                            variant={
                              item.status === 'completed'
                                ? 'successful'
                                : item.status === 'failed'
                                  ? 'failed'
                                  : 'outline'
                            }
                          >
                            {item.status}
                          </Badge>
                        </div>
                        {item.error ? (
                          <p className="mt-2 text-sm text-red-600">{item.error}</p>
                        ) : (
                          <p className="mt-2 text-sm text-neutral-600 dark:text-slate-300">
                            No error recorded.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-neutral-500 dark:text-slate-400">
                    No test runs recorded yet for this connector credential.
                  </p>
                )}
              </div>
            ) : null}
          </CardContent>
        ) : (
          <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-(--agency-shell-border) px-5 pb-4 pt-4 sm:px-5 sm:pb-4 sm:pt-4">
            <div>
              <p className="text-xs font-medium text-(--agency-shell-text)">
                {hasCredentials
                  ? lastHealthResult
                    ? lastHealthResult.ok === true
                      ? 'Latest test passed'
                      : 'Latest test failed'
                    : cardReadinessState === 'healthy'
                      ? 'Last saved test passed'
                      : cardReadinessState === 'failing'
                        ? 'Last saved test failed'
                        : 'Connection has not been tested'
                  : 'Setup guide available'}
              </p>
              <p className="mt-0.5 text-xs text-(--agency-shell-muted)">
                {hasCredentials
                  ? 'Open for instances, credential settings, and test history.'
                  : setupSupported
                    ? 'Ready to connect — review requirements or start setup now.'
                    : 'Guide only — verified OneCLI activation is not available yet.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {hasCredentials && healthSupported ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={healthMutation.isPending}
                  onClick={() => healthMutation.mutate()}
                >
                  {healthMutation.isPending ? 'Testing...' : 'Test connection'}
                </Button>
              ) : null}
              {!hasCredentials ? (
                <Button
                  type="button"
                  size="sm"
                  className="agency-gradient text-white hover:brightness-105"
                  onClick={() => void openSetupDialog('new')}
                >
                  {setupSupported ? 'Set up connector' : 'View setup guide'}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onSelect(provider.id)}
                >
                  Manage
                </Button>
              )}
            </div>
          </CardContent>
        )}
      </Card>

      <ConnectorSetupDialog model={model} />
      <ConnectorEntityPreview model={model} />
    </>
  );
}
