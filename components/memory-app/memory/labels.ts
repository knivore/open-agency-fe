import type {
  MemoryScope,
  MemoryStatus,
  MemoryExclusionTargetType,
  MemoryRecord,
  MemoryExclusion,
} from '@/types/memory';
import type { JsonObject } from '@/types/api';
import type { AgentDefinition } from '@/types/agents';

export const scopes: MemoryScope[] = ['user', 'workspace', 'conversation', 'workflow', 'global'];

export const memoryStatuses: MemoryStatus[] = ['active', 'archived', 'superseded'];

export const memoryBrowseViews = [
  { id: 'all', label: 'All records' },
  { id: 'missing_embedding', label: 'Needs embedding' },
  { id: 'sensitive', label: 'Sensitive' },
  { id: 'archived', label: 'Archived' },
] as const;

export type MemoryBrowseView = (typeof memoryBrowseViews)[number]['id'];

export const memoryModeOptions = [
  'brief',
  'handoff',
  'memory',
  'workflow',
  'technical',
  'archive',
  'custom',
];

export const exclusionTargetTypes: MemoryExclusionTargetType[] = [
  'global',
  'workflow',
  'agent',
  'task',
  'conversation',
  'run',
];

export function titleCase(value: string) {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function scopeLabel(scope: MemoryScope) {
  return scope.charAt(0).toUpperCase() + scope.slice(1);
}

export function embeddingLabel(memory: MemoryRecord) {
  if (!memory.embedding_model_profile_id) {
    return 'Not embedded';
  }
  const dimensions = memory.embedding_dimensions ? `${memory.embedding_dimensions}d` : 'vector';
  return `${memory.embedding_model ?? 'Embedding'} (${dimensions})`;
}

export function memoryMode(memory: MemoryRecord) {
  const metadataMode = memory.metadata?.mode;
  if (typeof metadataMode === 'string' && metadataMode.trim()) {
    return metadataMode.trim();
  }
  const knownModes = new Set(memoryModeOptions);
  return memory.tags.find((tag) => knownModes.has(tag)) ?? null;
}

export function memoryDocumentId(memory: MemoryRecord) {
  const value = memory.metadata?.document_id;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function memoryDocumentFilename(memory: MemoryRecord) {
  const value = memory.metadata?.filename;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function memoryExclusions(memory: MemoryRecord): MemoryExclusion[] {
  const rawExclusions = memory.metadata?.exclusions;
  if (!Array.isArray(rawExclusions)) {
    return [];
  }
  return rawExclusions
    .filter(
      (item): item is JsonObject =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    )
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : '',
      memoryId: memory.id,
      targetType:
        typeof item.target_type === 'string'
          ? (item.target_type as MemoryExclusionTargetType)
          : 'global',
      targetId: typeof item.target_id === 'string' ? item.target_id : null,
      reason: typeof item.reason === 'string' ? item.reason : null,
      createdAt: typeof item.created_at === 'string' ? item.created_at : null,
      updatedAt: typeof item.updated_at === 'string' ? item.updated_at : null,
    }))
    .filter((item) => Boolean(item.id));
}

export function metadataPreview(memory: MemoryRecord) {
  return JSON.stringify(memory.metadata ?? {}, null, 2);
}

export function formatDateTime(value?: string | null) {
  if (!value) {
    return '—';
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

export function formatDate(value?: string | null) {
  if (!value) {
    return '—';
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleDateString();
}

export function agentLabel(agent: AgentDefinition) {
  return agent.name ? `${agent.name} (${agent.id})` : agent.id;
}

export function parseTagList(value: string) {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}
