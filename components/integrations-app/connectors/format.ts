import type { IntegrationProvider } from '@/types/integrations';
import type { SmartHomeEntitySummary } from '@/lib/api/backend/smartHome';

export function statusVariant(status: IntegrationProvider['status']) {
  switch (status) {
    case 'configured':
    case 'enabled':
      return 'successful';
    case 'planned':
      return 'secondary';
    case 'disabled':
    case 'unsupported':
      return 'failed';
    default:
      return 'outline';
  }
}

export function providerStatusLabel(status: IntegrationProvider['status']) {
  return status === 'planned' ? 'setup ready' : status;
}

export function integrationStatusCue(status: IntegrationProvider['status']) {
  switch (status) {
    case 'configured':
    case 'enabled':
      return {
        accent: 'bg-success-500',
        badge:
          'border-success-200 bg-success-50 text-success-800 dark:border-emerald-400/25 dark:bg-emerald-500/12 dark:text-emerald-100',
        card: 'border-success-200 bg-success-50/30 dark:border-emerald-400/25 dark:bg-[linear-gradient(180deg,rgba(8,28,26,0.96)_0%,rgba(11,26,24,0.94)_100%)]',
      };
    case 'planned':
      return {
        accent: 'bg-secondary-500',
        badge:
          'border-secondary-200 bg-secondary-50 text-secondary-800 dark:border-sky-400/20 dark:bg-sky-500/12 dark:text-sky-100',
        card: 'border-secondary-200 bg-secondary-50/30 dark:border-sky-400/20 dark:bg-[linear-gradient(180deg,rgba(15,22,40,0.96)_0%,rgba(11,19,34,0.95)_100%)]',
      };
    case 'disabled':
    case 'unsupported':
      return {
        accent: 'bg-destructive-500',
        badge:
          'border-destructive-200 bg-destructive-50 text-destructive-800 dark:border-red-400/25 dark:bg-red-500/12 dark:text-red-100',
        card: 'border-destructive-200 bg-destructive-50/25 dark:border-red-400/25 dark:bg-[linear-gradient(180deg,rgba(38,17,20,0.96)_0%,rgba(26,15,18,0.95)_100%)]',
      };
    default:
      return {
        accent: 'bg-primary-500',
        badge:
          'border-primary-200 bg-primary-50 text-primary-800 dark:border-primary-400/25 dark:bg-primary-500/12 dark:text-primary-100',
        card: 'border-primary-200 bg-primary-50/25 dark:border-primary-400/25 dark:bg-[linear-gradient(180deg,rgba(17,22,38,0.96)_0%,rgba(13,18,31,0.95)_100%)]',
      };
  }
}

export function formatShortTimestamp(value?: string | null) {
  if (!value) return 'Unknown time';

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

export function toStringValue(value: unknown) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

export function connectorFailureHint(error?: string | null) {
  if (!error) {
    return null;
  }

  const normalized = error.toLowerCase();
  if (
    normalized.includes('certificate_verify_failed') &&
    normalized.includes('self-signed certificate')
  ) {
    // This error is emitted by Python connector health checks, so the operator needs
    // backend trust-store remediation rather than a browser or Next.js setting.
    return 'Backend TLS verification rejected a self-signed certificate. Trust the issuing CA in the backend runtime, set SSL_CERT_FILE/REQUESTS_CA_BUNDLE to that CA bundle, or use a non-intercepted network path before re-testing.';
  }

  return null;
}

export function parseJsonObject(value: string, label: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return {};
  }

  const parsed = JSON.parse(trimmed) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object.`);
  }
  return parsed as Record<string, unknown>;
}

export function csvToList(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatDisplayLabel(value?: string | null) {
  if (!value) return '';
  const words = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const acronyms = new Set([
    'a2a',
    'api',
    'cli',
    'csv',
    'docx',
    'html',
    'http',
    'json',
    'llm',
    'mcp',
    'pdf',
    'sql',
    'txt',
    'ui',
    'url',
    'xml',
    'yaml',
  ]);
  const lowercase = new Set([
    'a',
    'an',
    'and',
    'as',
    'by',
    'for',
    'from',
    'in',
    'of',
    'on',
    'or',
    'the',
    'to',
    'with',
  ]);

  return words
    .map((word, index) => {
      const normalized = word.toLowerCase();
      if (acronyms.has(normalized)) return word.toUpperCase();
      if (index > 0 && lowercase.has(normalized)) return normalized;
      return `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`;
    })
    .join(' ');
}

export function smartHomeEntityFriendlyName(entity: SmartHomeEntitySummary) {
  const friendly = entity.attributes?.friendly_name;
  return typeof friendly === 'string' && friendly.trim() ? friendly.trim() : entity.entity_id;
}

export function smartHomeEntityAreaName(entity: SmartHomeEntitySummary) {
  const area = entity.attributes?.area_name;
  return typeof area === 'string' && area.trim() ? area.trim() : null;
}

export function formatSmartHomePreviewError(error: unknown) {
  if (!(error instanceof Error) || !error.message.trim()) {
    return 'Unable to fetch Home Assistant entities.';
  }

  const message = error.message.trim();
  if (message.startsWith('<!DOCTYPE html') || message.startsWith('<html')) {
    return 'Home Assistant preview returned an unexpected HTML response. Check that the frontend API proxy route is available and the backend path is reachable.';
  }

  return message;
}

export function slugifyLabel(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}
