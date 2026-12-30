import type {
  ConversationCompactMode,
  ConversationCompactSourceRange,
} from '@/types/conversations';
import type { MemoryRecord } from '@/types/memory';

export type CompactTokenBudgetPreset = 'small' | 'medium' | 'large' | 'custom';

export type CompactFormState = {
  mode: ConversationCompactMode;
  tokenBudgetPreset: CompactTokenBudgetPreset;
  customTokenBudget: string;
  sourceRange: ConversationCompactSourceRange;
  sourceMessageStartId: string;
  sourceMessageEndId: string;
  recentMessageLimit: string;
  persist: boolean;
  confirmed: boolean;
  strategy: 'deterministic' | 'llm' | 'auto';
  customKeep: string;
  customDrop: string;
};

export const compactModeOptions: Array<{ value: ConversationCompactMode; label: string }> = [
  { value: 'brief', label: 'Brief' },
  { value: 'handoff', label: 'Handoff' },
  { value: 'memory', label: 'Memory' },
  { value: 'workflow', label: 'Workflow' },
  { value: 'technical', label: 'Technical' },
  { value: 'archive', label: 'Archive' },
  { value: 'custom', label: 'Custom' },
];

export const compactTokenBudgetOptions: Array<{
  value: CompactTokenBudgetPreset;
  label: string;
  tokens: number;
}> = [
  { value: 'small', label: 'Small', tokens: 600 },
  { value: 'medium', label: 'Medium', tokens: 1200 },
  { value: 'large', label: 'Large', tokens: 2400 },
  { value: 'custom', label: 'Custom', tokens: 1200 },
];

export const compactSourceRangeOptions: Array<{
  value: ConversationCompactSourceRange;
  label: string;
}> = [
  { value: 'full', label: 'Full conversation' },
  { value: 'since_last_compact', label: 'Since last compact' },
  { value: 'selected', label: 'Selected range' },
  { value: 'older_than_recent', label: 'Older than recent' },
];

export const defaultCompactForm: CompactFormState = {
  mode: 'handoff',
  tokenBudgetPreset: 'medium',
  customTokenBudget: '1200',
  sourceRange: 'full',
  sourceMessageStartId: '',
  sourceMessageEndId: '',
  recentMessageLimit: '8',
  persist: false,
  confirmed: false,
  strategy: 'deterministic',
  customKeep: '',
  customDrop: '',
};

export function compactTokenBudget(form: CompactFormState) {
  if (form.tokenBudgetPreset === 'custom') {
    const parsed = Number.parseInt(form.customTokenBudget, 10);
    return Number.isFinite(parsed) ? parsed : 1200;
  }
  return (
    compactTokenBudgetOptions.find((option) => option.value === form.tokenBudgetPreset)?.tokens ??
    1200
  );
}

export function compactPackMode(memory: MemoryRecord) {
  const metadataMode = memory.metadata?.mode;
  if (typeof metadataMode === 'string' && metadataMode.trim()) {
    return metadataMode.replace(/_/g, ' ');
  }
  const tagMode = memory.tags.find((tag) =>
    compactModeOptions.some((option) => option.value === tag)
  );
  return tagMode ? tagMode.replace(/_/g, ' ') : 'context pack';
}

export function compactPackTitle(memory: MemoryRecord) {
  return memory.summary?.trim() || `${compactPackMode(memory)} context pack`;
}

export function splitCompactList(value: string) {
  return value
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}
