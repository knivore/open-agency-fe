import type {
  PlannedIntegrationDefinition,
  IntegrationProvider,
  PlannedIntegrationState,
} from '@/types/integrations';

export function priorityLabel(priority?: PlannedIntegrationDefinition['launchPriority']) {
  switch (priority) {
    case 'now':
      return 'Now';
    case 'next':
      return 'Next';
    default:
      return 'Later';
  }
}

export type PlannedProviderFilter = 'all' | 'needs-setup' | 'healthy' | 'failing' | 'never-tested';

export function plannedProviderReadinessState(
  provider: IntegrationProvider,
  latestHistoryStatus: string | null
): Exclude<PlannedProviderFilter, 'all'> {
  const planned = provider.raw as PlannedIntegrationState | undefined;
  const hasCredentials = (planned?.matchedCredentialIds.length ?? 0) > 0;

  if (!hasCredentials) {
    return 'needs-setup';
  }
  if (latestHistoryStatus === 'completed') {
    return 'healthy';
  }
  if (latestHistoryStatus === 'failed') {
    return 'failing';
  }
  return 'never-tested';
}

export function plannedProviderPriorityValue(state: Exclude<PlannedProviderFilter, 'all'>) {
  switch (state) {
    case 'failing':
      return 0;
    case 'needs-setup':
      return 1;
    case 'never-tested':
      return 2;
    case 'healthy':
      return 3;
    default:
      return 4;
  }
}

export function plannedReadinessLabel(state: PlannedProviderFilter) {
  switch (state) {
    case 'healthy':
      return 'Healthy';
    case 'failing':
      return 'Failing';
    case 'never-tested':
      return 'Not Tested';
    case 'needs-setup':
      return 'Need Setup';
    default:
      return state;
  }
}

export function plannedReadinessBadgeVariant(
  state: PlannedProviderFilter
): 'successful' | 'failed' | 'outline' | 'secondary' {
  switch (state) {
    case 'healthy':
      return 'successful';
    case 'failing':
      return 'failed';
    case 'never-tested':
      return 'outline';
    case 'needs-setup':
      return 'secondary';
    default:
      return 'outline';
  }
}

export function plannedReadinessCue(state: PlannedProviderFilter) {
  switch (state) {
    case 'healthy':
      return {
        accent: 'bg-success-500',
        badge:
          'border-success-200 bg-success-50 text-success-800 dark:border-emerald-400/30 dark:bg-emerald-500/12 dark:text-emerald-100',
        card: 'border-success-200 bg-success-50/30 dark:border-emerald-400/35 dark:bg-emerald-500/10',
      };
    case 'failing':
      return {
        accent: 'bg-destructive-500',
        badge:
          'border-destructive-200 bg-destructive-50 text-destructive-800 dark:border-red-400/30 dark:bg-red-500/12 dark:text-red-100',
        card: 'border-destructive-200 bg-destructive-50/25 dark:border-red-400/35 dark:bg-red-500/10',
      };
    case 'needs-setup':
      return {
        accent: 'bg-warning-400',
        badge:
          'border-warning-200 bg-warning-50 text-warning-900 dark:border-amber-300/35 dark:bg-amber-400/12 dark:text-amber-100',
        card: 'border-warning-200 bg-warning-50/35 dark:border-amber-300/35 dark:bg-amber-400/10',
      };
    case 'never-tested':
      return {
        accent: 'bg-primary-500',
        badge:
          'border-primary-200 bg-primary-50 text-primary-800 dark:border-sky-400/35 dark:bg-sky-500/12 dark:text-sky-100',
        card: 'border-primary-200 bg-primary-50/25 dark:border-sky-400/35 dark:bg-sky-500/10',
      };
    default:
      return {
        accent: 'bg-neutral-400',
        badge:
          'border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-slate-400/25 dark:bg-slate-400/10 dark:text-slate-100',
        card: 'border-neutral-200 bg-neutral-50/60 dark:border-white/10 dark:bg-white/3',
      };
  }
}
