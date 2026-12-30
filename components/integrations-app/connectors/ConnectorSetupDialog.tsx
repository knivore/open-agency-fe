import { PlugZap } from 'lucide-react';
import { AppDialog } from '@/components/app-shell/AppOverlay';
import { FormField, FieldFeedback } from '@/components/app-shell/FormSection';
import { ErrorAlert, LoadingCard } from '@/components/agent-app/StatePanels';
import type { ConnectorSetup } from './useConnectorSetup';
import { DialogClose } from '../../library/shadcn/dialog';
import { Button } from '../../library/shadcn/button';
import { Input } from '../../library/shadcn/input';
import {
  formatSmartHomePreviewError,
  smartHomeEntityFriendlyName,
  smartHomeEntityAreaName,
} from './format';
import { Badge } from '../../library/shadcn/badge';
import WhatsAppNotificationSetup from '../WhatsAppNotificationSetup';
import { ConnectorSetupGuide } from './ConnectorSetupGuide';
import { ConnectorSetupFields } from './ConnectorSetupFields';

export function ConnectorEntityPreview({ model }: { model: ConnectorSetup }) {
  const {
    smartHomePreviewOpen,
    setSmartHomePreviewOpen,
    smartHomeEntitiesQuery,
    fieldIdPrefix,
    smartHomePreviewDomain,
    setSmartHomePreviewDomain,
    smartHomeAvailable,
    smartHomeAvailabilityQuery,
  } = model;
  return (
    <AppDialog
      open={smartHomePreviewOpen}
      onOpenChange={setSmartHomePreviewOpen}
      busy={smartHomeEntitiesQuery.isFetching}
      size="md"
      icon={<PlugZap className="size-4" aria-hidden="true" />}
      title="Smart Home entity preview"
      description="Run a read-only smoke check against the live home backend before relying on ambient-home actions."
      bodyClassName="flex flex-col gap-4"
      footer={
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={smartHomeEntitiesQuery.isFetching}>
            Close preview
          </Button>
        </DialogClose>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <FormField label="Domain filter" htmlFor={fieldIdPrefix + '-field-1'}>
            <Input
              id={fieldIdPrefix + '-field-1'}
              aria-label="Smart Home domain filter"
              placeholder="light, sensor, camera, lock"
              value={smartHomePreviewDomain}
              onChange={(event) => setSmartHomePreviewDomain(event.target.value)}
            />
          </FormField>
          <div className="flex items-end">
            <Button
              type="button"
              variant="outline"
              disabled={smartHomeEntitiesQuery.isFetching}
              onClick={() => void smartHomeEntitiesQuery.refetch()}
            >
              {smartHomeEntitiesQuery.isFetching ? 'Refreshing...' : 'Refresh preview'}
            </Button>
          </div>
        </div>
        {!smartHomeAvailable ? (
          <ErrorAlert
            title="Smart Home module unavailable"
            message={
              smartHomeAvailabilityQuery.data?.reason ??
              'The paired backend does not expose the Smart Home module right now.'
            }
          />
        ) : smartHomeEntitiesQuery.isLoading ? (
          <LoadingCard
            title="Loading entities"
            description="Requesting the current home entity list from the backend."
          />
        ) : smartHomeEntitiesQuery.isError ? (
          <ErrorAlert
            title="Smart Home preview failed"
            message={formatSmartHomePreviewError(smartHomeEntitiesQuery.error)}
          />
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-3">
              <p className="text-sm font-medium text-neutral-900">
                {smartHomeEntitiesQuery.data?.count ?? 0} entities returned
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                This comes from `GET /api/smart-home/entities` on the backend, not from the fallback
                registry.
              </p>
            </div>
            <div className="space-y-2">
              {(smartHomeEntitiesQuery.data?.items ?? []).slice(0, 20).map((entity) => (
                <div
                  key={entity.entity_id}
                  className="rounded-lg border border-neutral-200 bg-white px-3 py-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-neutral-900">
                        {smartHomeEntityFriendlyName(entity)}
                      </p>
                      <p className="mt-1 font-mono text-xs text-neutral-500">{entity.entity_id}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">state: {entity.state}</Badge>
                      {smartHomeEntityAreaName(entity) ? (
                        <Badge variant="secondary">{smartHomeEntityAreaName(entity)}</Badge>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {(smartHomeEntitiesQuery.data?.items ?? []).length === 0 ? (
              <p className="text-sm text-neutral-500">No entities matched the current filter.</p>
            ) : null}
          </div>
        )}
      </div>
    </AppDialog>
  );
}

export function ConnectorSetupDialog({ model }: { model: ConnectorSetup }) {
  const {
    isOpen,
    setIsOpen,
    setupBusy,
    setSaveError,
    setupDirty,
    resetSetupForm,
    isUpdateMode,
    provider,
    backendKey,
    setupSession,
    setupSessionCompleted,
    abandonSetupMutation,
    completionAvailable,
    completeInstallationMutation,
    schemaQuery,
    missingRequiredMetadata,
    setupSessionExpired,
    saveMutation,
    name,
    canStartSetup,
    setupSupported,
    setNameTouched,
    existingCredentialQuery,
    saveError,
  } = model;
  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open && !setupBusy) {
          setSaveError(null);
        }
      }}
      dirty={setupDirty}
      busy={setupBusy}
      onDiscard={resetSetupForm}
      size="xl"
      title={isUpdateMode ? `Update ${provider.name} credential` : `Set up ${provider.name}`}
      description={
        isUpdateMode
          ? 'Review the saved connection details, update only what changed, then test the connection.'
          : backendKey === 'whatsapp-personal'
            ? 'Scan the QR on your phone, confirm the test, then enable alerts.'
            : 'Follow the guided handoff to create a secure connector credential.'
      }
      icon={<PlugZap className="size-4" aria-hidden="true" />}
      footer={
        <>
          {setupSession && !setupSessionCompleted ? (
            <Button
              type="button"
              variant="outline"
              disabled={setupBusy}
              onClick={() => abandonSetupMutation.mutate()}
            >
              {abandonSetupMutation.isPending ? 'Abandoning...' : 'Abandon setup'}
            </Button>
          ) : null}
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={setupBusy}>
              {setupSession ? 'Finish later' : 'Cancel'}
            </Button>
          </DialogClose>
          <Button
            hidden={backendKey === 'whatsapp-personal'}
            type="button"
            className="agency-gradient text-white hover:brightness-105"
            disabled={
              ['telegram-bot', 'whatsapp-cloud-api'].includes(backendKey) && setupSessionCompleted
                ? false
                : completionAvailable
                  ? completeInstallationMutation.isPending ||
                    schemaQuery.isLoading ||
                    missingRequiredMetadata ||
                    setupSessionExpired
                  : saveMutation.isPending ||
                    schemaQuery.isLoading ||
                    !name.trim() ||
                    !canStartSetup ||
                    missingRequiredMetadata ||
                    (!isUpdateMode && !setupSupported)
            }
            onClick={() => {
              if (
                ['telegram-bot', 'whatsapp-cloud-api'].includes(backendKey) &&
                setupSessionCompleted
              ) {
                setIsOpen(false);
                return;
              }
              setNameTouched(true);
              if (!name.trim()) return;
              completionAvailable ? completeInstallationMutation.mutate() : saveMutation.mutate();
            }}
          >
            {['telegram-bot', 'whatsapp-cloud-api'].includes(backendKey) && setupSessionCompleted
              ? 'Done'
              : completionAvailable
                ? setupSessionExpired
                  ? 'Session expired'
                  : completeInstallationMutation.isPending
                    ? 'Verifying...'
                    : 'Verify and activate'
                : saveMutation.isPending
                  ? isUpdateMode
                    ? 'Saving...'
                    : 'Starting...'
                  : isUpdateMode
                    ? 'Update credential'
                    : setupSupported
                      ? 'Start OneCLI setup'
                      : 'Guide only'}
          </Button>
        </>
      }
    >
      {backendKey === 'whatsapp-personal' ? (
        <WhatsAppNotificationSetup mode="personal" />
      ) : schemaQuery.isLoading ||
        schemaQuery.isFetching ||
        existingCredentialQuery.isLoading ||
        existingCredentialQuery.isFetching ? (
        <LoadingCard
          title="Connector schema"
          description="Loading connector credential requirements."
        />
      ) : (
        <div className="flex flex-col gap-3">
          <ConnectorSetupGuide model={model} />
          <ConnectorSetupFields model={model} />
          {missingRequiredMetadata ? (
            <FieldFeedback error="Complete every required field before continuing." />
          ) : null}
          {saveError ? <FieldFeedback error={saveError} /> : null}
        </div>
      )}
    </AppDialog>
  );
}
