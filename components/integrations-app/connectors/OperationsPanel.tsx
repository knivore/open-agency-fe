import { useQuery, useMutation } from '@tanstack/react-query';
import { Activity } from 'lucide-react';
import type {
  ConnectorHealthHistoryPayload,
  IntegrationProvider,
  PlannedIntegrationState,
} from '@/types/integrations';
import { cn } from '@/lib/utils';
import { type OperationsFilter, OPERATIONS_PAGE_SIZE } from './operations';
import {
  persistOperationsFilterParam,
  openIntegrationConnector,
} from '../categories/categoryState';
import { Badge } from '../../library/shadcn/badge';
import { Button } from '../../library/shadcn/button';
import { connectorFailureHint, toStringValue, formatShortTimestamp } from './format';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '../../library/shadcn/accordion';

export function OperationsPanel({
  showSummary = true,
  aggregateHistoryQuery,
  mappedCredentialIds,
  healthyConnectorCount,
  failingConnectorCount,
  neverTestedConnectorCount,
  operationsFilter,
  setOperationsFilter,
  filteredOperationalItems,
  matchingOperationalItems,
  operationsVisibleCount,
  setOperationsVisibleCount,
  operationsLastTestResult,
  operationsTestMutation,
  operationsBulkTestMutation,
  refreshOperationsQueue,
  credentialProviderById,
  categoryNameById,
}: {
  showSummary?: boolean;
  aggregateHistoryQuery: ReturnType<typeof useQuery<ConnectorHealthHistoryPayload>>;
  mappedCredentialIds: string[];
  healthyConnectorCount: number;
  failingConnectorCount: number;
  neverTestedConnectorCount: number;
  operationsFilter: OperationsFilter;
  setOperationsFilter: (filter: OperationsFilter) => void;
  filteredOperationalItems: Array<{
    provider: IntegrationProvider;
    credentialId: string;
    latestItem: ConnectorHealthHistoryPayload['items'][number] | null;
    state: Exclude<OperationsFilter, 'all'>;
    timestamp: string | null;
  }>;
  matchingOperationalItems: Array<{
    provider: IntegrationProvider;
    credentialId: string;
    latestItem: ConnectorHealthHistoryPayload['items'][number] | null;
    state: Exclude<OperationsFilter, 'all'>;
    timestamp: string | null;
  }>;
  operationsVisibleCount: number;
  setOperationsVisibleCount: (value: number | ((current: number) => number)) => void;
  operationsLastTestResult: Record<string, Record<string, unknown>>;
  operationsTestMutation: ReturnType<typeof useMutation<Record<string, unknown>, Error, string>>;
  operationsBulkTestMutation: ReturnType<
    typeof useMutation<
      Array<{
        credentialId: string;
        ok: boolean;
        result?: Record<string, unknown>;
        error?: string;
      }>,
      Error,
      string[]
    >
  >;
  refreshOperationsQueue: () => Promise<void>;
  credentialProviderById: Map<string, IntegrationProvider>;
  categoryNameById: Map<string, string>;
}) {
  const applyOperationsFilter = (nextFilter: OperationsFilter) => {
    setOperationsFilter(nextFilter);
    setOperationsVisibleCount(OPERATIONS_PAGE_SIZE);
    persistOperationsFilterParam(nextFilter);
  };

  return (
    <div
      className={cn(
        showSummary
          ? 'rounded-2xl border border-neutral-200 bg-white px-5 py-5 dark:border-white/10 dark:bg-white/5'
          : 'bg-transparent'
      )}
    >
      {showSummary ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                Connector operations
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
                Latest backend health state across configured OneCLI setup connectors.
              </p>
            </div>
            {aggregateHistoryQuery.isLoading || aggregateHistoryQuery.isFetching ? (
              <Badge variant="outline">Refreshing…</Badge>
            ) : null}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                Credential-backed
              </p>
              <p
                data-testid="operations-credential-backed-count"
                className="mt-2 text-2xl font-semibold text-neutral-900 dark:text-slate-100"
              >
                {mappedCredentialIds.length}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-300/20 dark:bg-emerald-500/10">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-200">
                Healthy
              </p>
              <p
                data-testid="operations-healthy-count"
                className="mt-2 text-2xl font-semibold text-emerald-900 dark:text-emerald-100"
              >
                {healthyConnectorCount}
              </p>
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 dark:border-red-300/20 dark:bg-red-500/10">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-red-700 dark:text-red-200">
                Failing
              </p>
              <p
                data-testid="operations-failing-count"
                className="mt-2 text-2xl font-semibold text-red-900 dark:text-red-100"
              >
                {failingConnectorCount}
              </p>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                Never tested
              </p>
              <p
                data-testid="operations-never-tested-count"
                className="mt-2 text-2xl font-semibold text-neutral-900 dark:text-slate-100"
              >
                {neverTestedConnectorCount}
              </p>
            </div>
          </div>
        </>
      ) : null}

      <div className={showSummary ? 'mt-5' : undefined}>
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
          <div>
            <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
              Recent connector runs
            </p>
            <p className="mt-1 text-sm text-neutral-600 dark:text-slate-300">
              Latest connector test result per saved connector credential.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refreshOperationsQueue()}
              disabled={aggregateHistoryQuery.isFetching || mappedCredentialIds.length === 0}
            >
              Refresh all
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => operationsBulkTestMutation.mutate(mappedCredentialIds)}
              disabled={operationsBulkTestMutation.isPending || mappedCredentialIds.length === 0}
            >
              {operationsBulkTestMutation.isPending
                ? 'Testing all...'
                : 'Test all credential-backed'}
            </Button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { key: 'all', label: 'All', count: mappedCredentialIds.length },
            { key: 'failing', label: 'Failing', count: failingConnectorCount },
            { key: 'healthy', label: 'Healthy', count: healthyConnectorCount },
            { key: 'never-tested', label: 'Never tested', count: neverTestedConnectorCount },
          ].map((filter) => (
            <Button
              key={filter.key}
              type="button"
              data-testid={`operations-filter-${filter.key}`}
              variant={operationsFilter === filter.key ? 'default' : 'outline'}
              size="sm"
              onClick={() => applyOperationsFilter(filter.key as OperationsFilter)}
              className={
                operationsFilter === filter.key
                  ? 'agency-gradient text-white hover:brightness-105'
                  : ''
              }
            >
              {filter.label} ({filter.count})
            </Button>
          ))}
        </div>
        {filteredOperationalItems.length > 0 ? (
          <div className="mt-4 space-y-3">
            {filteredOperationalItems.map((item) => {
              const provider = item.provider ?? credentialProviderById.get(item.credentialId);
              const lastTestResult = operationsLastTestResult[item.credentialId] ?? null;
              const lastTestOk = lastTestResult?.ok === true;
              const persistedFailureHint = connectorFailureHint(item.latestItem?.error);
              const immediateFailureError = lastTestOk
                ? null
                : toStringValue(lastTestResult?.error);
              const immediateFailureHint = connectorFailureHint(immediateFailureError);
              const planned = provider?.raw as PlannedIntegrationState | undefined;
              return (
                <div
                  key={`${provider?.id ?? item.credentialId}-${item.latestItem?.executionId ?? 'never-tested'}`}
                  data-testid={`operations-row-${item.credentialId}`}
                  className="flex flex-col items-start justify-between gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 sm:flex-row sm:items-center dark:border-white/10 dark:bg-white/5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                      {provider?.name ?? item.latestItem?.credentialName}
                    </p>
                    <div
                      data-testid={`operations-row-meta-${item.credentialId}`}
                      className="mt-2 flex flex-wrap gap-2"
                    >
                      {provider ? (
                        <Badge variant="outline">
                          {categoryNameById.get(provider.categoryId) ?? provider.categoryId}
                        </Badge>
                      ) : null}
                      {planned?.backendKey ? (
                        <Badge variant="outline">Key: {planned.backendKey}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                      {formatShortTimestamp(item.timestamp)}
                    </p>
                    {item.latestItem?.error ? (
                      <div className="mt-2 space-y-1">
                        <p className="text-sm text-red-600">{item.latestItem.error}</p>
                        {persistedFailureHint ? (
                          <p className="text-sm text-amber-700 dark:text-amber-200">
                            {persistedFailureHint}
                          </p>
                        ) : null}
                      </div>
                    ) : item.state === 'never-tested' ? (
                      <p className="mt-2 text-sm text-neutral-600">
                        No connector test runs recorded yet.
                      </p>
                    ) : null}
                    {lastTestResult ? (
                      <div className="mt-2 space-y-1">
                        <p
                          className={`text-sm ${lastTestOk ? 'text-emerald-700' : 'text-red-600'}`}
                        >
                          {lastTestOk
                            ? `Latest queue test succeeded${lastTestResult.audit_execution_id ? ` · ${toStringValue(lastTestResult.audit_execution_id)}` : ''}`
                            : immediateFailureError || 'Latest queue test failed.'}
                        </p>
                        {immediateFailureHint ? (
                          <p className="text-sm text-amber-700 dark:text-amber-200">
                            {immediateFailureHint}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <Badge
                      variant={
                        item.state === 'healthy'
                          ? 'successful'
                          : item.state === 'failing'
                            ? 'failed'
                            : 'outline'
                      }
                    >
                      {item.state}
                    </Badge>
                    {provider ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={
                            operationsTestMutation.isPending &&
                            operationsTestMutation.variables === item.credentialId
                          }
                          onClick={() => operationsTestMutation.mutate(item.credentialId)}
                        >
                          {operationsTestMutation.isPending &&
                          operationsTestMutation.variables === item.credentialId
                            ? 'Testing...'
                            : 'Test now'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openIntegrationConnector(provider.categoryId, provider.id)}
                        >
                          Open
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {matchingOperationalItems.length > OPERATIONS_PAGE_SIZE ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {filteredOperationalItems.length < matchingOperationalItems.length ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setOperationsVisibleCount((current) => current + OPERATIONS_PAGE_SIZE)
                    }
                  >
                    Show more
                  </Button>
                ) : null}
                {operationsVisibleCount > OPERATIONS_PAGE_SIZE ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setOperationsVisibleCount(OPERATIONS_PAGE_SIZE)}
                  >
                    Show less
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="mt-4 text-sm text-neutral-500">
            {mappedCredentialIds.length > 0
              ? 'No connectors match this operations filter.'
              : 'No credential-backed OneCLI setup connectors yet.'}
          </p>
        )}
      </div>
    </div>
  );
}

export function ConnectorHealth({
  configured,
  healthy,
  failing,
  untested,
  refreshing,
  children,
}: {
  configured: number;
  healthy: number;
  failing: number;
  untested: number;
  refreshing: boolean;
  children: React.ReactNode;
}) {
  return configured > 0 ? (
    <Accordion
      type="single"
      collapsible
      defaultValue={failing > 0 ? 'connector-health' : undefined}
      className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-950/45 dark:shadow-none"
    >
      <AccordionItem value="connector-health" className="border-0">
        <AccordionTrigger className="px-4 py-3.5 text-left hover:no-underline sm:px-5">
          <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                <Activity className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-neutral-950 dark:text-slate-50">
                  Connector health
                </p>
                <p className="mt-0.5 text-xs font-normal text-neutral-500 dark:text-slate-400">
                  Review saved connector tests and rerun checks when needed.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pr-1">
              <Badge variant="outline" className="gap-1">
                <span data-testid="operations-credential-backed-count">{configured}</span>{' '}
                configured
              </Badge>
              <Badge variant="successful" className="gap-1">
                <span data-testid="operations-healthy-count">{healthy}</span> healthy
              </Badge>
              <Badge variant={failing > 0 ? 'failed' : 'outline'} className="gap-1">
                <span data-testid="operations-failing-count">{failing}</span> failing
              </Badge>
              <Badge variant="outline" className="gap-1">
                <span data-testid="operations-never-tested-count">{untested}</span> untested
              </Badge>
              {refreshing ? <Badge variant="secondary">Refreshing…</Badge> : null}
            </div>
          </div>
        </AccordionTrigger>
        <AccordionContent
          forceMount
          contentClassName="data-[state=closed]:hidden"
          className="border-t border-neutral-200 px-4 pt-4 sm:px-5 dark:border-white/10"
        >
          {children}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  ) : null;
}
