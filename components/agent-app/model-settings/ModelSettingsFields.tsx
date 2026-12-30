import { useState } from 'react';
import { FormField, FormFieldGroup } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { ModelProviderDefinition } from '@/types/integrations';
import {
  type ModelSettings,
  type DeskAccess,
  deskAccessLabels,
  parseOptionalNumber,
} from '../modelProfileForm';
import { Toggle } from '../../library/shadcn/toggle';
import { Input } from '../../library/shadcn/input';
import type { ProviderModelOptionsById } from './providerSettings';
import { FallbackModelFields } from './FallbackModelFields';

type RuntimeTuningField = 'temperature' | 'maxTokens' | 'topP';

type RuntimeTuningValues = Pick<ModelSettings, RuntimeTuningField>;

type RuntimeTuningErrors = Partial<Record<RuntimeTuningField, string>>;

const RUNTIME_TUNING_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  values: RuntimeTuningValues;
}> = [
  {
    id: 'provider-default',
    label: 'Provider default',
    description:
      'Let the provider choose sampling and response length. Safest across model families.',
    values: { temperature: '', maxTokens: '', topP: '' },
  },
  {
    id: 'precise',
    label: 'Precise',
    description: 'More consistent output for extraction, planning, and tool-heavy work.',
    values: { temperature: '0.2', maxTokens: '2048', topP: '0.9' },
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'A practical mix of consistency and variety for general assistant work.',
    values: { temperature: '0.5', maxTokens: '4096', topP: '1' },
  },
  {
    id: 'creative',
    label: 'Creative',
    description: 'More variation for ideation and drafting, with a controlled response limit.',
    values: { temperature: '0.9', maxTokens: '4096', topP: '1' },
  },
];

function DeskAccessField({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: DeskAccess;
  onChange: (value: DeskAccess) => void;
  disabled: boolean;
}) {
  return (
    <FormField
      label="Desk access"
      htmlFor={id}
      description="Applies to all agents using this preset. Automatic checks model capabilities. Tool permissions and approval rules still apply."
      disabled={disabled}
    >
      <NativeSelect
        id={id}
        aria-describedby={id + '-feedback'}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as DeskAccess)}
      >
        {Object.entries(deskAccessLabels).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </NativeSelect>
    </FormField>
  );
}

function runtimeTuningErrors(values: RuntimeTuningValues): RuntimeTuningErrors {
  const errors: RuntimeTuningErrors = {};
  const temperature = parseOptionalNumber(values.temperature);
  const maxTokens = parseOptionalNumber(values.maxTokens);
  const topP = parseOptionalNumber(values.topP);

  if (values.temperature.trim() && temperature === null) {
    errors.temperature = 'Enter a number from 0 to 2.';
  } else if (temperature !== null && (temperature < 0 || temperature > 2)) {
    errors.temperature = 'Temperature must be from 0 to 2.';
  }

  if (values.maxTokens.trim() && maxTokens === null) {
    errors.maxTokens = 'Enter a whole number from 1 to 1,000,000.';
  } else if (
    maxTokens !== null &&
    (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 1_000_000)
  ) {
    errors.maxTokens = 'Max tokens must be a whole number from 1 to 1,000,000.';
  }

  if (values.topP.trim() && topP === null) {
    errors.topP = 'Enter a number from 0 to 1.';
  } else if (topP !== null && (topP < 0 || topP > 1)) {
    errors.topP = 'Top p must be from 0 to 1.';
  }

  return errors;
}

export function hasRuntimeTuningErrors(values: RuntimeTuningValues) {
  return Object.keys(runtimeTuningErrors(values)).length > 0;
}

function activeRuntimeTuningPreset(values: RuntimeTuningValues) {
  return RUNTIME_TUNING_PRESETS.find(
    (preset) =>
      preset.values.temperature === values.temperature.trim() &&
      preset.values.maxTokens === values.maxTokens.trim() &&
      preset.values.topP === values.topP.trim()
  );
}

function RuntimeTuningFields({
  values,
  onChange,
  disabled,
  idPrefix,
}: {
  values: RuntimeTuningValues;
  onChange: (values: RuntimeTuningValues) => void;
  disabled: boolean;
  idPrefix: string;
}) {
  const [touched, setTouched] = useState<Set<RuntimeTuningField>>(new Set());
  const errors = runtimeTuningErrors(values);
  const activePreset = activeRuntimeTuningPreset(values);
  const visibleError = (field: RuntimeTuningField) =>
    touched.has(field) || values[field].trim() ? errors[field] : null;
  const updateField = (field: RuntimeTuningField, value: string) => {
    onChange({ ...values, [field]: value });
  };

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium text-(--agency-shell-text)">Quick preset</legend>
        <div
          className="grid grid-cols-2 gap-2 lg:grid-cols-4"
          role="group"
          aria-label="Runtime tuning preset"
        >
          {RUNTIME_TUNING_PRESETS.map((preset) => (
            <Toggle
              key={preset.id}
              type="button"
              variant="outline"
              size="sm"
              pressed={activePreset?.id === preset.id}
              onPressedChange={(pressed) => {
                if (!pressed) return;
                onChange(preset.values);
                setTouched(new Set());
              }}
              disabled={disabled}
              aria-label={`${preset.label} runtime preset`}
            >
              {preset.label}
            </Toggle>
          ))}
        </div>
        <p className="text-xs leading-5 text-(--agency-shell-muted)">
          {activePreset?.description ??
            'Custom tuning. Values are validated below before this preset can be saved.'}
        </p>
      </fieldset>
      <FormFieldGroup columns={3}>
        <FormField
          label="Temperature"
          htmlFor={`${idPrefix}-temperature`}
          description="Randomness from 0 (stable) to 2 (varied)."
          error={visibleError('temperature')}
          optional
          disabled={disabled}
        >
          <Input
            id={`${idPrefix}-temperature`}
            type="number"
            inputMode="decimal"
            min={0}
            max={2}
            step={0.1}
            value={values.temperature}
            onChange={(event) => updateField('temperature', event.target.value)}
            onBlur={() => setTouched((current) => new Set(current).add('temperature'))}
            disabled={disabled}
            aria-invalid={Boolean(visibleError('temperature'))}
            aria-describedby={`${idPrefix}-temperature-feedback`}
            placeholder="Provider default"
          />
        </FormField>
        <FormField
          label="Max tokens"
          htmlFor={`${idPrefix}-max-tokens`}
          description="Maximum generated tokens; provider limits still apply."
          error={visibleError('maxTokens')}
          optional
          disabled={disabled}
        >
          <Input
            id={`${idPrefix}-max-tokens`}
            type="number"
            inputMode="numeric"
            min={1}
            max={1_000_000}
            step={1}
            value={values.maxTokens}
            onChange={(event) => updateField('maxTokens', event.target.value)}
            onBlur={() => setTouched((current) => new Set(current).add('maxTokens'))}
            disabled={disabled}
            aria-invalid={Boolean(visibleError('maxTokens'))}
            aria-describedby={`${idPrefix}-max-tokens-feedback`}
            placeholder="Provider default"
          />
        </FormField>
        <FormField
          label="Top p"
          htmlFor={`${idPrefix}-top-p`}
          description="Token sampling range from 0 (narrow) to 1 (full)."
          error={visibleError('topP')}
          optional
          disabled={disabled}
        >
          <Input
            id={`${idPrefix}-top-p`}
            type="number"
            inputMode="decimal"
            min={0}
            max={1}
            step={0.1}
            value={values.topP}
            onChange={(event) => updateField('topP', event.target.value)}
            onBlur={() => setTouched((current) => new Set(current).add('topP'))}
            disabled={disabled}
            aria-invalid={Boolean(visibleError('topP'))}
            aria-describedby={`${idPrefix}-top-p-feedback`}
            placeholder="Provider default"
          />
        </FormField>
      </FormFieldGroup>
    </div>
  );
}

const capabilityOptions = [
  ['supportsTools', 'Supports tools'],
  ['supportsStructuredOutput', 'Structured output'],
  ['supportsVision', 'Vision'],
  ['supportsStreaming', 'Streaming'],
] as const;

export function ModelSettingsFields({
  idPrefix,
  form,
  providers,
  primaryProviderId,
  modelOptionsByProvider,
  disabled,
  onChange,
  compact = false,
}: {
  idPrefix: string;
  form: ModelSettings;
  providers: ModelProviderDefinition[];
  primaryProviderId: string;
  modelOptionsByProvider?: ProviderModelOptionsById;
  disabled: boolean;
  onChange: (patch: Partial<ModelSettings>) => void;
  compact?: boolean;
}) {
  const options = (
    <div className="grid gap-2 md:grid-cols-2">
      {capabilityOptions.map(([key, label]) => (
        <label
          key={key}
          className={
            compact
              ? 'flex items-center gap-2 text-sm text-neutral-700 dark:text-slate-300'
              : 'flex items-center gap-2 rounded-lg border border-(--agency-shell-border) bg-(--agency-row-hover) px-3 py-2.5 text-sm text-(--agency-shell-text)'
          }
        >
          <Input
            type="checkbox"
            checked={form[key]}
            onChange={(event) => onChange({ [key]: event.target.checked })}
            disabled={disabled}
          />
          {label}
        </label>
      ))}
    </div>
  );
  return (
    <>
      <FallbackModelFields
        idPrefix={idPrefix}
        strategy={form.fallbackStrategy}
        models={form.fallbackModels}
        policy={form.fallbackPolicy}
        providers={providers}
        primaryProviderId={primaryProviderId}
        modelOptionsByProvider={modelOptionsByProvider}
        disabled={disabled}
        onChange={onChange}
      />
      <RuntimeTuningFields
        idPrefix={idPrefix}
        values={form}
        onChange={onChange}
        disabled={disabled}
      />
      <DeskAccessField
        id={idPrefix + '-desk-access'}
        value={form.deskAccess}
        onChange={(deskAccess) => onChange({ deskAccess })}
        disabled={disabled}
      />

      {compact ? (
        options
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-(--agency-shell-text)">
            Model capabilities
          </legend>
          {options}
        </fieldset>
      )}
    </>
  );
}
