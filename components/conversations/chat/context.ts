import type { JsonObject } from '@/types/api';
import { isRecord } from '@/lib/utils';
import type { Conversation } from '@/types/conversations';

export const defaultAssistantPromptSuggestions: AssistantPromptSuggestion[] = [
  {
    id: 'create-workflow',
    label: 'Create a workflow',
    prompt: 'Create a workflow for a new client onboarding process.',
  },
  {
    id: 'review-runs',
    label: 'Review recent runs',
    prompt: 'Review recent runs and summarize what needs attention.',
  },
  {
    id: 'compact-handoff',
    label: 'Draft a handoff',
    prompt: 'Draft a compact handoff for this conversation.',
  },
];

export const codingPromptSuggestions: AssistantPromptSuggestion[] = [
  {
    id: 'git-review',
    label: 'Review changes',
    prompt: 'Inspect the working tree and summarize the Git diff. Keep the inspection read-only.',
  },
  {
    id: 'plan-fix',
    label: 'Plan a fix',
    prompt:
      'Inspect the relevant code and tests and propose a plan. Keep the working tree read-only. The issue is: ',
  },
  {
    id: 'targeted-tests',
    label: 'Run targeted tests',
    prompt:
      'Find and run the relevant project tests for the current change, then report the actual outcome.',
  },
];

export type AssistantPageTarget = {
  label: string;
  detail?: string;
  providers: string[];
};

export type AssistantPromptSuggestion = {
  id: string;
  label: string;
  prompt: string;
  intent?: string;
};

export function cleanLabel(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function readableKey(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._/-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function entityLabel(entity: JsonObject) {
  return cleanLabel(entity.label) ?? cleanLabel(entity.name) ?? cleanLabel(entity.id);
}

function selectedEntityFromPageContext(pageContext: JsonObject) {
  const selection = isRecord(pageContext.selection) ? pageContext.selection : null;
  const entities = Array.isArray(pageContext.entities)
    ? pageContext.entities.filter((item): item is JsonObject => isRecord(item))
    : [];
  if (!selection) {
    return entities.length === 1 ? entities[0] : null;
  }

  const selectedPairs = Object.entries(selection)
    .filter(([key, value]) => key.toLowerCase().endsWith('id') && typeof value === 'string')
    .map(([key, value]) => ({ key, value: String(value) }));
  const selectedIds = selectedPairs.map((item) => item.value);
  if (selectedIds.length === 0) {
    return entities.length === 1 ? entities[0] : null;
  }

  return (
    entities.find((entity) => {
      const id = cleanLabel(entity.id);
      return id ? selectedIds.includes(id) : false;
    }) ??
    ({
      type: selectedPairs[0].key.replace(/Id$/, ''),
      id: selectedIds[0],
      label: selectedIds[0],
    } as JsonObject)
  );
}

export function pageTargetFromContext(
  pageContext: JsonObject | undefined,
  providers: string[] = []
) {
  if (!pageContext) {
    return null;
  }
  const selectedEntity = selectedEntityFromPageContext(pageContext);
  const title = cleanLabel(pageContext.title);
  const route = cleanLabel(pageContext.route);
  const surface = cleanLabel(pageContext.surface);
  if (selectedEntity) {
    const kind = cleanLabel(selectedEntity.type);
    const label = entityLabel(selectedEntity);
    if (label) {
      return {
        label: kind ? `${readableKey(kind)}: ${label}` : label,
        detail: title ?? route ?? surface,
        providers,
      };
    }
  }
  if (title) {
    return { label: title, detail: route ?? surface, providers };
  }
  if (surface) {
    return { label: readableKey(surface), detail: route, providers };
  }
  if (route) {
    return { label: route, providers };
  }
  return null;
}

function assistantProviderLabels(metadata: JsonObject): string[] {
  const assistantProviders = metadata.assistant_providers;
  if (!isRecord(assistantProviders)) {
    return [];
  }
  const providers = assistantProviders.providers;
  if (!Array.isArray(providers)) {
    return [];
  }
  return providers
    .filter((item): item is JsonObject => isRecord(item))
    .map((provider) => cleanLabel(provider.label) ?? cleanLabel(provider.id))
    .filter((label): label is string => Boolean(label));
}

export function assistantProviderLabel(metadata: JsonObject): string | undefined {
  const labels = assistantProviderLabels(metadata);
  return labels.length > 0 ? labels.join(', ') : undefined;
}

export function assistantPageTarget(metadata: JsonObject): AssistantPageTarget | null {
  const pageContext = isRecord(metadata.page_context) ? metadata.page_context : undefined;
  return pageTargetFromContext(pageContext, assistantProviderLabels(metadata));
}

export function assistantContextPromptSuggestions(
  metadata: JsonObject
): AssistantPromptSuggestion[] {
  const pageContext = isRecord(metadata.page_context) ? metadata.page_context : undefined;
  const suggestions = Array.isArray(pageContext?.suggestedPrompts)
    ? pageContext.suggestedPrompts
    : [];

  return suggestions
    .filter((suggestion): suggestion is JsonObject => isRecord(suggestion))
    .flatMap((suggestion) => {
      const prompt = cleanLabel(suggestion.prompt);
      if (!prompt) {
        return [];
      }
      return [
        {
          id: cleanLabel(suggestion.id) ?? prompt,
          label: cleanLabel(suggestion.label) ?? prompt,
          prompt,
          intent: cleanLabel(suggestion.intent),
        },
      ];
    })
    .slice(0, 3);
}

function addWorkflowId(ids: Set<string>, value: unknown) {
  const workflowId = cleanLabel(value);
  if (workflowId) {
    ids.add(workflowId);
  }
}

function workflowIdsFromPageContext(pageContext: JsonObject | undefined) {
  const workflowIds = new Set<string>();
  if (!pageContext) {
    return workflowIds;
  }

  const selection = isRecord(pageContext.selection) ? pageContext.selection : undefined;
  addWorkflowId(workflowIds, selection?.workflowId);

  const summary = isRecord(pageContext.summary) ? pageContext.summary : undefined;
  addWorkflowId(workflowIds, summary?.workflowId);

  const entities = Array.isArray(pageContext.entities)
    ? pageContext.entities.filter((item): item is JsonObject => isRecord(item))
    : [];
  entities.forEach((entity) => {
    if (entity.type === 'workflow') {
      addWorkflowId(workflowIds, entity.id);
    }
  });

  return workflowIds;
}

function workflowIdsFromAssistantMetadata(metadata: JsonObject) {
  const workflowIds = new Set<string>();
  addWorkflowId(workflowIds, metadata.workflow_id);
  addWorkflowId(workflowIds, metadata.workflowId);

  const pageContext = isRecord(metadata.page_context) ? metadata.page_context : undefined;
  workflowIdsFromPageContext(pageContext).forEach((workflowId) => workflowIds.add(workflowId));

  return workflowIds;
}

export function workflowIdFromAssistantMetadata(metadata: JsonObject) {
  const first = Array.from(workflowIdsFromAssistantMetadata(metadata))[0];
  return typeof first === 'string' ? first : null;
}

export function workflowIdsFromConversation(conversation: Conversation | null | undefined) {
  return conversation?.metadata
    ? workflowIdsFromAssistantMetadata(conversation.metadata)
    : new Set<string>();
}
