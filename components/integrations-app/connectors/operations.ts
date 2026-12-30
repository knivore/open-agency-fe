import type { ConnectorHealthHistoryPayload } from '@/types/integrations';

export type OperationsFilter = 'all' | 'failing' | 'healthy' | 'never-tested';

export const OPERATIONS_PAGE_SIZE = 5;

export function latestConnectorHistoryByCredential(items: ConnectorHealthHistoryPayload['items']) {
  const latestByCredentialId = new Map<string, ConnectorHealthHistoryPayload['items'][number]>();

  items.forEach((item) => {
    if (!latestByCredentialId.has(item.credentialId)) {
      latestByCredentialId.set(item.credentialId, item);
    }
  });

  return latestByCredentialId;
}

export function connectorOperationsState(status?: string | null): Exclude<OperationsFilter, 'all'> {
  if (status === 'completed') {
    return 'healthy';
  }
  if (status === 'failed') {
    return 'failing';
  }
  return 'never-tested';
}
