import type { SupportedProviderFilter } from './providers';
import type { PlannedProviderFilter } from './readiness';
import type { OperationsFilter } from '../connectors/operations';

function categorySearchParam(categoryId: string) {
  return `integration-search-${categoryId}`;
}

function categoryFilterParam(categoryId: string) {
  return `integration-filter-${categoryId}`;
}

function categoryPageParam(categoryId: string) {
  return `integration-page-${categoryId}`;
}

export function readCategorySearchQuery(categoryId: string) {
  if (typeof window === 'undefined') {
    return '';
  }

  return new URLSearchParams(window.location.search).get(categorySearchParam(categoryId)) ?? '';
}

export function persistCategorySearchQuery(categoryId: string, query: string) {
  if (typeof window === 'undefined') {
    return;
  }

  const url = new URL(window.location.href);
  const param = categorySearchParam(categoryId);
  const normalizedQuery = query.trim();
  if (normalizedQuery) {
    url.searchParams.set(param, normalizedQuery);
  } else {
    url.searchParams.delete(param);
  }
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function readCategoryProviderFilter(categoryId: string): SupportedProviderFilter {
  if (typeof window === 'undefined') {
    return 'all';
  }

  const value = new URLSearchParams(window.location.search).get(categoryFilterParam(categoryId));
  if (
    value === 'planned' ||
    value === 'model_provider' ||
    value === 'model_profile' ||
    value === 'tool' ||
    value === 'mcp_server' ||
    value === 'runtime_adapter'
  ) {
    return value;
  }

  return 'all';
}

export function persistCategoryProviderFilter(categoryId: string, filter: SupportedProviderFilter) {
  if (typeof window === 'undefined') {
    return;
  }

  const url = new URL(window.location.href);
  const param = categoryFilterParam(categoryId);
  if (filter === 'all') {
    url.searchParams.delete(param);
  } else {
    url.searchParams.set(param, filter);
  }
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function readCategoryPage(categoryId: string) {
  if (typeof window === 'undefined') {
    return 1;
  }

  const value = Number.parseInt(
    new URLSearchParams(window.location.search).get(categoryPageParam(categoryId)) ?? '1',
    10
  );
  return Number.isFinite(value) && value > 0 ? value : 1;
}

export function persistCategoryPage(categoryId: string, page: number) {
  if (typeof window === 'undefined') {
    return;
  }

  const url = new URL(window.location.href);
  const param = categoryPageParam(categoryId);
  if (page <= 1) {
    url.searchParams.delete(param);
  } else {
    url.searchParams.set(param, String(page));
  }
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function plannedCategoryFilterParam(categoryId: string) {
  return `planned-filter-${categoryId}`;
}

export function readPlannedCategoryFilter(categoryId: string): PlannedProviderFilter {
  if (typeof window === 'undefined') {
    return 'all';
  }

  const value = new URLSearchParams(window.location.search).get(
    plannedCategoryFilterParam(categoryId)
  );
  if (
    value === 'needs-setup' ||
    value === 'healthy' ||
    value === 'failing' ||
    value === 'never-tested'
  ) {
    return value;
  }
  return 'all';
}

export function persistPlannedCategoryFilter(categoryId: string, filter: PlannedProviderFilter) {
  if (typeof window === 'undefined') {
    return;
  }

  const url = new URL(window.location.href);
  const param = plannedCategoryFilterParam(categoryId);
  if (filter === 'all') {
    url.searchParams.delete(param);
  } else {
    url.searchParams.set(param, filter);
  }
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function readIntegrationTabParam() {
  if (typeof window === 'undefined') {
    return null;
  }

  return new URLSearchParams(window.location.search).get('integration-tab');
}

function persistIntegrationTabParam(categoryId: string) {
  if (typeof window === 'undefined') {
    return;
  }

  const url = new URL(window.location.href);
  url.searchParams.set('integration-tab', categoryId);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function writeIntegrationTabParam(categoryId: string) {
  persistIntegrationTabParam(categoryId);
  return categoryId;
}

export function readIntegrationConnectorParam() {
  if (typeof window === 'undefined') {
    return null;
  }

  return new URLSearchParams(window.location.search).get('integration-connector');
}

export function readIntegrationConnectorActionParam() {
  if (typeof window === 'undefined') {
    return null;
  }

  return new URLSearchParams(window.location.search).get('connector-action');
}

export function readOperationsFilterParam(): OperationsFilter {
  if (typeof window === 'undefined') {
    return 'all';
  }

  const value = new URLSearchParams(window.location.search).get('operations-filter');
  if (value === 'failing' || value === 'healthy' || value === 'never-tested') {
    return value;
  }

  return 'all';
}

function persistIntegrationConnectorParam(connectorId: string | null) {
  if (typeof window === 'undefined') {
    return;
  }

  const url = new URL(window.location.href);
  if (connectorId) {
    url.searchParams.set('integration-connector', connectorId);
  } else {
    url.searchParams.delete('integration-connector');
  }
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function writeIntegrationConnectorParam(connectorId: string | null) {
  persistIntegrationConnectorParam(connectorId);
  return connectorId;
}

export function persistOperationsFilterParam(filter: OperationsFilter) {
  if (typeof window === 'undefined') {
    return;
  }

  const url = new URL(window.location.href);
  if (filter === 'all') {
    url.searchParams.delete('operations-filter');
  } else {
    url.searchParams.set('operations-filter', filter);
  }
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function openIntegrationConnector(categoryId: string, connectorId: string) {
  persistIntegrationTabParam(categoryId);
  persistIntegrationConnectorParam(connectorId);
}
