import type { ModelProviderModelOption } from '@/lib/api/backend/models';
import type { ModelProviderDefinition } from '@/types/integrations';
import type { ModelSettings } from '../modelProfileForm';

export const OPENAI_CODEX_CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann';

export const OPENAI_CODEX_REDIRECT_URI = 'http://localhost:1455/auth/callback';

export type ProviderFamily =
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'ollama'
  | 'openai_compatible'
  | 'huggingface'
  | 'xai'
  | 'deepseek'
  | 'qwen'
  | 'openai_codex'
  | 'azure_openai';

export type ProviderFormState = {
  family: ProviderFamily;
  name: string;
  providerId: string;
  baseUrl: string;
  apiKey: string;
  clientId?: string;
  tenantId?: string;
  redirectUri?: string;
  authProfileId?: string;
};

export type ProviderEditFormState = ProviderFormState & {
  description: string;
};

type ProviderPresetDefaultProfile = {
  name: string;
  description: string;
  temperature: string;
  maxTokens: string;
  topP: string;
};

type ProviderPreset = {
  label: string;
  providerType: string;
  defaultName: string;
  defaultBaseUrl: string;
  modelHint: string;
  modelOptions: ModelProviderModelOption[];
  requiresApiKey: boolean;
  requiresOAuth?: boolean;
  defaultProfile?: ProviderPresetDefaultProfile;
};

export type CreateLlmModelState = ModelSettings & {
  mode: 'existing' | 'new';
  provider: ProviderFormState;
  selectedProviderId: string;
};

export const PROVIDER_PRESETS: Record<ProviderFamily, ProviderPreset> = {
  openai: {
    label: 'OpenAI',
    providerType: 'openai',
    defaultName: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    modelHint: 'gpt-5.5',
    modelOptions: [
      { id: 'gpt-5.5', name: 'GPT-5.5' },
      { id: 'gpt-5.5-pro', name: 'GPT-5.5 Pro' },
      { id: 'gpt-5.4', name: 'GPT-5.4' },
      { id: 'gpt-5.4-pro', name: 'GPT-5.4 Pro' },
      { id: 'gpt-5.4-mini', name: 'GPT-5.4 mini' },
      { id: 'gpt-5.4-nano', name: 'GPT-5.4 nano' },
      { id: 'gpt-5-mini', name: 'GPT-5 mini' },
      { id: 'gpt-5-nano', name: 'GPT-5 nano' },
      { id: 'gpt-5', name: 'GPT-5' },
      { id: 'gpt-4.1', name: 'GPT-4.1' },
      { id: 'gpt-4.1-mini', name: 'GPT-4.1 mini' },
      { id: 'gpt-4o', name: 'GPT-4o' },
      { id: 'gpt-4o-mini', name: 'GPT-4o mini' },
    ],
    requiresApiKey: true,
  },
  anthropic: {
    label: 'Anthropic Claude',
    providerType: 'anthropic',
    defaultName: 'Anthropic',
    defaultBaseUrl: '',
    modelHint: 'claude-opus-4-7',
    modelOptions: [
      { id: 'claude-opus-4-7', name: 'Claude Opus 4.7' },
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
      { id: 'claude-haiku-4-5-20251001', name: 'Claude Haiku 4.5' },
      { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5' },
      { id: 'claude-opus-4-1', name: 'Claude Opus 4.1' },
      { id: 'claude-3-5-haiku-latest', name: 'Claude 3.5 Haiku' },
    ],
    requiresApiKey: true,
  },
  google: {
    label: 'Google Gemini',
    providerType: 'google',
    defaultName: 'Google Gemini',
    defaultBaseUrl: '',
    modelHint: 'gemini-3.1-pro-preview',
    modelOptions: [
      { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro Preview' },
      { id: 'gemini-3.1-pro-preview-customtools', name: 'Gemini 3.1 Pro Preview Custom Tools' },
      { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash Preview' },
      { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite' },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash-Lite' },
    ],
    requiresApiKey: true,
  },
  ollama: {
    label: 'Ollama',
    providerType: 'ollama',
    defaultName: 'Ollama Local',
    defaultBaseUrl: 'http://host.docker.internal:11434',
    // Tags are local to each server. A new connection has no inventory yet.
    modelHint: '',
    modelOptions: [],
    requiresApiKey: false,
  },
  openai_compatible: {
    label: 'OpenAI-compatible',
    providerType: 'openai_compatible',
    defaultName: 'OpenAI-compatible Gateway',
    defaultBaseUrl: 'http://localhost:8001/v1',
    modelHint: 'model-id',
    modelOptions: [{ id: 'model-id', name: 'Custom model ID' }],
    requiresApiKey: false,
  },
  huggingface: {
    label: 'HuggingFace TGI',
    providerType: 'openai_compatible',
    defaultName: 'HuggingFace TGI',
    defaultBaseUrl: 'https://your-endpoint/v1',
    modelHint: 'meta-llama/Llama-3.1-8B-Instruct',
    modelOptions: [
      { id: 'meta-llama/Llama-3.1-8B-Instruct', name: 'Llama 3.1 8B Instruct' },
      { id: 'mistralai/Mistral-7B-Instruct-v0.3', name: 'Mistral 7B Instruct' },
    ],
    requiresApiKey: true,
  },
  xai: {
    label: 'xAI / Grok',
    providerType: 'openai_compatible',
    defaultName: 'xAI',
    defaultBaseUrl: 'https://api.x.ai/v1',
    modelHint: 'grok-4.3',
    modelOptions: [
      { id: 'grok-4.3', name: 'Grok 4.3' },
      { id: 'grok-4.20', name: 'Grok 4.20' },
      { id: 'grok-4-1-fast-reasoning', name: 'Grok 4.1 Fast Reasoning' },
      { id: 'grok-4-1-fast-non-reasoning', name: 'Grok 4.1 Fast Non-Reasoning' },
      { id: 'grok-4-fast-reasoning', name: 'Grok 4 Fast Reasoning' },
      { id: 'grok-4-fast-non-reasoning', name: 'Grok 4 Fast Non-Reasoning' },
      { id: 'grok-4', name: 'Grok 4' },
    ],
    requiresApiKey: true,
  },
  deepseek: {
    label: 'DeepSeek',
    providerType: 'deepseek',
    defaultName: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com',
    modelHint: 'deepseek-v4-flash',
    modelOptions: [
      { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash' },
      { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro' },
      { id: 'deepseek-chat', name: 'DeepSeek Chat (legacy)' },
      { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner (legacy)' },
    ],
    requiresApiKey: true,
  },
  qwen: {
    label: 'Qwen / DashScope',
    providerType: 'qwen',
    defaultName: 'Qwen',
    defaultBaseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    modelHint: 'qwen-plus',
    modelOptions: [
      { id: 'qwen-plus', name: 'Qwen Plus' },
      { id: 'qwen-max', name: 'Qwen Max' },
      { id: 'qwen-flash', name: 'Qwen Flash' },
      { id: 'qwen3.5-plus', name: 'Qwen3.5 Plus' },
      { id: 'qwen3.5-flash', name: 'Qwen3.5 Flash' },
      { id: 'qwen3-coder-plus', name: 'Qwen3 Coder Plus' },
    ],
    requiresApiKey: true,
  },
  openai_codex: {
    label: 'OpenAI Codex',
    providerType: 'openai_codex',
    defaultName: 'OpenAI Codex',
    defaultBaseUrl: 'https://codex-api.openai.com/v1',
    // This connection uses the backend CLI's account-specific model list.
    // A fixed default can keep suggesting retired models after a catalog change.
    modelHint: '',
    modelOptions: [],
    requiresApiKey: false,
    requiresOAuth: true,
    defaultProfile: {
      name: 'OpenAI Codex',
      description: 'OpenAI Codex via OAuth 2.1 PKCE',
      temperature: '0.7',
      maxTokens: '4096',
      topP: '1.0',
    },
  },
  azure_openai: {
    label: 'Azure OpenAI (OAuth)',
    providerType: 'azure_openai',
    defaultName: 'Azure OpenAI',
    defaultBaseUrl: '',
    modelHint: 'gpt-5.5',
    modelOptions: [
      { id: 'gpt-5.5', name: 'GPT-5.5 deployment' },
      { id: 'gpt-5.4', name: 'GPT-5.4 deployment' },
      { id: 'gpt-5.4-mini', name: 'GPT-5.4 mini deployment' },
      { id: 'gpt-4o', name: 'GPT-4o deployment' },
      { id: 'gpt-4.1', name: 'GPT-4.1 deployment' },
    ],
    requiresApiKey: false,
    requiresOAuth: true,
    defaultProfile: {
      name: 'Azure OpenAI GPT-4o',
      description: 'Azure OpenAI via Microsoft Entra ID',
      temperature: '0.7',
      maxTokens: '4096',
      topP: '1.0',
    },
  },
};

export function slugify(value: string) {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'provider'
  );
}

export function providerPresetForFamily(family: ProviderFamily) {
  return PROVIDER_PRESETS[family];
}

export function defaultProviderForm(family: ProviderFamily = 'ollama'): ProviderFormState {
  const preset = providerPresetForFamily(family);
  return {
    family,
    name: preset.defaultName,
    providerId: slugify(preset.defaultName),
    baseUrl: preset.defaultBaseUrl,
    apiKey: '',
    clientId: '',
    tenantId: '',
    redirectUri: OPENAI_CODEX_REDIRECT_URI,
    authProfileId: 'default',
  };
}

function isProviderFamily(value: unknown): value is ProviderFamily {
  return typeof value === 'string' && value in PROVIDER_PRESETS;
}

export function providerFamilyFromProvider(provider: ModelProviderDefinition): ProviderFamily {
  if (isProviderFamily(provider.config?.provider_family)) {
    return provider.config.provider_family;
  }
  if (isProviderFamily(provider.provider_type)) {
    return provider.provider_type;
  }
  return 'openai_compatible';
}
