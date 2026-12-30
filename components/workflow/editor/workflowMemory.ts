import type { WorkflowMemoryDefinition } from '@/types/workflows';
import {
  type MemoryCatalogItem,
  type MemoryCatalogRefType,
  type WorkflowMemoryLinkTargetType,
  type MemoryCatalogGroupKey,
  type MemoryTypeTabId,
  MEMORY_TYPE_TABS,
} from '@/types/memory';

export function memoryDisplayName(memory: WorkflowMemoryDefinition) {
  return memory.name || memory.id;
}

export function readableMemoryValue(value: string | null | undefined) {
  return value ? value.replace(/_/g, ' ') : 'unknown';
}

export function memoryCatalogItemKey(item: Pick<MemoryCatalogItem, 'refType' | 'id'>) {
  return `${item.refType}:${item.id}`;
}

export function isMemoryCatalogRefType(value: unknown): value is MemoryCatalogRefType {
  return value === 'memory' || value === 'memory_collection';
}

export function workflowMemoryLinkTargetValue(
  targetType: WorkflowMemoryLinkTargetType,
  targetId?: string | null
) {
  return `${targetType}:${targetId ?? ''}`;
}

export function memoryCatalogNodeMetadata(item: MemoryCatalogItem) {
  return {
    catalog_ref_type: item.refType,
    catalog_ref_id: item.id,
    catalog_memory_type: item.memoryType ?? null,
    catalog_mode: item.mode ?? null,
    catalog_sensitive: item.sensitive,
    catalog_embedded: item.embedded,
    catalog_document_id: item.documentId ?? null,
    catalog_conversation_id: item.conversationId ?? null,
    catalog_workflow_id: item.workflowId ?? null,
    catalog_agent_id: item.agentId ?? null,
  };
}

export function memoryCatalogItemMatchesTab(
  item: MemoryCatalogItem,
  groupKey: MemoryCatalogGroupKey,
  tabId: MemoryTypeTabId
) {
  if (tabId === 'all') {
    return true;
  }

  const tab = MEMORY_TYPE_TABS.find((candidate) => candidate.id === tabId);
  if (!tab) {
    return true;
  }

  return (
    (item.memoryType ? tab.memoryTypes.includes(item.memoryType) : false) ||
    tab.catalogGroups.includes(groupKey)
  );
}
