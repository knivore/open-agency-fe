'use client';

import { useQueryClient, useQuery, useQueries, useMutation } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useSyncExternalStore, useMemo, useState, useEffect } from 'react';
import { toast } from 'sonner';
import { ExternalLink, RefreshCw, Plug, Search, Bot } from 'lucide-react';
import Link from 'next/link';
import { getOneCLIAppUrl, buildOneCLIConnectionsUrl } from '@/lib/integrations/onecliNavigation';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type {
  IntegrationCatalogPayload,
  IntegrationCategory,
  PlannedIntegrationState,
  ConnectorHealthHistoryPayload,
  IntegrationProvider,
} from '@/types/integrations';
import { integrationsApi } from '@/lib/api/backend/integrations';
import { credentialsApi } from '@/lib/api/backend/credentials';
import { connectorsApi } from '@/lib/api/backend/connectors';
import { useRegisterAssistantPageContext } from '@/components/assistant/AssistantPageContext';
import { LoadingCard, ErrorAlert, EmptyCard } from '@/components/agent-app/StatePanels';
import PageHeader, { WorkspaceGuide } from '@/components/app-shell/PageHeader';
import { useCapabilityDraftGuard, CapabilityDraftGuard } from './CapabilityDraftGuard';
import { subscribeToStaticBrowserLocation, getServerOneCLIAppUrl } from './connectors/oneCli';
import {
  readIntegrationTabParam,
  readIntegrationConnectorParam,
  readIntegrationConnectorActionParam,
  readOperationsFilterParam,
  writeIntegrationConnectorParam,
  writeIntegrationTabParam,
} from './categories/categoryState';
import {
  type OperationsFilter,
  OPERATIONS_PAGE_SIZE,
  latestConnectorHistoryByCredential,
  connectorOperationsState,
} from './connectors/operations';
import { toStringValue } from './connectors/format';
import { plannedProviderPriorityValue } from './categories/readiness';
import { OperationsPanel, ConnectorHealth } from './connectors/OperationsPanel';
import { Button } from '../library/shadcn/button';
import { CreateToolCard } from './tools/CreateToolCard';
import { CreateMcpServerCard } from './tools/CreateMcpServerCard';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../library/shadcn/tabs';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../library/shadcn/card';
import LocalAccessSummary from './LocalAccessSummary';
import { CategoryPanel } from './categories/CategoryPanel';

function IntegrationsWorkspaceContent({ mode = 'full' }: { mode?: 'full' | 'operations' }) {
  const draftGuard = useCapabilityDraftGuard();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const integrationTabSearchParam = searchParams.get('integration-tab');
  const integrationConnectorSearchParam = searchParams.get('integration-connector');
  const integrationConnectorActionSearchParam = searchParams.get('connector-action');
  const operationsFilterSearchParam = searchParams.get('operations-filter');
  const onecliAppUrl = useSyncExternalStore(
    subscribeToStaticBrowserLocation,
    getOneCLIAppUrl,
    getServerOneCLIAppUrl
  );
  const onecliConnectionsUrl = useMemo(
    () => buildOneCLIConnectionsUrl(onecliAppUrl),
    [onecliAppUrl]
  );
  const integrationsQuery = useQuery({
    queryKey: queryKeys.backendIntegrations(),
    queryFn: (): Promise<IntegrationCatalogPayload> => integrationsApi.listCategories(),
  });
  const connectorCapabilitiesQuery = useQuery({
    queryKey: ['connectorCapabilities'],
    queryFn: () => credentialsApi.getConnectorCredentialCapabilities(),
    retry: false,
  });

  const [activeTab, setActiveTab] = useState<string | null>(() => readIntegrationTabParam());
  const [selectedConnectorId, setSelectedConnectorId] = useState<string | null>(() =>
    readIntegrationConnectorParam()
  );
  const [selectedConnectorAction, setSelectedConnectorAction] = useState<string | null>(() =>
    readIntegrationConnectorActionParam()
  );
  const [operationsFilter, setOperationsFilter] = useState<OperationsFilter>(() =>
    readOperationsFilterParam()
  );
  const [operationsVisibleCount, setOperationsVisibleCount] = useState(OPERATIONS_PAGE_SIZE);
  const [operationsLastTestResult, setOperationsLastTestResult] = useState<
    Record<string, Record<string, unknown>>
  >({});

  useEffect(() => {
    // Same-route Next links update search params without remounting this workspace.
    const timeout = window.setTimeout(() => {
      setActiveTab(integrationTabSearchParam);
      setSelectedConnectorId(integrationConnectorSearchParam);
      setSelectedConnectorAction(integrationConnectorActionSearchParam);
      setOperationsFilter(readOperationsFilterParam());
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [
    integrationTabSearchParam,
    integrationConnectorSearchParam,
    integrationConnectorActionSearchParam,
    operationsFilterSearchParam,
  ]);
  const categories = useMemo(
    () => integrationsQuery.data?.categories ?? [],
    [integrationsQuery.data]
  );
  const connectorCapabilitiesByBackendKey = useMemo(
    () => connectorCapabilitiesQuery.data?.connectors ?? {},
    [connectorCapabilitiesQuery.data]
  );
  const plannedProviders = useMemo(
    () =>
      categories.flatMap((category) => (category.status === 'planned' ? category.providers : [])),
    [categories]
  );
  const categoryNameById = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories]
  );
  const mappedCredentialIds = useMemo(
    () =>
      plannedProviders
        .flatMap(
          (provider) =>
            (provider.raw as PlannedIntegrationState | undefined)?.matchedCredentialIds ?? []
        )
        .filter((value, index, array) => Boolean(value) && array.indexOf(value) === index),
    [plannedProviders]
  );
  const aggregateHistoryQuery = useQuery({
    queryKey: ['aggregateConnectorHistory', mappedCredentialIds.join(',')],
    queryFn: (): Promise<ConnectorHealthHistoryPayload> =>
      connectorsApi.getAggregateConnectorHistory({ limit: 200 }),
    enabled: mappedCredentialIds.length > 0,
    retry: false,
  });
  const aggregateLatestHistoryByCredentialId = useMemo(
    () => latestConnectorHistoryByCredential(aggregateHistoryQuery.data?.items ?? []),
    [aggregateHistoryQuery.data]
  );
  const latestCredentialHistoryQueries = useQueries({
    queries: mappedCredentialIds.map((credentialId) => ({
      queryKey: ['connectorLatestHistory', credentialId],
      queryFn: (): Promise<ConnectorHealthHistoryPayload> =>
        connectorsApi.getConnectorHistory(credentialId, { limit: 1 }),
      enabled: Boolean(credentialId),
      retry: false,
    })),
  });
  const latestCredentialHistoryByCredentialId = useMemo(() => {
    const latest = new Map<string, ConnectorHealthHistoryPayload['items'][number]>();

    latestCredentialHistoryQueries.forEach((query, index) => {
      const credentialId = mappedCredentialIds[index];
      const latestItem = query.data?.items?.[0] ?? null;
      if (credentialId && latestItem) {
        latest.set(credentialId, latestItem);
      }
    });

    return latest;
  }, [latestCredentialHistoryQueries, mappedCredentialIds]);
  const credentialBackedProviders = useMemo(
    () =>
      plannedProviders.filter(
        (provider) =>
          ((provider.raw as PlannedIntegrationState | undefined)?.matchedCredentialIds.length ??
            0) > 0
      ),
    [plannedProviders]
  );
  const credentialProviderById = useMemo(() => {
    const map = new Map<string, IntegrationProvider>();

    credentialBackedProviders.forEach((provider) => {
      const planned = provider.raw as PlannedIntegrationState | undefined;
      (planned?.matchedCredentialIds ?? []).forEach((credentialId) => {
        if (!map.has(credentialId)) {
          map.set(credentialId, provider);
        }
      });
    });

    return map;
  }, [credentialBackedProviders]);
  const latestHistoryByCredentialId = useMemo(() => {
    const latest = new Map(aggregateLatestHistoryByCredentialId);

    // Keep operations status stable after refresh even if the aggregate history
    // query is stale or temporarily empty; each credential owns its latest run.
    latestCredentialHistoryByCredentialId.forEach((item, credentialId) => {
      latest.set(credentialId, item);
    });

    Object.entries(operationsLastTestResult).forEach(([credentialId, result]) => {
      const provider = credentialProviderById.get(credentialId);
      const planned = provider?.raw as PlannedIntegrationState | undefined;
      const ok = result.ok === true;

      // Aggregate history can lag the just-completed health check; merge a token-safe
      // optimistic item so the operations queue does not keep showing "never-tested".
      latest.set(credentialId, {
        executionId: toStringValue(result.audit_execution_id) || `connector-test-${credentialId}`,
        credentialId,
        credentialName:
          toStringValue(result.credential_name) ||
          planned?.matchedCredentialNames[0] ||
          provider?.name ||
          credentialId,
        provider: toStringValue(result.provider) || planned?.backendKey || 'unknown',
        status: ok ? 'completed' : 'failed',
        startedAt: null,
        completedAt: null,
        error: ok ? null : toStringValue(result.error) || 'Connector test failed.',
        eventTypes: [ok ? 'tool.call.completed' : 'tool.call.failed'],
      });
    });

    return latest;
  }, [
    aggregateLatestHistoryByCredentialId,
    credentialProviderById,
    latestCredentialHistoryByCredentialId,
    operationsLastTestResult,
  ]);
  const operationalItems = useMemo(
    () =>
      credentialBackedProviders
        .map((provider) => {
          const planned = provider.raw as PlannedIntegrationState | undefined;
          const credentialId = planned?.matchedCredentialIds[0] ?? '';
          const latestItem = credentialId
            ? (latestHistoryByCredentialId.get(credentialId) ?? null)
            : null;
          const state = connectorOperationsState(latestItem?.status ?? null);

          return {
            provider,
            credentialId,
            latestItem,
            state,
            timestamp: latestItem?.startedAt ?? latestItem?.completedAt ?? null,
          };
        })
        .sort((left, right) => {
          const priorityDelta =
            plannedProviderPriorityValue(left.state) - plannedProviderPriorityValue(right.state);
          if (priorityDelta !== 0) {
            return priorityDelta;
          }

          if (left.timestamp && right.timestamp) {
            return new Date(right.timestamp).getTime() - new Date(left.timestamp).getTime();
          }

          if (left.timestamp) return -1;
          if (right.timestamp) return 1;
          return left.provider.name.localeCompare(right.provider.name);
        }),
    [credentialBackedProviders, latestHistoryByCredentialId]
  );
  const matchingOperationalItems = useMemo(
    () =>
      operationalItems.filter(
        (item) => operationsFilter === 'all' || item.state === operationsFilter
      ),
    [operationalItems, operationsFilter]
  );
  const filteredOperationalItems = useMemo(
    () => matchingOperationalItems.slice(0, operationsVisibleCount),
    [matchingOperationalItems, operationsVisibleCount]
  );
  const healthyConnectorCount = useMemo(
    () =>
      mappedCredentialIds.filter(
        (credentialId) => latestHistoryByCredentialId.get(credentialId)?.status === 'completed'
      ).length,
    [latestHistoryByCredentialId, mappedCredentialIds]
  );
  const failingConnectorCount = useMemo(
    () =>
      mappedCredentialIds.filter(
        (credentialId) => latestHistoryByCredentialId.get(credentialId)?.status === 'failed'
      ).length,
    [latestHistoryByCredentialId, mappedCredentialIds]
  );
  const neverTestedConnectorCount =
    mappedCredentialIds.length - healthyConnectorCount - failingConnectorCount;
  const categoryForSelectedConnector = categories.find((category) =>
    category.providers.some((provider) => provider.id === selectedConnectorId)
  )?.id;
  const staleSelectedConnector = Boolean(
    categories.length > 0 && selectedConnectorId && !categoryForSelectedConnector
  );
  const resolvedSelectedConnectorId = staleSelectedConnector ? null : selectedConnectorId;
  const recordConnectorTestResult = (credentialId: string, result: Record<string, unknown>) => {
    setOperationsLastTestResult((current) => ({ ...current, [credentialId]: result }));
  };
  const operationsTestMutation = useMutation({
    mutationFn: async (credentialId: string) => connectorsApi.testConnector(credentialId),
    onMutate: (credentialId) => {
      setOperationsLastTestResult((current) => {
        const next = { ...current };
        delete next[credentialId];
        return next;
      });
    },
    onSuccess: async (result, credentialId) => {
      recordConnectorTestResult(credentialId, result);
      await Promise.all([
        aggregateHistoryQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ['connectorLatestHistory', credentialId] }),
        queryClient.invalidateQueries({ queryKey: ['connectorHistory', credentialId] }),
      ]);
      toast.success('Connector test completed.', { position: 'top-right' });
    },
    onError: (error, credentialId) => {
      recordConnectorTestResult(credentialId, {
        ok: false,
        error: error instanceof Error ? error.message : 'Connector test failed.',
      });
      toast.error(error instanceof Error ? error.message : 'Connector test failed.', {
        position: 'top-right',
      });
    },
  });
  const refreshOperationsQueue = async () => {
    await Promise.all([
      aggregateHistoryQuery.refetch(),
      ...mappedCredentialIds.map((credentialId) =>
        queryClient.invalidateQueries({ queryKey: ['connectorLatestHistory', credentialId] })
      ),
      ...mappedCredentialIds.map((credentialId) =>
        queryClient.invalidateQueries({ queryKey: ['connectorHistory', credentialId] })
      ),
    ]);
  };
  const operationsBulkTestMutation = useMutation({
    mutationFn: async (credentialIds: string[]) => {
      return await Promise.all(
        credentialIds.map(async (credentialId) => {
          try {
            const result = await connectorsApi.testConnector(credentialId);
            return { credentialId, ok: true as const, result };
          } catch (error) {
            return {
              credentialId,
              ok: false as const,
              error: error instanceof Error ? error.message : 'Connector test failed.',
            };
          }
        })
      );
    },
    onMutate: (credentialIds) => {
      setOperationsLastTestResult((current) => {
        const next = { ...current };
        credentialIds.forEach((credentialId) => {
          delete next[credentialId];
        });
        return next;
      });
    },
    onSuccess: async (results) => {
      setOperationsLastTestResult((current) => {
        const next = { ...current };
        results.forEach((result) => {
          next[result.credentialId] = result.ok
            ? result.result
            : {
                ok: false,
                error: result.error,
              };
        });
        return next;
      });
      await refreshOperationsQueue();
      const passed = results.filter((result) => result.ok).length;
      const failed = results.length - passed;
      toast.success(`Bulk connector test finished. ${passed} passed, ${failed} failed.`, {
        position: 'top-right',
      });
    },
  });

  useEffect(() => {
    if (staleSelectedConnector) {
      writeIntegrationConnectorParam(null);
    }
  }, [staleSelectedConnector]);

  const resolvedActiveTab =
    (categoryForSelectedConnector ??
      (categories.some((category) => category.id === activeTab) ||
      activeTab === 'overview' ||
      activeTab === 'local-access'
        ? activeTab
        : (categories.find((category) => category.id === 'custom')?.id ?? categories[0]?.id)) ??
      '') ||
    undefined;
  const connectionCategories = categories.filter(
    (category) => !['custom', 'llm-models'].includes(category.id)
  );
  const primaryTab = ['custom', 'llm-models', 'overview', 'local-access'].includes(
    resolvedActiveTab ?? ''
  )
    ? resolvedActiveTab
    : 'connections';

  function changeConnectionCategory(value: string) {
    setActiveTab(writeIntegrationTabParam(value));
    if (categoryForSelectedConnector && categoryForSelectedConnector !== value)
      setSelectedConnectorId(writeIntegrationConnectorParam(null));
  }

  function changeWorkspaceTab(value: string) {
    draftGuard.navigate(() =>
      changeConnectionCategory(
        value === 'connections' ? (connectionCategories[0]?.id ?? 'overview') : value
      )
    );
  }

  const activeCategory = categories.find((category) => category.id === resolvedActiveTab) ?? null;
  const selectedProvider =
    categories
      .flatMap((category) => category.providers)
      .find((provider) => provider.id === resolvedSelectedConnectorId) ?? null;
  const assistantPageContext = useMemo(() => {
    const allProviders = categories.flatMap((category) => category.providers);
    const selectedPlanned = selectedProvider?.raw as PlannedIntegrationState | undefined;
    const selectedCredentialId = selectedPlanned?.matchedCredentialIds?.[0] ?? null;
    const selectedEntity = selectedProvider
      ? {
          type: selectedProvider.kind === 'planned' ? 'connector' : selectedProvider.kind,
          id: selectedProvider.id,
          name: selectedProvider.name,
          categoryId: selectedProvider.categoryId,
          status: selectedProvider.status,
          kind: selectedProvider.kind,
        }
      : null;

    return {
      surface:
        mode === 'operations' ? ('integrations.operations' as const) : ('integrations' as const),
      title: mode === 'operations' ? 'Connector operations' : 'Providers and connectors',
      description:
        mode === 'operations'
          ? 'Operational queue for credential-backed connector health checks.'
          : 'Models, MCP servers, services, and their setup state.',
      entities: selectedEntity ? [selectedEntity] : [],
      selection: {
        mode,
        tab: resolvedActiveTab ?? null,
        integrationCategoryId: activeCategory?.id ?? null,
        integrationProviderId: selectedProvider?.id ?? null,
        connectorId: selectedProvider?.kind === 'planned' ? selectedProvider.id : null,
        credentialId: selectedCredentialId,
        toolId: selectedProvider?.kind === 'tool' ? selectedProvider.id : null,
      },
      summary: {
        loading: integrationsQuery.isLoading,
        error: integrationsQuery.isError ? integrationsQuery.error.message : null,
        categoryCount: categories.length,
        activeCategoryName: activeCategory?.name ?? null,
        providerCount: allProviders.length,
        selectedProviderName: selectedProvider?.name ?? null,
        selectedProviderKind: selectedProvider?.kind ?? null,
        selectedProviderStatus: selectedProvider?.status ?? null,
        toolCount: allProviders.filter((provider) => provider.kind === 'tool').length,
        mcpServerCount: allProviders.filter((provider) => provider.kind === 'mcp_server').length,
        modelProviderCount: allProviders.filter((provider) => provider.kind === 'model_provider')
          .length,
        modelProfileCount: allProviders.filter((provider) => provider.kind === 'model_profile')
          .length,
        plannedConnectorCount: plannedProviders.length,
        credentialBackedConnectorCount: mappedCredentialIds.length,
        healthyConnectorCount,
        failingConnectorCount,
        neverTestedConnectorCount,
        operationsFilter,
        visibleOperationsCount: filteredOperationalItems.length,
      },
      allowedActions: selectedProvider
        ? selectedProvider.kind === 'tool'
          ? ['tool.inspect', 'tool.propose_update']
          : selectedProvider.kind === 'planned'
            ? ['connector.inspect', 'connector.test']
            : ['integration.inspect']
        : ['integration.inspect'],
    };
  }, [
    activeCategory,
    categories,
    failingConnectorCount,
    filteredOperationalItems.length,
    healthyConnectorCount,
    integrationsQuery.error,
    integrationsQuery.isError,
    integrationsQuery.isLoading,
    mappedCredentialIds.length,
    mode,
    neverTestedConnectorCount,
    operationsFilter,
    plannedProviders.length,
    resolvedActiveTab,
    selectedProvider,
  ]);
  useRegisterAssistantPageContext(assistantPageContext);

  const refreshIntegrations = async () => {
    await integrationsQuery.refetch();
  };

  if (integrationsQuery.isLoading) {
    return (
      <LoadingCard title="Integrations" description="Loading available models and services." />
    );
  }

  if (integrationsQuery.isError) {
    return (
      <ErrorAlert
        title="Failed to load integrations"
        message={integrationsQuery.error.message}
        onRetry={() => integrationsQuery.refetch()}
      />
    );
  }

  if (categories.length === 0) {
    return (
      <EmptyCard
        title="No integration categories found"
        description="This backend did not return any models, services, or connector categories."
        actionLabel="Refresh"
        onAction={() => integrationsQuery.refetch()}
      />
    );
  }

  const renderOperationsPanel = (showSummary = true) => (
    <OperationsPanel
      showSummary={showSummary}
      aggregateHistoryQuery={aggregateHistoryQuery}
      mappedCredentialIds={mappedCredentialIds}
      healthyConnectorCount={healthyConnectorCount}
      failingConnectorCount={failingConnectorCount}
      neverTestedConnectorCount={neverTestedConnectorCount}
      operationsFilter={operationsFilter}
      setOperationsFilter={setOperationsFilter}
      filteredOperationalItems={filteredOperationalItems}
      matchingOperationalItems={matchingOperationalItems}
      operationsVisibleCount={operationsVisibleCount}
      setOperationsVisibleCount={setOperationsVisibleCount}
      operationsLastTestResult={operationsLastTestResult}
      operationsTestMutation={operationsTestMutation}
      operationsBulkTestMutation={operationsBulkTestMutation}
      refreshOperationsQueue={refreshOperationsQueue}
      credentialProviderById={credentialProviderById}
      categoryNameById={categoryNameById}
    />
  );

  if (mode === 'operations') {
    return (
      <div className="space-y-6">
        <PageHeader
          tone="integration"
          title="Integrations"
          description="Check saved connectors and fix any that are failing."
          actions={
            <>
              <Button type="button" variant="outline" asChild>
                <a href={onecliConnectionsUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="mr-2 size-4" aria-hidden="true" />
                  Open OneCLI
                </a>
              </Button>
              <Button type="button" variant="outline" asChild>
                <Link href="/integrations">Back to integrations</Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => integrationsQuery.refetch()}
                disabled={integrationsQuery.isFetching}
              >
                <RefreshCw
                  className={`mr-2 h-4 w-4 ${integrationsQuery.isFetching ? 'animate-spin' : ''}`}
                />
                Refresh
              </Button>
            </>
          }
        />
        {renderOperationsPanel()}
      </div>
    );
  }

  const renderCategory = (category: IntegrationCategory) => (
    <CategoryPanel
      category={category}
      onRefresh={refreshIntegrations}
      onConnectorTestResult={recordConnectorTestResult}
      latestHistoryByCredentialId={latestHistoryByCredentialId}
      selectedConnectorId={resolvedSelectedConnectorId}
      onSelectConnector={(connectorId) =>
        setSelectedConnectorId(writeIntegrationConnectorParam(connectorId))
      }
      connectorCapabilitiesByBackendKey={connectorCapabilitiesByBackendKey}
      selectedConnectorAction={selectedConnectorAction}
    />
  );
  const connectorHealth = (
    <ConnectorHealth
      configured={mappedCredentialIds.length}
      healthy={healthyConnectorCount}
      failing={failingConnectorCount}
      untested={neverTestedConnectorCount}
      refreshing={aggregateHistoryQuery.isLoading || aggregateHistoryQuery.isFetching}
    >
      {renderOperationsPanel(false)}
    </ConnectorHealth>
  );
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader
        className="border-0 pb-0 after:hidden"
        tone="integration"
        title={
          primaryTab === 'custom'
            ? 'Capabilities'
            : primaryTab === 'llm-models'
              ? 'Models & providers'
              : 'Integrations'
        }
        description={
          primaryTab === 'custom'
            ? 'Browse capabilities and equip your specialist agents with the operations they need.'
            : 'Connect the models and services your workflows need. Choose an item to set it up and test it.'
        }
        actions={
          <>
            {primaryTab === 'custom' ? (
              <>
                <CreateToolCard onCreated={refreshIntegrations} />
                <CreateMcpServerCard onCreated={refreshIntegrations} />
              </>
            ) : (
              <Button type="button" variant="outline" asChild>
                <a href={onecliConnectionsUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="mr-2 size-4" aria-hidden="true" />
                  Open OneCLI
                </a>
              </Button>
            )}
            {failingConnectorCount > 0 ? (
              <Button type="button" variant="outline" asChild>
                <Link href="/integrations?operations-filter=failing">
                  Only failing ({failingConnectorCount})
                </Link>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => integrationsQuery.refetch()}
              disabled={integrationsQuery.isFetching}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${integrationsQuery.isFetching ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
          </>
        }
      />

      <Tabs value={primaryTab} onValueChange={changeWorkspaceTab} className="flex flex-col gap-5">
        <TabsList
          aria-label="Integration workspace"
          className="h-auto w-full flex-wrap justify-start gap-x-1 gap-y-0 rounded-none border-0 border-b bg-transparent p-0 sm:gap-x-3"
        >
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'connections', label: 'Connections' },
            { id: 'custom', label: 'Capabilities' },
            { id: 'llm-models', label: 'Models' },
            { id: 'local-access', label: 'Local access' },
          ].map((entry) => (
            <TabsTrigger
              key={entry.id}
              value={entry.id}
              onClick={() => changeWorkspaceTab(entry.id)}
              className="shrink-0 rounded-none border-b-2 border-transparent px-3 py-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
            >
              {entry.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {primaryTab === 'custom' ? (
          <WorkspaceGuide
            label="Capability setup path"
            steps={[
              {
                id: 'connect',
                label: 'Connect services',
                icon: Plug,
                onSelect: () => changeWorkspaceTab('connections'),
              },
              {
                id: 'discover',
                label: 'Discover capabilities',
                icon: Search,
                current: true,
                onSelect: () => changeWorkspaceTab('custom'),
              },
              {
                id: 'assign',
                label: 'Assign to a specialist',
                icon: Bot,
                href: '#capability-agent-access',
              },
            ]}
          />
        ) : null}
        <TabsContent value="overview" className="mt-0 flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Connect your workspace</CardTitle>
                <CardDescription>
                  Set up a service, check its connection, or review access.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" onClick={() => changeWorkspaceTab('connections')}>
                  Browse connections
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Equip your specialists</CardTitle>
                <CardDescription>
                  The main agent owns all enabled capabilities. Choose explicit operations for each
                  specialist.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" onClick={() => changeWorkspaceTab('custom')}>
                  Open Capability Studio
                </Button>
              </CardContent>
            </Card>
          </div>
          <LocalAccessSummary />

          {connectorHealth}
        </TabsContent>
        <TabsContent value="local-access" className="mt-0">
          <LocalAccessSummary />
        </TabsContent>

        {(
          [
            ['custom', 'Capabilities'],
            ['llm-models', 'Models'],
          ] as const
        ).map(([id, name]) => (
          <TabsContent key={id} value={id} className="mt-0">
            {renderCategory(
              categories.find((category) => category.id === id) ?? {
                id,
                name,
                description: '',
                status: 'supported',
                providers: [],
              }
            )}
          </TabsContent>
        ))}
        <TabsContent value="connections" className="mt-0 flex flex-col gap-5">
          {connectorHealth}

          <Tabs
            value={resolvedActiveTab}
            onValueChange={changeConnectionCategory}
            orientation="vertical"
            className="grid min-w-0 items-start gap-4 md:grid-cols-[11rem_minmax(0,1fr)]"
          >
            <TabsList
              aria-label="Connection categories"
              className="h-auto w-full flex-wrap justify-start gap-1 rounded-xl border bg-card p-3 md:flex-col md:items-stretch"
            >
              {connectionCategories.map((category) => (
                <TabsTrigger
                  key={category.id}
                  value={category.id}
                  onClick={() => changeConnectionCategory(category.id)}
                  className="min-h-11 justify-between gap-2 whitespace-normal rounded-lg px-3 py-2.5 text-left data-[state=active]:bg-accent data-[state=active]:text-primary data-[state=active]:shadow-none"
                >
                  <span>{category.name}</span>
                  <span className="text-xs text-muted-foreground">{category.providers.length}</span>
                </TabsTrigger>
              ))}
            </TabsList>
            {activeCategory ? (
              <div key={activeCategory.id} className="min-w-0">
                {renderCategory(activeCategory)}
              </div>
            ) : null}
          </Tabs>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function IntegrationsWorkspace(props: { mode?: 'full' | 'operations' }) {
  return (
    <CapabilityDraftGuard>
      <IntegrationsWorkspaceContent {...props} />
    </CapabilityDraftGuard>
  );
}
