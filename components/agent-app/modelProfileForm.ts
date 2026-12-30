import type { BehaviorTuningProfile } from '@/types/agents';
import type {
  ModelFallbackRetryReason,
  ModelFallbackStrategy,
  ModelProviderDefinition,
} from '@/types/integrations';

export const MAX_FALLBACK_MODELS = 5;
export const FALLBACK_RETRY_REASONS: ModelFallbackRetryReason[] = [
  'rate_limit',
  'timeout',
  'service_unavailable',
  'network',
  'auth',
];

export const deskAccessLabels = {
  auto: 'Automatic',
  tasks: 'Chat and tasks',
  chat: 'Chat only',
  activity: 'Activity only',
} as const;
export type DeskAccess = keyof typeof deskAccessLabels;

export function deskAccessFor(profile?: BehaviorTuningProfile): DeskAccess {
  const value = profile?.parameters?.desk_access;
  return value === 'tasks' || value === 'chat' || value === 'activity'
    ? value
    : 'auto';
}

export type ProfileFormState = ModelSettings & { provider: string };
export type ModelSettings = {
  name: string;
  description: string;
  model: string;
  temperature: string;
  maxTokens: string;
  topP: string;
  deskAccess: DeskAccess;
  supportsTools: boolean;
  supportsStructuredOutput: boolean;
  supportsVision: boolean;
  supportsStreaming: boolean;
  oauthProfileId: string;
  fallbackStrategy: ModelFallbackStrategy;
  fallbackModels: ProfileFallbackFormTarget[];
  fallbackPolicy: ProfileFallbackPolicyForm;
};

export type ProfileFallbackFormTarget = {
  provider: string;
  model: string;
};

export type ProfileFallbackPolicyForm = {
  retryOn: ModelFallbackRetryReason[];
  sameProviderOnly: boolean;
  requireCapabilityMatch: boolean;
};

export function toFormState(profile?: BehaviorTuningProfile): ProfileFormState {
  const retryOn = profile?.fallbackPolicy?.retry_on;
  return {
    name: profile?.name ?? '',
    description: profile?.description ?? '',
    provider: profile?.provider ?? '',
    model: profile?.model ?? '',
    temperature:
      profile?.temperature == null ? '' : String(profile.temperature),
    maxTokens: profile?.maxTokens == null ? '' : String(profile.maxTokens),
    topP: profile?.topP == null ? '' : String(profile.topP),
    deskAccess: deskAccessFor(profile),
    supportsTools: profile?.supportsTools ?? true,
    supportsStructuredOutput: profile?.supportsStructuredOutput ?? false,
    supportsVision: profile?.supportsVision ?? false,
    supportsStreaming: profile?.supportsStreaming ?? true,
    oauthProfileId:
      typeof profile?.parameters?.oauth_profile_id === 'string'
        ? profile.parameters.oauth_profile_id
        : '',
    fallbackStrategy: profile?.fallbackStrategy ?? 'auto',
    fallbackModels:
      profile?.fallbackModels?.slice(0, MAX_FALLBACK_MODELS).map((target) => ({
        provider: target.provider ?? profile.provider,
        model: target.model,
      })) ?? [],
    fallbackPolicy: {
      retryOn:
        Array.isArray(retryOn) && retryOn.length > 0
          ? retryOn
          : FALLBACK_RETRY_REASONS,
      sameProviderOnly: profile?.fallbackPolicy?.same_provider_only ?? false,
      requireCapabilityMatch:
        profile?.fallbackPolicy?.require_capability_match ?? true,
    },
  };
}

export function parseOptionalNumber(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function toFallbackPayload(
  fallbackStrategy: ModelFallbackStrategy,
  fallbackModels: ProfileFallbackFormTarget[],
  fallbackPolicy: ProfileFallbackPolicyForm
) {
  return {
    fallback_strategy: fallbackStrategy,
    fallback_policy: {
      retry_on: fallbackPolicy.retryOn,
      same_provider_only: fallbackPolicy.sameProviderOnly,
      require_capability_match: fallbackPolicy.requireCapabilityMatch,
    },
    fallback_models:
      fallbackStrategy === 'manual'
        ? fallbackModels
            .filter((target) => target.model.trim())
            .slice(0, MAX_FALLBACK_MODELS)
            .map((target) => {
              const provider = target.provider.trim();
              return provider
                ? { provider, model: target.model.trim() }
                : { model: target.model.trim() };
            })
        : [],
  };
}

type ProfileConnection = {
  providerId: string;
  baseUrl: string | null;
  apiKey: string | null;
};

export function profileConnection(
  providers: ModelProviderDefinition[],
  providerId: string
): ProfileConnection {
  const provider = providers.find((item) => item.id === providerId);
  const key = provider?.config?.api_key;
  return {
    providerId,
    baseUrl: provider?.endpoint?.base_url ?? null,
    apiKey: typeof key === 'string' && key.trim() ? key : null,
  };
}

// Creation, OAuth, catalog and edits all serialize the same settings. A model-only
// switch stays a minimal patch so it cannot overwrite unrelated tuning.
export function profilePayload(
  state: ModelSettings,
  { providerId, baseUrl, apiKey }: ProfileConnection,
  existing?: BehaviorTuningProfile
) {
  const payload = {
    name: state.name.trim(),
    description: state.description.trim() || null,
    provider: providerId,
    model: state.model.trim(),
    base_url: baseUrl,
    api_key_ref: apiKey,
    temperature: parseOptionalNumber(state.temperature),
    max_tokens: parseOptionalNumber(state.maxTokens),
    top_p: parseOptionalNumber(state.topP),
    supports_tools: state.supportsTools,
    supports_structured_output: state.supportsStructuredOutput,
    supports_vision: state.supportsVision,
    supports_streaming: state.supportsStreaming,
    ...toFallbackPayload(
      state.fallbackStrategy,
      state.fallbackModels,
      state.fallbackPolicy
    ),
  };
  // The API replaces the entire parameter map. Keep custom context limits and
  // embedding settings when desk access changes, including a reset to automatic.
  const oauth = state.oauthProfileId.trim();
  if (!oauth && state.deskAccess === deskAccessFor(existing)) return payload;
  const parameters = { ...existing?.parameters };
  if (state.deskAccess === 'auto') delete parameters.desk_access;
  else parameters.desk_access = state.deskAccess;
  if (oauth) parameters.oauth_profile_id = oauth;
  return { ...payload, parameters };
}
