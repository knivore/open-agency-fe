import { useState, useMemo } from 'react';
import type {
  IntegrationCategory,
  ConnectorHealthHistoryPayload,
  ConnectorCapabilityDefinition,
} from '@/types/integrations';
import { EmptyCard } from '@/components/agent-app/StatePanels';
import { cn } from '@/lib/utils';
import WorkspaceSearch from '@/components/app-shell/WorkspaceSearch';
import { LlmModelsInventoryPanel } from '../models/LlmModelsInventoryPanel';
import { PlannedCategoryPanel } from './PlannedCategoryPanel';
import CapabilityStudio from '../CapabilityStudio';
import { ProviderEditor } from '../connectors/ProviderEditor';
import { supportedCategoryTheme } from './categoryTheme';
import {
  useCategoryNavigation,
  paginateSectionCollections,
  categorySectionId,
  sectionTargetPage,
  useSectionScroll,
  paginationSummaryLabel,
} from './pagination';
import {
  type SupportedProviderFilter,
  matchesProviderSearch,
  providerKindRank,
  type ProviderExplorerSection,
  buildSupportedExplorerSections,
  CATEGORY_PROVIDER_KIND_ORDER,
  providerGroupTitle,
} from './providers';
import { readCategoryProviderFilter, persistCategoryProviderFilter } from './categoryState';
import { CategorySummaryTile, SectionJumpChips, CategoryPagination } from './CategoryControls';
import { formatDisplayLabel } from '../connectors/format';
import { Button } from '../../library/shadcn/button';
import { Badge } from '../../library/shadcn/badge';

export function CategoryPanel({
  category,
  onRefresh,
  onConnectorTestResult,
  latestHistoryByCredentialId,
  selectedConnectorId,
  onSelectConnector,
  connectorCapabilitiesByBackendKey,
  selectedConnectorAction,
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
  if (category.id === 'llm-models') {
    return <LlmModelsInventoryPanel category={category} />;
  }

  if (category.status === 'planned') {
    return (
      <PlannedCategoryPanel
        category={category}
        onRefresh={onRefresh}
        onConnectorTestResult={onConnectorTestResult}
        latestHistoryByCredentialId={latestHistoryByCredentialId}
        selectedConnectorId={selectedConnectorId}
        onSelectConnector={onSelectConnector}
        connectorCapabilitiesByBackendKey={connectorCapabilitiesByBackendKey}
        selectedConnectorAction={selectedConnectorAction}
      />
    );
  }

  if (category.providers.length === 0 && category.id !== 'custom') {
    return (
      <div className="space-y-4">
        <EmptyCard
          title={`No ${category.name.toLowerCase()} providers`}
          description={category.description}
        />
      </div>
    );
  }
  return (
    <SupportedCategoryPanel
      category={category}
      onRefresh={onRefresh}
      selectedConnectorId={selectedConnectorId}
      onSelectConnector={onSelectConnector}
    />
  );
}

function SupportedCategoryPanel({
  category,
  onRefresh,
  selectedConnectorId,
  onSelectConnector,
}: {
  category: IntegrationCategory;
  onRefresh: () => Promise<void>;
  selectedConnectorId: string | null;
  onSelectConnector: (connectorId: string | null) => void;
}) {
  if (category.id === 'custom') {
    return (
      <CapabilityStudio
        providers={category.providers}
        actions={null}
        selectedId={selectedConnectorId}
        onSelect={onSelectConnector}
        renderDetails={(provider) => (
          <ProviderEditor
            provider={provider}
            onRefresh={onRefresh}
            isSelected={true}
            onSelect={onSelectConnector}
          />
        )}
      />
    );
  }
  return (
    <SupportedProviderCategoryPanel
      category={category}
      onRefresh={onRefresh}
      selectedConnectorId={selectedConnectorId}
      onSelectConnector={onSelectConnector}
    />
  );
}

function SupportedProviderCategoryPanel({
  category,
  onRefresh,
  selectedConnectorId,
  onSelectConnector,
}: {
  category: IntegrationCategory;
  onRefresh: () => Promise<void>;
  selectedConnectorId: string | null;
  onSelectConnector: (id: string | null) => void;
}) {
  const theme = supportedCategoryTheme(category.id);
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
  const [activeFilter, setActiveFilter] = useState<SupportedProviderFilter>(() =>
    readCategoryProviderFilter(category.id)
  );
  const matchingProviders = useMemo(
    () =>
      category.providers
        .filter((provider) => {
          if (selectedConnectorId && provider.id === selectedConnectorId) {
            return true;
          }
          if (activeFilter !== 'all' && provider.kind !== activeFilter) {
            return false;
          }
          return matchesProviderSearch(provider, deferredSearchQuery);
        })
        .sort((left, right) => {
          const rankDelta = providerKindRank(left.kind) - providerKindRank(right.kind);
          if (rankDelta !== 0) {
            return rankDelta;
          }
          return left.name.localeCompare(right.name);
        }),
    [activeFilter, category.providers, deferredSearchQuery, selectedConnectorId]
  );
  const allProviderSections = useMemo<ProviderExplorerSection[]>(
    () => buildSupportedExplorerSections(category.id, matchingProviders),
    [category.id, matchingProviders]
  );
  const {
    sections: providerSections,
    resolvedPage,
    totalPages,
    totalItems,
  } = useMemo(
    () => paginateSectionCollections<ProviderExplorerSection>(allProviderSections, page),
    [allProviderSections, page]
  );
  const availableFilters = [
    { key: 'all' as const, label: 'All', count: category.providers.length },
    ...CATEGORY_PROVIDER_KIND_ORDER.map((kind) => ({
      key: kind,
      label: providerGroupTitle(kind),
      count: category.providers.filter((provider) => provider.kind === kind).length,
    })).filter((filter) => filter.count > 0),
  ];
  const visibleSectionItemCount = providerSections.reduce(
    (sum, section) => sum + section.providers.length,
    0
  );
  const visibleProviderIds = new Set(
    providerSections.flatMap((section) => section.providers.map((provider) => provider.id))
  );
  const firstVisibleIndex = matchingProviders.findIndex((provider) =>
    visibleProviderIds.has(provider.id)
  );
  const sectionJumpItems = allProviderSections.map((section, index) => ({
    id: categorySectionId(category.id, section.key),
    label: section.title,
    count: section.providers.length,
    targetPage: sectionTargetPage(allProviderSections, index),
  }));

  const updateFilter = (nextFilter: SupportedProviderFilter) => {
    setActiveFilter(nextFilter);
    persistCategoryProviderFilter(category.id, nextFilter);
    updatePage(1);
  };

  useSectionScroll(pendingSectionId, setPendingSectionId, providerSections);
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className={cn('text-xl font-semibold text-neutral-900', theme.title)}>
            {category.name}
          </h2>
          <p className={cn('mt-1 text-sm text-neutral-500', theme.description)}>
            {category.description}
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <CategorySummaryTile
          label="Directory"
          value={category.providers.length}
          tone={theme.summaryPrimary}
        />
        <CategorySummaryTile label="Visible" value={totalItems} />
        <CategorySummaryTile
          label="Groups"
          value={allProviderSections.length || 1}
          tone={theme.summarySecondary}
        />
        <CategorySummaryTile
          label="Active filter"
          value={formatDisplayLabel(activeFilter)}
          tone="warning"
        />
      </div>

      <div className="space-y-4 rounded-[28px] border border-neutral-200 bg-linear-to-br from-white via-neutral-50 to-secondary-50/35 p-4 shadow-sm dark:border-white/10 dark:bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_35%),linear-gradient(180deg,rgba(15,23,42,0.92),rgba(15,23,42,0.76))] dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <WorkspaceSearch
            label={`Search ${category.name.toLowerCase()} integrations`}
            value={searchQuery}
            onChange={updateSearch}
            className="max-w-md flex-1"
          />
          <p className="text-sm text-neutral-500 dark:text-slate-300">
            {paginationSummaryLabel(totalItems, visibleSectionItemCount, firstVisibleIndex + 1)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {availableFilters.map((filter) => (
            <Button
              key={filter.key}
              type="button"
              variant={activeFilter === filter.key ? 'default' : 'outline'}
              size="sm"
              onClick={() => updateFilter(filter.key)}
              className={
                activeFilter === filter.key ? 'agency-gradient text-white hover:brightness-105' : ''
              }
            >
              {filter.label} ({filter.count})
            </Button>
          ))}
        </div>
        <SectionJumpChips sections={sectionJumpItems} onJump={jumpToSection} />
      </div>

      <div className="space-y-6">
        {providerSections.map((section) => (
          <section
            key={section.key}
            id={categorySectionId(category.id, section.key)}
            className="scroll-mt-24 space-y-3"
          >
            <div
              className={cn(
                'rounded-2xl border border-neutral-200 bg-white/90 p-4 shadow-sm dark:shadow-none',
                theme.sectionHeader
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className={cn('text-sm font-semibold text-neutral-900', theme.title)}>
                    {section.title}
                  </h3>
                  {section.description ? (
                    <p className={cn('mt-1 text-sm text-neutral-500', theme.description)}>
                      {section.description}
                    </p>
                  ) : null}
                </div>
                <Badge variant="outline">
                  {section.providers.length} integration{section.providers.length === 1 ? '' : 's'}
                </Badge>
              </div>
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              {section.providers.map((provider) => (
                <ProviderEditor
                  key={provider.id}
                  provider={provider}
                  onRefresh={onRefresh}
                  isSelected={provider.id === selectedConnectorId}
                  onSelect={(providerId) => onSelectConnector(providerId)}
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
          title="No integrations match this view"
          description="Adjust the search or filter to inspect other integrations in this category."
        />
      ) : null}
    </div>
  );
}
