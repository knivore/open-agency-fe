import { isRecord } from '@/lib/utils';

const REDACTED_VALUE = '[REDACTED]';

const SENSITIVE_KEY_FRAGMENTS = [
  'authorization',
  'apikey',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'clientsecret',
  'secret',
  'password',
  'passwd',
  'privatekey',
  'credential',
  'webhooksecret',
  'sessioncookie',
  'setcookie',
];

const SENSITIVE_TOKEN_PATTERN =
  /\b(Bearer\s+)[A-Za-z0-9._~+/=-]+|\b(sk-[A-Za-z0-9_-]{8,})\b|\b(xox[a-z]-[A-Za-z0-9-]{8,})\b|\b(gh[pousr]_[A-Za-z0-9_]{8,})\b|\b(glpat-[A-Za-z0-9_-]{8,})\b/g;

function isSensitiveKey(key: string) {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normalized === 'token' || normalized === 'auth') {
    return true;
  }
  if (normalized.endsWith('token') && normalized !== 'maxtoken' && normalized !== 'maxtokens') {
    return true;
  }
  return SENSITIVE_KEY_FRAGMENTS.some((fragment) => normalized.includes(fragment));
}

function redactSensitiveString(value: string) {
  return value.replace(SENSITIVE_TOKEN_PATTERN, (_match, bearerPrefix) => {
    if (typeof bearerPrefix === 'string' && bearerPrefix.length > 0) {
      return `${bearerPrefix}${REDACTED_VALUE}`;
    }
    return REDACTED_VALUE;
  });
}

const TOKEN_ACCOUNTING_KEYS = new Set([
  'prompt_tokens',
  'completion_tokens',
  'total_tokens',
  'input_tokens',
  'output_tokens',
  'input_token_estimate',
  'total_token_allowance',
  'requested_output_token_limit',
  'estimated_prompt_tokens',
  'remaining_context_tokens',
  'reserved_completion_tokens',
  'estimated_total_context_tokens',
]);

export function sanitizeForDisplay(value: unknown, key = ''): unknown {
  // Preserve typed accounting metrics, never credential strings or server-redacted values.
  const metricKey = key.toLowerCase();
  const isCount =
    TOKEN_ACCOUNTING_KEYS.has(metricKey) &&
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0;
  const isFlag = metricKey === 'total_token_limit_verified' && typeof value === 'boolean';
  if (
    key &&
    (isSensitiveKey(key) ||
      TOKEN_ACCOUNTING_KEYS.has(metricKey) ||
      metricKey === 'total_token_limit_verified') &&
    !isCount &&
    !isFlag
  ) {
    return REDACTED_VALUE;
  }
  if (typeof value === 'string') {
    return redactSensitiveString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForDisplay(item, key));
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [
        entryKey,
        sanitizeForDisplay(entryValue, entryKey),
      ])
    );
  }
  return value;
}

export function formatValue(value: unknown) {
  if (value == null) {
    return '—';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function stableJson(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return formatValue(value);
  }
}

export function truncatePreview(value: string, maxLength = 120) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

export function stringRecordValue(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return null;
}
