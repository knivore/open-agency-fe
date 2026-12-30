import {
  getOneCLIAppUrl,
  type OneCLIGenericSecretPrefill,
} from '@/lib/integrations/onecliNavigation';
import type {
  CredentialDefinition,
  ConnectorSetupSessionPayload,
  ConnectorInstallationDefinition,
  IntegrationProvider,
  PlannedIntegrationState,
  ConnectorCapabilityDefinition,
  ConnectorOneCLISecretProfileDefinition,
} from '@/types/integrations';

const ONECLI_AGENCY_USER_PLACEHOLDER = '{agency_user_id}';

const ONECLI_INSTALLATION_PLACEHOLDER = '{agency_installation_id}';

export function subscribeToStaticBrowserLocation() {
  return () => undefined;
}

export function getServerOneCLIAppUrl() {
  return getOneCLIAppUrl(undefined, { hostname: '', protocol: 'http:' });
}

export function isConnectorSetupSessionPayload(
  value: CredentialDefinition | ConnectorSetupSessionPayload
): value is ConnectorSetupSessionPayload {
  return (
    typeof (value as ConnectorSetupSessionPayload).setup_url === 'string' &&
    typeof (value as ConnectorSetupSessionPayload).device_code === 'string' &&
    typeof (value as ConnectorSetupSessionPayload).onecli_credential_ref === 'string'
  );
}

export function canCompleteConnectorInstallation(
  installation: ConnectorInstallationDefinition | null
) {
  return installation?.status === 'setup_pending' || installation?.status === 'rotation_required';
}

export function buildFallbackOneCLISetupGuide(
  provider: IntegrationProvider,
  planned?: PlannedIntegrationState
): NonNullable<ConnectorCapabilityDefinition['onecliSetupGuide']> {
  const backendKey = planned?.backendKey || provider.id;
  const authModel = planned?.authModel || 'credential';
  const secretLabel =
    {
      'api key': 'API key',
      'access key': 'Access key',
      'access token': 'Access token',
      'bot token': 'Bot token',
      oauth: 'OAuth token set',
    }[authModel.toLowerCase()] ?? 'Credential';

  return {
    storagePath: `onecli://users/${ONECLI_AGENCY_USER_PLACEHOLDER}/${backendKey}/${ONECLI_INSTALLATION_PLACEHOLDER}`,
    fields: [
      {
        key: secretLabel.toLowerCase().replace(/\s+/g, '_'),
        label: secretLabel,
        secret: authModel.toLowerCase() !== 'public api',
        description: `Store the ${authModel} credential in OneCLI for ${provider.name}.`,
      },
    ],
    options: [],
    agencyStores: [
      'installation id',
      'provider key',
      'display name',
      'onecli credential ref',
      'non-secret metadata',
      'installation status',
    ],
    completionSignal:
      'Open Agency verifies the matching OneCLI resource through the metadata API, stores its reference, and then marks the installation active.',
    notes:
      backendKey === 'telegram-bot'
        ? [
            'Set OneCLI URL-path injection to /bot{value}. Open Agency sends a placeholder path and never stores the Telegram bot token.',
          ]
        : [],
  };
}

type OneCLICopyRow = {
  id: string;
  label: string;
  value: string;
  description: string;
  copyable: boolean;
};

type OneCLIGenericSecretGuide = {
  rows: OneCLICopyRow[];
  notes: string[];
};

export function onecliGenericSecretPrefill(
  rows: OneCLICopyRow[]
): OneCLIGenericSecretPrefill | undefined {
  const rowValue = (id: string) => rows.find((row) => row.id === id)?.value;
  const host = rowValue('host_pattern');
  if (!host) return undefined;

  return {
    host,
    name: rowValue('custom_connection_key'),
    path: rowValue('path_pattern'),
    header: rowValue('header_name'),
    format: rowValue('value_format'),
    parameter: rowValue('parameter_name'),
    parameterFormat: rowValue('parameter_format'),
  };
}

export function buildOneCLIGenericSecretGuide(
  provider: IntegrationProvider,
  backendKey: string,
  setupSession: ConnectorSetupSessionPayload | null,
  setupGuideFields: NonNullable<ConnectorCapabilityDefinition['onecliSetupGuide']>['fields'],
  profile?: ConnectorOneCLISecretProfileDefinition | null,
  setupGuideNotes: string[] = []
): OneCLIGenericSecretGuide {
  const primarySecret = setupGuideFields.find((field) => field.secret);
  const fallbackSecretLabel =
    primarySecret?.label ??
    setupGuideFields.find((field) => field.key)?.label ??
    `${provider.name} secret`;
  const rows: OneCLICopyRow[] = [
    {
      id: 'custom_connection_key',
      label: 'Name',
      value: setupSession?.onecli_resource_name ?? `agency-${backendKey}-start-setup-first`,
      description: setupSession
        ? 'Use this exact session-specific name so Open Agency can verify the saved resource.'
        : 'Start setup to generate the exact session-specific name.',
      copyable: true,
    },
    {
      id: primarySecret ? `secret_${primarySecret.key}` : 'secret_value',
      label: 'Secret value',
      value:
        backendKey === 'telegram-bot'
          ? 'Paste Telegram Bot API token from BotFather'
          : `Paste ${fallbackSecretLabel} from ${provider.name}`,
      description: 'Open Agency does not store this value. Paste it directly into OneCLI.',
      copyable: false,
    },
    ...(profile
      ? [
          {
            id: 'host_pattern',
            label: 'Host pattern',
            value: profile.hostPattern,
            description: 'Restricts where OneCLI may inject this secret.',
            copyable: true,
          },
          ...(profile.pathPattern
            ? [
                {
                  id: 'path_pattern',
                  label: 'Path pattern',
                  value: profile.pathPattern,
                  description: 'Restricts injection to the provider API path.',
                  copyable: true,
                },
              ]
            : []),
          {
            id: 'inject_as',
            label: 'Inject as',
            value:
              profile.injectionTarget === 'url_path'
                ? 'URL path'
                : profile.injectionTarget === 'url_parameter'
                  ? 'URL parameter'
                  : 'Header',
            description: 'Select this injection method in OneCLI.',
            copyable: true,
          },
          ...(profile.headerName
            ? [
                {
                  id: 'header_name',
                  label: 'Header name',
                  value: profile.headerName,
                  description: 'OneCLI injects the formatted value into this header.',
                  copyable: true,
                },
              ]
            : []),
          ...(profile.valueFormat
            ? [
                {
                  id: 'value_format',
                  label: 'Value format',
                  value: profile.valueFormat,
                  description: 'OneCLI replaces {value} without exposing it to Open Agency.',
                  copyable: true,
                },
              ]
            : []),
          ...(profile.parameterName
            ? [
                {
                  id: 'parameter_name',
                  label: 'Parameter name',
                  value: profile.parameterName,
                  description: 'OneCLI injects the value into this URL parameter.',
                  copyable: true,
                },
              ]
            : []),
          ...(profile.parameterFormat
            ? [
                {
                  id: 'parameter_format',
                  label: 'Parameter format',
                  value: profile.parameterFormat,
                  description: 'OneCLI replaces {value} in this parameter format.',
                  copyable: true,
                },
              ]
            : []),
          ...(profile.pathTemplate
            ? [
                {
                  id: 'path_template',
                  label: 'Path template',
                  value: profile.pathTemplate,
                  description: 'Required for token-in-path APIs such as Telegram.',
                  copyable: true,
                },
              ]
            : []),
        ]
      : []),
  ];

  return {
    rows,
    notes: setupGuideNotes.length
      ? setupGuideNotes
      : backendKey === 'telegram-bot'
        ? [
            'Telegram uses OneCLI URL-path injection. Set the path template exactly to /bot{value}; Open Agency sends only a placeholder path and never stores the bot token.',
          ]
        : [],
  };
}
