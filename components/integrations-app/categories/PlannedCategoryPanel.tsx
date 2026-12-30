import { useState, useMemo } from 'react';
import type {
  IntegrationCategory,
  ConnectorHealthHistoryPayload,
  ConnectorCapabilityDefinition,
  PlannedIntegrationState,
} from '@/types/integrations';
import WorkspaceSearch from '@/components/app-shell/WorkspaceSearch';
import { EmptyCard } from '@/components/agent-app/StatePanels';
import {
  type PlannedProviderFilter,
  plannedProviderReadinessState,
  plannedProviderPriorityValue,
} from './readiness';
import { readPlannedCategoryFilter, persistPlannedCategoryFilter } from './categoryState';
import {
  useCategoryNavigation,
  paginateSectionCollections,
  categorySectionId,
  sectionTargetPage,
  useSectionScroll,
  paginationSummaryLabel,
} from './pagination';
import { FALLBACK_CONNECTOR_METADATA } from '../connectors/catalog';
import {
  type PlannedProviderSectionEntry,
  matchesProviderSearch,
  type PlannedProviderSection,
  groupPlannedProvidersBySection,
  communicationsSectionDescription,
} from './providers';
import { Badge } from '../../library/shadcn/badge';
import { Button } from '../../library/shadcn/button';
import { SectionJumpChips, CategoryPagination } from './CategoryControls';
import { PlannedProviderCard } from '../connectors/PlannedProviderCard';

export function PlannedCategoryPanel({
  category,
  onRefresh,
  onConnectorTestResult,
  latestHistoryByCredentialId,
  selectedConnectorId,
  selectedConnectorAction,
  onSelectConnector,
  connectorCapabilitiesByBackendKey,
}: {
  category: IntegrationCategory;
  onRefresh: () => Promise<void>;
  onConnectorTestResult: (credentialId: string, result: Record<string, unknown>) => void;
  latestHistoryByCredentialId: Map<string, ConnectorHealthHistoryPayload['items'][number]>;
  selectedConnectorId: string | null;
  onSelectConnector: (connectorId: string | null) => void;
  connectorCapabilitiesByBackendKey: Record<string, ConnectorCapabilityDefinition>;
  selectedConnectorAction?: string | null;
}) {
  const [activeFilter, setActiveFilter] = useState<PlannedProviderFilter>(() =>
    readPlannedCategoryFilter(category.id)
  );
  const {
    searchQuery,
    deferredSearchQuery,
    page,
    updatePage,
    updateSearch,
    jumpToSection,
    pendingSectionId,
    setPendingSectionId,
  } = useCategoryNavigation(category.id);
  const configuredCount = category.providers.filter(
    (provider) => provider.status === 'configured'
  ).length;
  const setupReadyCount = category.providers.filter((provider) => {
    const backendKey = (provider.raw as PlannedIntegrationState | undefined)?.backendKey ?? '';
    const capability =
      connectorCapabilitiesByBackendKey[backendKey] ?? FALLBACK_CONNECTOR_METADATA[backendKey];
    return (
      capability?.setupSupported ??
      Boolean(capability?.onecliAppId || capability?.onecliSecretProfile)
    );
  }).length;
  const guideOnlyCount = category.providers.length - setupReadyCount;
  const mappedCredentialIds = category.providers
    .flatMap(
      (provider) =>
        (provider.raw as PlannedIntegrationState | undefined)?.matchedCredentialIds ?? []
    )
    .filter((value, index, array) => Boolean(value) && array.indexOf(value) === index);
  const latestStatusByCredentialId = useMemo(
    () =>
      new Map(
        mappedCredentialIds.map((credentialId) => [
          credentialId,
          latestHistoryByCredentialId.get(credentialId)?.status ?? null,
        ])
      ),
    [latestHistoryByCredentialId, mappedCredentialIds]
  );
  const latestConnectorStatuses = mappedCredentialIds.map(
    (credentialId) => latestStatusByCredentialId.get(credentialId) ?? null
  );
  const healthyCount = latestConnectorStatuses.filter((status) => status === 'completed').length;
  const failingCount = latestConnectorStatuses.filter((status) => status === 'failed').length;
  const neverTestedCount = mappedCredentialIds.length - healthyCount - failingCount;
  const needsSetupCount = category.providers.filter((provider) => {
    const planned = provider.raw as PlannedIntegrationState | undefined;
    return (planned?.matchedCredentialIds.length ?? 0) === 0;
  }).length;
  const filteredProviders = useMemo<PlannedProviderSectionEntry[]>(
    () =>
      category.providers
        .map((provider) => {
          const planned = provider.raw as PlannedIntegrationState | undefined;
          const latestStatus =
            (planned?.matchedCredentialIds ?? [])
              .map((credentialId) => latestStatusByCredentialId.get(credentialId) ?? null)
              .find((status) => status !== null) ?? null;
          const readinessState = plannedProviderReadinessState(provider, latestStatus);
          return {
            provider,
            readinessState,
          };
        })
        .filter(({ provider, readinessState }) => {
          if (selectedConnectorId && provider.id === selectedConnectorId) {
            return true;
          }
          if (activeFilter !== 'all' && readinessState !== activeFilter) {
            return false;
          }
          return matchesProviderSearch(provider, deferredSearchQuery);
        })
        .sort((left, right) => {
          const priorityDelta =
            plannedProviderPriorityValue(left.readinessState) -
            plannedProviderPriorityValue(right.readinessState);
          if (priorityDelta !== 0) {
            return priorityDelta;
          }
          return left.provider.name.localeCompare(right.provider.name);
        })
        .map(({ provider, readinessState }) => ({ provider, readinessState })),
    [
      activeFilter,
      category.providers,
      deferredSearchQuery,
      latestStatusByCredentialId,
      selectedConnectorId,
    ]
  );
  const allProviderSections = useMemo<PlannedProviderSection[]>(
    () => groupPlannedProvidersBySection(category.id, filteredProviders),
    [category.id, filteredProviders]
  );
  const {
    sections: providerSections,
    resolvedPage,
    totalPages,
    totalItems,
  } = useMemo(
    () => paginateSectionCollections<PlannedProviderSection>(allProviderSections, page),
    [allProviderSections, page]
  );
  const visibleSectionItemCount = providerSections.reduce(
    (sum, section) => sum + section.providers.length,
    0
  );
  const visibleProviderIds = new Set(
    providerSections.flatMap((section) => section.providers.map((entry) => entry.provider.id))
  );
  const firstVisibleIndex = filteredProviders.findIndex((entry) =>
    visibleProviderIds.has(entry.provider.id)
  );
  const sectionJumpItems = allProviderSections.map((section, index) => ({
    id: categorySectionId(category.id, section.name ?? 'all'),
    label: section.name ?? 'All connectors',
    count: section.providers.length,
    targetPage: sectionTargetPage(allProviderSections, index),
  }));

  useSectionScroll(pendingSectionId, setPendingSectionId, providerSections);
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-neutral-900 dark:text-slate-100">
            {category.name}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-neutral-500 dark:text-slate-300">
            {category.description}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{setupReadyCount} setup-ready</Badge>
          {guideOnlyCount > 0 ? <Badge variant="outline">{guideOnlyCount} guide-only</Badge> : null}
          <Badge variant="outline">{configuredCount} credential-backed</Badge>
        </div>
      </div>

      <section
        aria-label={`${category.name} connector filters`}
        className="space-y-3 rounded-xl border border-(--agency-shell-border) bg-(--agency-shell-panel) p-3 shadow-[0_1px_2px_rgba(15,23,42,0.025)]"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <WorkspaceSearch
            label={`Search ${category.name.toLowerCase()} connectors`}
            value={searchQuery}
            onChange={updateSearch}
            className="w-full lg:max-w-md"
          />
          <p className="shrink-0 text-sm text-(--agency-shell-muted)" aria-live="polite">
            {paginationSummaryLabel(totalItems, visibleSectionItemCount, firstVisibleIndex + 1)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Connector readiness">
          {[
            { key: 'all', label: 'All', count: category.providers.length },
            { key: 'needs-setup', label: 'Need setup', count: needsSetupCount },
            { key: 'healthy', label: 'Healthy', count: healthyCount },
            { key: 'failing', label: 'Failing', count: failingCount },
            { key: 'never-tested', label: 'Not tested', count: neverTestedCount },
          ].map((filter) => (
            <Button
              key={filter.key}
              type="button"
              data-testid={`planned-filter-${category.id}-${filter.key}`}
              variant={activeFilter === filter.key ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                const nextFilter = filter.key as PlannedProviderFilter;
                setActiveFilter(nextFilter);
                persistPlannedCategoryFilter(category.id, nextFilter);
                updatePage(1);
              }}
              className={
                activeFilter === filter.key ? 'agency-gradient text-white hover:brightness-105' : ''
              }
            >
              {filter.label} ({filter.count})
            </Button>
          ))}
        </div>
        <SectionJumpChips sections={sectionJumpItems} onJump={jumpToSection} />
      </section>

      <div className="space-y-6">
        {providerSections.map((section) => (
          <section
            key={section.name ?? 'all'}
            id={categorySectionId(category.id, section.name ?? 'all')}
            className="scroll-mt-24 space-y-3"
          >
            {section.name ? (
              <div className="border-b border-(--agency-shell-border) px-1 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-slate-100">
                      {section.name}
                    </h3>
                    <p className="mt-1 text-sm text-neutral-500 dark:text-slate-300">
                      {communicationsSectionDescription(section.name)}
                    </p>
                  </div>
                  <Badge variant="outline" className="gap-1">
                    {section.providers.length} connector{section.providers.length === 1 ? '' : 's'}
                  </Badge>
                </div>
              </div>
            ) : null}
            {section.name ? null : (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white/90 px-4 py-3 shadow-sm dark:border-white/10 dark:bg-white/4 dark:shadow-none">
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-slate-100">
                  All connectors
                </h3>
                <Badge variant="outline">
                  {section.providers.length} connector{section.providers.length === 1 ? '' : 's'}
                </Badge>
              </div>
            )}
            <div className="grid gap-4 xl:grid-cols-2">
              {section.providers.map(({ provider, readinessState }) => (
                <PlannedProviderCard
                  key={provider.id}
                  provider={provider}
                  onRefresh={onRefresh}
                  onConnectorTestResult={onConnectorTestResult}
                  isSelected={provider.id === selectedConnectorId}
                  onSelect={onSelectConnector}
                  readinessState={readinessState}
                  autoOpenSetup={
                    provider.id === selectedConnectorId && selectedConnectorAction === 'start-setup'
                  }
                  capabilityOverride={
                    connectorCapabilitiesByBackendKey[
                      (provider.raw as PlannedIntegrationState | undefined)?.backendKey ?? ''
                    ] ?? null
                  }
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      <CategoryPagination
        categoryId={category.id}
        currentPage={resolvedPage}
        totalPages={totalPages}
        totalItems={totalItems}
        onChange={updatePage}
      />

      {totalItems === 0 ? (
        <EmptyCard
          title="No connectors match this view"
          description="Try another readiness filter or search query to inspect other OneCLI setup connectors in this category."
        />
      ) : null}
    </div>
  );
}
