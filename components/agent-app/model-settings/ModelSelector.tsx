import { useState } from 'react';
import type { ModelProviderDefinition } from '@/types/integrations';
import { FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { ModelProviderModelOption } from '@/lib/api/backend/models';
import { providerPresetForFamily, providerFamilyFromProvider } from './providerPresets';
import {
  defaultOAuthProfileId,
  oauthProfilesForProvider,
  stringFromConfig,
  CUSTOM_MODEL_OPTION,
} from './providerSettings';
import { Input } from '../../library/shadcn/input';

export function OAuthAccountField({
  provider,
  id,
  value,
  onChange,
  disabled,
  showHint = false,
}: {
  provider?: ModelProviderDefinition;
  id: string;
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
  showHint?: boolean;
}) {
  if (!provider || !providerPresetForFamily(providerFamilyFromProvider(provider)).requiresOAuth)
    return null;
  return (
    <FormField
      label="OAuth account"
      htmlFor={id}
      optional={showHint}
      description={
        showHint
          ? 'Use the connection default unless this preset needs a specific account.'
          : undefined
      }
    >
      <NativeSelect
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-describedby={showHint ? id + '-feedback' : undefined}
        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      >
        <option value="">Use connection default ({defaultOAuthProfileId(provider)})</option>
        {oauthProfilesForProvider(provider).map(({ id, data }) => {
          const account = stringFromConfig(data.account_id);
          return (
            <option key={id} value={id}>
              {id}
              {account ? ' (' + account + ')' : ''}
            </option>
          );
        })}
      </NativeSelect>
    </FormField>
  );
}

export function ModelSelector({
  id,
  label = 'Model',
  value,
  onChange,
  options,
  placeholder,
  disabled,
  error,
  required = false,
  onBlur,
}: {
  id: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: ModelProviderModelOption[];
  placeholder: string;
  disabled: boolean;
  error?: string | null;
  required?: boolean;
  onBlur?: () => void;
}) {
  const [customMode, setCustomMode] = useState(false);
  const modelIds = new Set(options.map((option) => option.id));
  const usesCustomModel = Boolean(value) && !modelIds.has(value);
  const selectValue = customMode || usesCustomModel ? CUSTOM_MODEL_OPTION : value;

  return (
    <FormField label={label} htmlFor={id} error={error} required={required} disabled={disabled}>
      <NativeSelect
        id={id}
        required={required}
        value={selectValue}
        onChange={(event) => {
          const nextValue = event.target.value;
          if (nextValue === CUSTOM_MODEL_OPTION) {
            setCustomMode(true);
            onChange('');
            return;
          }
          setCustomMode(false);
          onChange(nextValue);
        }}
        disabled={disabled}
        onBlur={onBlur}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-feedback`}
        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      >
        <option value="">Select a model</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name && option.name !== option.id ? `${option.name} (${option.id})` : option.id}
          </option>
        ))}
        <option value={CUSTOM_MODEL_OPTION}>Custom model ID...</option>
      </NativeSelect>
      {customMode || usesCustomModel || options.length === 0 ? (
        <Input
          aria-label={`${label} custom value`}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-feedback`}
        />
      ) : null}
    </FormField>
  );
}
