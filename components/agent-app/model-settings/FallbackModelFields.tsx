import { ArrowUp, ArrowDown, Trash2, Plus } from 'lucide-react';
import type {
  ModelFallbackRetryReason,
  ModelFallbackStrategy,
  ModelProviderDefinition,
} from '@/types/integrations';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  type ProfileFallbackFormTarget,
  type ProfileFallbackPolicyForm,
  MAX_FALLBACK_MODELS,
  FALLBACK_RETRY_REASONS,
} from '../modelProfileForm';
import {
  type ProviderModelOptionsById,
  defaultFallbackTarget,
  modelOptionsForProvider,
  fallbackStatusLabel,
  firstModelForProvider,
  modelHintForProvider,
} from './providerSettings';
import { Label } from '../../library/shadcn/label';
import { Button } from '../../library/shadcn/button';
import { ModelSelector } from './ModelSelector';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '../../library/shadcn/tooltip';
import { Badge } from '../../library/shadcn/badge';
import { Input } from '../../library/shadcn/input';

const FALLBACK_RETRY_REASON_LABELS: Record<ModelFallbackRetryReason, string> = {
  rate_limit: 'Rate limit',
  timeout: 'Timeout',
  service_unavailable: 'Service unavailable',
  network: 'Network',
  auth: 'Auth',
};

const FALLBACK_RETRY_REASON_TITLES: Record<ModelFallbackRetryReason, string> = {
  rate_limit: 'Switch when the provider reports quota or rate-limit pressure.',
  timeout: 'Switch when the model request times out.',
  service_unavailable: 'Switch on temporary provider outages or overloaded service responses.',
  network: 'Switch on connection or transport failures.',
  auth: 'Switch on access failures such as unauthorized or forbidden responses.',
};

export function FallbackModelFields({
  idPrefix,
  strategy,
  models,
  policy,
  providers,
  primaryProviderId,
  modelOptionsByProvider,
  disabled,
  onChange,
}: {
  idPrefix: string;
  strategy: ModelFallbackStrategy;
  models: ProfileFallbackFormTarget[];
  policy: ProfileFallbackPolicyForm;
  providers: ModelProviderDefinition[];
  primaryProviderId: string;
  modelOptionsByProvider?: ProviderModelOptionsById;
  disabled: boolean;
  onChange: (next: {
    fallbackStrategy: ModelFallbackStrategy;
    fallbackModels: ProfileFallbackFormTarget[];
    fallbackPolicy: ProfileFallbackPolicyForm;
  }) => void;
}) {
  const updatePolicy = (nextPolicy: ProfileFallbackPolicyForm) => {
    onChange({ fallbackStrategy: strategy, fallbackModels: models, fallbackPolicy: nextPolicy });
  };

  const toggleRetryReason = (reason: ModelFallbackRetryReason, checked: boolean) => {
    const nextRetryOn = checked
      ? [...new Set([...policy.retryOn, reason])]
      : policy.retryOn.filter((item) => item !== reason);
    updatePolicy({ ...policy, retryOn: nextRetryOn.length > 0 ? nextRetryOn : [reason] });
  };

  const addFallback = () => {
    if (models.length >= MAX_FALLBACK_MODELS) {
      return;
    }
    onChange({
      fallbackStrategy: strategy,
      fallbackModels: [
        ...models,
        defaultFallbackTarget(providers, primaryProviderId, modelOptionsByProvider),
      ],
      fallbackPolicy: policy,
    });
  };

  const updateModel = (index: number, nextModel: ProfileFallbackFormTarget) => {
    onChange({
      fallbackStrategy: strategy,
      fallbackModels: models.map((model, modelIndex) => (modelIndex === index ? nextModel : model)),
      fallbackPolicy: policy,
    });
  };

  const removeModel = (index: number) => {
    onChange({
      fallbackStrategy: strategy,
      fallbackModels: models.filter((_, modelIndex) => modelIndex !== index),
      fallbackPolicy: policy,
    });
  };

  const moveModel = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= models.length) {
      return;
    }
    const nextModels = [...models];
    [nextModels[index], nextModels[nextIndex]] = [nextModels[nextIndex], nextModels[index]];
    onChange({ fallbackStrategy: strategy, fallbackModels: nextModels, fallbackPolicy: policy });
  };

  const updateStrategy = (fallbackStrategy: ModelFallbackStrategy) => {
    onChange({
      fallbackStrategy,
      fallbackModels:
        fallbackStrategy === 'manual' && models.length === 0 && providers.length > 0
          ? [defaultFallbackTarget(providers, primaryProviderId, modelOptionsByProvider)]
          : models,
      fallbackPolicy: policy,
    });
  };

  return (
    <div className="space-y-3 rounded-md border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[rgba(10,17,30,0.84)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Label htmlFor={`${idPrefix}-fallback-strategy`}>Fallback models</Label>
        <div className="inline-flex overflow-hidden rounded-md border border-neutral-200 bg-neutral-50 dark:border-white/10 dark:bg-white/5">
          {(['auto', 'manual', 'disabled'] as ModelFallbackStrategy[]).map((option) => (
            <Button
              key={option}
              type="button"
              variant={strategy === option ? 'default' : 'ghost'}
              className="h-8 rounded-none px-3 text-xs capitalize"
              disabled={disabled}
              onClick={() => updateStrategy(option)}
            >
              {option}
            </Button>
          ))}
        </div>
        <NativeSelect
          id={`${idPrefix}-fallback-strategy`}
          value={strategy}
          onChange={(event) => updateStrategy(event.target.value as ModelFallbackStrategy)}
          disabled={disabled}
          className="sr-only"
        >
          <option value="auto">Auto</option>
          <option value="manual">Manual</option>
          <option value="disabled">Disabled</option>
        </NativeSelect>
      </div>

      {strategy === 'manual' ? (
        <div className="space-y-3">
          {models.map((fallback, index) => {
            const selectedModelOptions = modelOptionsForProvider(
              providers,
              fallback.provider,
              modelOptionsByProvider
            );
            const status = fallbackStatusLabel(fallback, providers, modelOptionsByProvider);
            const moveUpLabel = `Move backup ${index + 1} up`;
            const moveDownLabel = `Move backup ${index + 1} down`;
            const removeLabel = `Remove backup ${index + 1}`;
            return (
              <div
                key={`${index}-${fallback.provider}`}
                className="grid gap-2 md:grid-cols-[1fr_1fr_auto]"
              >
                <div className="space-y-1.5">
                  <Label htmlFor={`${idPrefix}-fallback-provider-${index}`}>
                    Backup {index + 1} provider
                  </Label>
                  <NativeSelect
                    id={`${idPrefix}-fallback-provider-${index}`}
                    value={fallback.provider}
                    onChange={(event) => {
                      const provider = event.target.value;
                      updateModel(index, {
                        provider,
                        model: provider
                          ? firstModelForProvider(providers, provider, modelOptionsByProvider)
                          : '',
                      });
                    }}
                    disabled={disabled || providers.length === 0}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">Select a provider</option>
                    {providers.map((provider) => (
                      <option key={provider.id} value={provider.id}>
                        {provider.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <ModelSelector
                  key={`${fallback.provider}-${index}`}
                  id={`${idPrefix}-fallback-model-${index}`}
                  label={`Backup ${index + 1} model`}
                  value={fallback.model}
                  onChange={(model) => updateModel(index, { ...fallback, model })}
                  options={selectedModelOptions}
                  placeholder={
                    fallback.provider
                      ? modelHintForProvider(providers, fallback.provider)
                      : 'model-id'
                  }
                  disabled={disabled}
                />
                <div className="flex items-end gap-1">
                  <TooltipProvider delayDuration={150}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={disabled || index === 0}
                          onClick={() => moveModel(index, -1)}
                          aria-label={moveUpLabel}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{moveUpLabel}</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={disabled || index === models.length - 1}
                          onClick={() => moveModel(index, 1)}
                          aria-label={moveDownLabel}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{moveDownLabel}</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={disabled}
                          onClick={() => removeModel(index)}
                          aria-label={removeLabel}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{removeLabel}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <div className="md:col-span-3">
                  <Badge variant={status.variant}>{status.label}</Badge>
                </div>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            className="gap-2"
            disabled={disabled || models.length >= MAX_FALLBACK_MODELS || providers.length === 0}
            onClick={addFallback}
          >
            <Plus className="h-4 w-4" />
            Add backup
          </Button>
        </div>
      ) : strategy === 'auto' ? (
        <p className="text-xs text-neutral-500 dark:text-slate-400">
          Auto checks installed models on the same local Ollama server. For other providers, choose
          Manual to set backups.
        </p>
      ) : (
        <p className="text-xs text-neutral-500 dark:text-slate-400">
          Disabled stops the run when the primary model fails.
        </p>
      )}

      {strategy !== 'disabled' ? (
        <div className="space-y-2 border-t border-neutral-200 pt-3 dark:border-white/10">
          <div className="text-xs font-medium uppercase text-neutral-500 dark:text-slate-400">
            Fallback policy
          </div>
          <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
            {FALLBACK_RETRY_REASONS.map((reason) => (
              <label
                key={reason}
                className="flex items-center gap-2 text-neutral-700 dark:text-slate-300"
              >
                <Input
                  type="checkbox"
                  checked={policy.retryOn.includes(reason)}
                  disabled={disabled}
                  title={FALLBACK_RETRY_REASON_TITLES[reason]}
                  onChange={(event) => toggleRetryReason(reason, event.target.checked)}
                />
                <span>{FALLBACK_RETRY_REASON_LABELS[reason]}</span>
              </label>
            ))}
          </div>
          <div className="grid gap-2 text-xs sm:grid-cols-2">
            <label className="flex items-center gap-2 text-neutral-700 dark:text-slate-300">
              <Input
                type="checkbox"
                checked={policy.sameProviderOnly}
                disabled={disabled}
                title="Only use fallback models from the same provider as the primary model."
                onChange={(event) =>
                  updatePolicy({ ...policy, sameProviderOnly: event.target.checked })
                }
              />
              <span>Same provider only</span>
            </label>
            <label className="flex items-center gap-2 text-neutral-700 dark:text-slate-300">
              <Input
                type="checkbox"
                checked={policy.requireCapabilityMatch}
                disabled={disabled}
                title="Require backups to support the primary model preset's enabled tools, structured output, vision, and streaming capabilities."
                onChange={(event) =>
                  updatePolicy({ ...policy, requireCapabilityMatch: event.target.checked })
                }
              />
              <span>Match capabilities</span>
            </label>
          </div>
        </div>
      ) : null}
    </div>
  );
}
