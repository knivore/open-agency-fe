import { ExternalLink, RefreshCw, Info, Copy } from 'lucide-react';
import { buildOneCLIConnectionsUrl } from '@/lib/integrations/onecliNavigation';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { FormField } from '@/components/app-shell/FormSection';
import type { ConnectorSetup } from './useConnectorSetup';
import { Badge } from '../../library/shadcn/badge';
import { formatDisplayLabel } from './format';
import { Button } from '../../library/shadcn/button';
import { Input } from '../../library/shadcn/input';

export function ConnectorSetupFields({ model }: { model: ConnectorSetup }) {
  const {
    setupSession,
    setupMinutesRemaining,
    setupSessionExpired,
    latestInstallation,
    setupUrl,
    onecliEmbedIsolated,
    backendKey,
    provider,
    onecliFrameLoaded,
    effectiveCapability,
    setOneCLIFrameLoaded,
    trustedOneCLIAppUrl,
    onecliGenericSecretGuide,
    onecliSetupGuide,
    onecliCopyRows,
    copyOneCLIValue,
    selectedInstallation,
    installationsQuery,
    completeInstallationMutation,
    queryClient,
    completionAvailable,
    setupSupported,
    requiredMetadata,
    fieldIdPrefix,
    metadataValues,
    setMetadataValues,
    saveMutation,
    productionWebhookMetadata,
    missingProductionWebhookMetadata,
    instanceIdentityMetadata,
    ownershipNotes,
  } = model;
  return (
    <>
      {' '}
      {setupSession ? (
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-slate-950/70">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                OneCLI setup
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-slate-300">
                Open Agency verifies the matching resource through OneCLI&apos;s metadata API and
                stores only its reference plus non-secret metadata.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {setupMinutesRemaining !== null ? (
                <Badge variant={setupSessionExpired ? 'destructive' : 'outline'}>
                  {setupSessionExpired
                    ? 'Session expired'
                    : `${setupMinutesRemaining} min remaining`}
                </Badge>
              ) : null}
              <Badge variant={latestInstallation?.status === 'active' ? 'successful' : 'outline'}>
                {latestInstallation
                  ? formatDisplayLabel(latestInstallation.status)
                  : 'Session ready'}
              </Badge>
            </div>
          </div>
          {setupSession && setupUrl && onecliEmbedIsolated ? (
            <section
              data-testid={`onecli-embedded-setup-${backendKey}`}
              className="overflow-hidden rounded-xl border border-sky-200 bg-white shadow-sm dark:border-sky-400/25 dark:bg-slate-950"
              aria-labelledby={`${provider.id}-onecli-embedded-title`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sky-100 bg-sky-50/70 px-4 py-3 dark:border-sky-400/15 dark:bg-sky-500/8">
                <div>
                  <p
                    id={`${provider.id}-onecli-embedded-title`}
                    className="text-sm font-semibold text-sky-950 dark:text-sky-100"
                  >
                    Secure OneCLI workspace
                  </p>
                  <p className="mt-1 max-w-3xl text-xs leading-5 text-sky-800 dark:text-sky-200">
                    Enter provider secrets inside this OneCLI frame. Because OneCLI is a separate
                    origin, Open Agency cannot read the credential fields or their values.
                  </p>
                </div>
                <Button asChild type="button" variant="outline" size="sm">
                  <a href={setupUrl} target="_blank" rel="noreferrer">
                    Open in OneCLI
                    <ExternalLink className="ml-2 size-3.5" aria-hidden="true" />
                  </a>
                </Button>
              </div>
              <div className="relative min-h-[32rem] bg-white dark:bg-slate-950">
                {!onecliFrameLoaded ? (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/92 px-6 text-center dark:bg-slate-950/92">
                    <div>
                      <RefreshCw
                        className="mx-auto size-5 animate-spin text-sky-600"
                        aria-hidden="true"
                      />
                      <p className="mt-3 text-sm font-medium text-neutral-800 dark:text-slate-100">
                        Loading OneCLI securely…
                      </p>
                      <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                        If the workspace does not appear, use Open in OneCLI above.
                      </p>
                    </div>
                  </div>
                ) : null}
                <iframe
                  src={setupUrl}
                  title={`${provider.name} secure setup in OneCLI`}
                  className="h-[32rem] w-full border-0 bg-white"
                  sandbox={
                    effectiveCapability.onecliAppId
                      ? 'allow-forms allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox'
                      : 'allow-forms allow-scripts allow-same-origin'
                  }
                  allow="clipboard-write"
                  referrerPolicy="no-referrer"
                  onLoad={() => setOneCLIFrameLoaded(true)}
                />
              </div>
            </section>
          ) : setupSession && setupUrl ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-100">
              <p className="font-medium">OneCLI origin is not trusted</p>
              <p className="mt-1 text-xs leading-5 text-amber-900 dark:text-amber-200">
                This setup URL does not exactly match the configured, isolated OneCLI origin or
                would downgrade an HTTPS page. It is not embedded.
              </p>
              <Button asChild type="button" variant="outline" size="sm" className="mt-3">
                <a
                  href={buildOneCLIConnectionsUrl(trustedOneCLIAppUrl)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open configured OneCLI
                  <ExternalLink className="ml-2 size-3.5" aria-hidden="true" />
                </a>
              </Button>
            </div>
          ) : null}
          {!effectiveCapability.onecliAppId ? (
            <div className="rounded-lg border border-neutral-200 bg-white px-3 py-3 dark:border-white/10 dark:bg-white/4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                    Copy into OneCLI
                  </p>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-slate-300">
                    In OneCLI, open Connections, Custom, Generic Secret and fill the form with these
                    values. Secret rows are not copied from Open Agency; paste those values from the
                    integration provider.
                  </p>
                </div>
                {!setupSession ? (
                  <Badge variant="outline">Start setup for device code</Badge>
                ) : null}
              </div>
              {onecliGenericSecretGuide.notes.length > 0 ? (
                <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-200">
                  <div className="flex items-start gap-2">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
                    <div className="space-y-2">
                      <p className="font-medium text-amber-950 dark:text-amber-100">Setup notes</p>
                      <ul className="space-y-2">
                        {onecliGenericSecretGuide.notes.map((note) => (
                          <li key={note} className="flex gap-2">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500 dark:bg-amber-300" />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : null}
              {onecliSetupGuide.options?.length ? (
                <div
                  data-testid={`connector-setup-options-${backendKey}`}
                  className="mt-3 rounded-md border border-cyan-200 bg-cyan-50 px-3 py-3 dark:border-cyan-400/30 dark:bg-cyan-500/10"
                >
                  <div className="flex items-start gap-2">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-300" />
                    <div className="space-y-3">
                      <div>
                        <p className="text-xs font-medium text-cyan-950 dark:text-cyan-100">
                          Connection modes
                        </p>
                        <p className="mt-1 text-xs text-cyan-900 dark:text-cyan-200">
                          This connector supports more than one operator-facing setup path. Open
                          Agency should still normalize all successful flows back to the same
                          backend credential model.
                        </p>
                      </div>
                      <div className="grid gap-2 md:grid-cols-2">
                        {onecliSetupGuide.options.map((option) => (
                          <div
                            key={option.id}
                            data-testid={`connector-setup-option-${option.id}`}
                            className="rounded-md border border-cyan-200 bg-white px-3 py-3 dark:border-cyan-400/20 dark:bg-slate-950/75"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                                {option.name}
                              </p>
                              <Badge variant="outline" className="text-[11px]">
                                {option.authModel}
                              </Badge>
                            </div>
                            <p className="mt-2 text-xs leading-5 text-neutral-600 dark:text-slate-300">
                              {option.summary}
                            </p>
                            {option.fields.length > 0 ? (
                              <p className="mt-2 text-xs text-neutral-500 dark:text-slate-400">
                                Fields: {option.fields.map((field) => field.label).join(', ')}
                              </p>
                            ) : null}
                            {option.notes?.length ? (
                              <ul className="mt-2 space-y-1 text-xs text-neutral-600 dark:text-slate-300">
                                {option.notes.map((note) => (
                                  <li key={note} className="flex gap-2">
                                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-500 dark:bg-cyan-300" />
                                    <span>{note}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
              <div className="mt-3 space-y-2">
                {onecliCopyRows.map((row) => (
                  <div
                    key={row.id}
                    data-testid={`onecli-copy-row-${row.id}`}
                    className="grid gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 dark:border-white/10 dark:bg-slate-950/78 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)_auto]"
                  >
                    <div className="min-w-0">
                      <p className="wrap-break-word font-mono text-xs font-semibold text-neutral-900 dark:text-slate-100">
                        {row.label}
                      </p>
                      <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                        {row.description}
                      </p>
                    </div>
                    <p className="min-w-0 break-all rounded border border-neutral-200 bg-white px-2 py-2 font-mono text-xs text-neutral-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                      {row.value}
                    </p>
                    {row.copyable ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        onClick={() => void copyOneCLIValue(row.label, row.value)}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy
                      </Button>
                    ) : (
                      <Button type="button" variant="outline" size="sm" disabled>
                        Provider secret
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-3 text-xs leading-5 text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/8 dark:text-emerald-200">
              Complete the provider&apos;s native connection flow inside OneCLI. Open Agency will
              verify a newly connected {effectiveCapability.onecliAppId} account; no credential
              fields or manual reference are copied back.
            </div>
          )}
          {(selectedInstallation ?? latestInstallation) ? (
            <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-slate-950/78">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                Installation
              </p>
              <p className="mt-1 wrap-break-word text-sm text-neutral-900 dark:text-slate-100">
                {(selectedInstallation ?? latestInstallation)?.name}
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                Status: {formatDisplayLabel((selectedInstallation ?? latestInstallation)?.status)}
              </p>
              <div className="mt-3 grid gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 dark:border-white/10 dark:bg-white/4">
                <div className="min-w-0">
                  <p className="wrap-break-word font-mono text-xs font-semibold text-neutral-900 dark:text-slate-100">
                    Installation id
                  </p>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                    Use this as the stable installation identifier for the selected connector
                    instance.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label="Installation id"
                    value={(selectedInstallation ?? latestInstallation)?.id ?? ''}
                    readOnly
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() =>
                      void copyOneCLIValue(
                        'Installation id',
                        (selectedInstallation ?? latestInstallation)?.id ?? ''
                      )
                    }
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy
                  </Button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={installationsQuery.isFetching || completeInstallationMutation.isPending}
                  onClick={() => {
                    void installationsQuery.refetch();
                    void queryClient.invalidateQueries({
                      queryKey: queryKeys.backendIntegrations(),
                    });
                  }}
                >
                  {installationsQuery.isFetching ? 'Refreshing...' : 'Refresh status'}
                </Button>
                {(selectedInstallation ?? latestInstallation)?.status === 'active' ? (
                  <Badge variant="successful">Verified and active</Badge>
                ) : (
                  <Badge variant="outline">Waiting for verification</Badge>
                )}
              </div>
              {completionAvailable ? (
                <p className="mt-3 text-xs text-neutral-500 dark:text-slate-400">
                  Finish the prefilled OneCLI flow, then choose Verify and activate. Open Agency
                  checks the session-specific resource before activation.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-sky-200 bg-sky-50/60 p-4 dark:border-sky-400/20 dark:bg-sky-500/8">
          <p className="text-sm font-medium text-sky-950 dark:text-sky-100">
            {setupSupported ? 'Ready for the secure OneCLI handoff' : 'Setup is guide-only'}
          </p>
          <p className="mt-1 text-xs leading-5 text-sky-800 dark:text-sky-200">
            {setupSupported
              ? 'Start setup to create a short-lived session. The next step opens the exact OneCLI provider flow and gives you only the non-secret values it needs.'
              : effectiveCapability.setupBlockReason ||
                'This connector does not yet have a OneCLI resource shape Open Agency can verify safely. Use the guide to prepare, but activation remains disabled.'}
          </p>
        </div>
      )}
      {requiredMetadata.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-slate-950/78">
          <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
            Required metadata
          </p>
          {requiredMetadata.map((requirement) => (
            <FormField
              label={requirement.key}
              htmlFor={fieldIdPrefix + '-metadata-1-' + requirement.key}
              key={requirement.key}
            >
              <Input
                aria-describedby={fieldIdPrefix + '-metadata-1-' + requirement.key + '-hint'}
                id={fieldIdPrefix + '-metadata-1-' + requirement.key}
                aria-label={requirement.key}
                value={metadataValues[requirement.key] ?? ''}
                onChange={(event) =>
                  setMetadataValues((current) => ({
                    ...current,
                    [requirement.key]: event.target.value,
                  }))
                }
                disabled={saveMutation.isPending || completeInstallationMutation.isPending}
              />
              <div id={fieldIdPrefix + '-metadata-1-' + requirement.key + '-hint'}>
                <p className="text-xs text-neutral-500 dark:text-slate-400">
                  {requirement.description}
                </p>
              </div>
            </FormField>
          ))}
        </div>
      ) : null}
      {productionWebhookMetadata.length > 0 ? (
        <div
          className={`space-y-3 rounded-xl border p-4 ${
            missingProductionWebhookMetadata
              ? 'border-amber-200 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-500/10'
              : 'border-neutral-200 bg-white dark:border-white/10 dark:bg-slate-950/78'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
              Production webhook verification
            </p>
            {missingProductionWebhookMetadata ? (
              <Badge
                variant="outline"
                className="border-amber-300 bg-white text-amber-800 dark:border-amber-400/30 dark:bg-white/10 dark:text-amber-200"
              >
                incomplete
              </Badge>
            ) : (
              <Badge variant="successful">ready</Badge>
            )}
          </div>
          {productionWebhookMetadata.map((requirement) => (
            <div key={requirement.key} className="space-y-2">
              <p className="text-xs text-neutral-600 dark:text-slate-300">
                {requirement.description}
              </p>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                  {requirement.key}
                </label>
                <Input
                  aria-label={requirement.key}
                  value={metadataValues[requirement.key] ?? ''}
                  onChange={(event) =>
                    setMetadataValues((current) => ({
                      ...current,
                      [requirement.key]: event.target.value,
                    }))
                  }
                  disabled={saveMutation.isPending || completeInstallationMutation.isPending}
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {instanceIdentityMetadata.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-slate-950/78">
          <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
            Instance identity
          </p>
          {instanceIdentityMetadata.map((requirement) => (
            <FormField
              label={requirement.key}
              htmlFor={fieldIdPrefix + '-metadata-2-' + requirement.key}
              key={requirement.key}
            >
              <Input
                aria-describedby={fieldIdPrefix + '-metadata-2-' + requirement.key + '-hint'}
                id={fieldIdPrefix + '-metadata-2-' + requirement.key}
                aria-label={requirement.key}
                value={metadataValues[requirement.key] ?? ''}
                onChange={(event) =>
                  setMetadataValues((current) => ({
                    ...current,
                    [requirement.key]: event.target.value,
                  }))
                }
                disabled={saveMutation.isPending || completeInstallationMutation.isPending}
              />
              <div id={fieldIdPrefix + '-metadata-2-' + requirement.key + '-hint'}>
                <p className="text-xs text-neutral-500 dark:text-slate-400">
                  {requirement.description}
                </p>
              </div>
            </FormField>
          ))}
        </div>
      ) : null}
      {ownershipNotes.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-400/20 dark:bg-sky-500/10">
          <p className="text-sm font-medium text-sky-950 dark:text-sky-100">Capability boundary</p>
          <ul className="space-y-2 text-sm text-sky-900 dark:text-sky-200">
            {ownershipNotes.map((note) => (
              <li key={note} className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 dark:bg-sky-300" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
