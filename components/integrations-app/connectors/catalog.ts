import type { ConnectorCapabilityDefinition } from '@/types/integrations';
import { buildSmartHomeCapabilityMetadata } from '@/modules/smart-home/capabilityMetadata';

const INSTALLATION_FIELDS = [
  'installation id',
  'provider key',
  'display name',
  'onecli credential ref',
  'non-secret metadata',
  'installation status',
] as const;
const SESSION_COMPLETION_SIGNAL =
  'Open Agency verifies the session-specific OneCLI secret through the metadata API, stores its resource reference, and then marks the installation active.';

export const FALLBACK_CONNECTOR_METADATA: Record<string, ConnectorCapabilityDefinition> = {
  'telegram-bot': {
    backendKey: 'telegram-bot',
    displayName: 'Telegram',
    authModel: 'bot token',
    providerAliases: ['telegram'],
    onecliTransportMode: 'proxy',
    runtimeSecretRequired: false,
    onecliSecretProfile: {
      hostPattern: 'api.telegram.org',
      pathPattern: '/bot*',
      injectionTarget: 'url_path',
      pathTemplate: '/bot{value}',
    },
    healthSupported: false,
    requiredMetadata: [],
    instanceIdentityMetadata: [
      {
        key: 'bot_user_id',
        description: 'Telegram bot user id for distinguishing multiple bot tokens.',
      },
      {
        key: 'bot_username',
        description: 'Telegram bot username shown to operators and agents.',
      },
    ],
    supportedSecretRefSchemes: ['onecli://', 'env://', 'env:'],
    onecliSetupGuide: {
      storagePath: 'onecli://users/{agency_user_id}/telegram-bot/{agency_installation_id}',
      fields: [
        {
          key: 'bot_token',
          label: 'Bot token',
          secret: true,
          description: 'Paste the Telegram Bot API token from BotFather into OneCLI.',
        },
      ],
      agencyStores: [...INSTALLATION_FIELDS],
      completionSignal: SESSION_COMPLETION_SIGNAL,
      notes: [
        'Each setup session gets its own Open Agency installation id, so multiple Telegram bots can coexist without sharing a OneCLI path.',
        'Set OneCLI URL-path injection to /bot{value}. Open Agency sends a placeholder path and never stores the Telegram bot token.',
      ],
    },
  },
  'whatsapp-cloud-api': {
    backendKey: 'whatsapp-cloud-api',
    displayName: 'WhatsApp Cloud API',
    authModel: 'access token',
    providerAliases: ['whatsapp', 'meta-whatsapp'],
    onecliTransportMode: 'proxy',
    onecliSecretProfile: {
      hostPattern: 'graph.facebook.com',
      pathPattern: '/*',
      injectionTarget: 'header',
      headerName: 'Authorization',
      valueFormat: 'Bearer {value}',
    },
    healthSupported: false,
    requiredMetadata: [
      {
        key: 'phone_number_id',
        description:
          'WhatsApp Cloud API requires the Meta phone number id used for message delivery and health checks.',
      },
    ],
    instanceIdentityMetadata: [
      {
        key: 'business_account_id',
        description: 'Meta WhatsApp Business Account id for this sender.',
      },
      {
        key: 'display_phone_number',
        description: 'Human-readable sender phone number for this credential.',
      },
    ],
    supportedSecretRefSchemes: ['onecli://', 'env://', 'env:'],
    onecliSetupGuide: {
      storagePath: 'onecli://users/{agency_user_id}/whatsapp-cloud-api/{agency_installation_id}',
      fields: [
        {
          key: 'access_token',
          label: 'Access token',
          secret: true,
          description: 'Paste the Meta WhatsApp Cloud API access token into OneCLI.',
        },
        {
          key: 'phone_number_id',
          label: 'Phone number id',
          secret: false,
          description: 'Store the delivery phone number id as Open Agency metadata.',
        },
        {
          key: 'app_secret_ref',
          label: 'App secret ref',
          secret: false,
          description:
            'Store the app secret reference used to verify WhatsApp production webhooks as Open Agency metadata.',
        },
      ],
      agencyStores: [...INSTALLATION_FIELDS],
      completionSignal: SESSION_COMPLETION_SIGNAL,
      notes: [
        'Each setup session gets its own Open Agency installation id, so multiple WhatsApp installs can coexist without sharing a OneCLI path.',
      ],
    },
  },
  'discord-bot': {
    backendKey: 'discord-bot',
    displayName: 'Discord',
    authModel: 'bot token',
    providerAliases: ['discord'],
    onecliTransportMode: 'proxy',
    onecliSecretProfile: {
      hostPattern: 'discord.com',
      pathPattern: '/api/v10/*',
      injectionTarget: 'header',
      headerName: 'Authorization',
      valueFormat: 'Bot {value}',
    },
    healthSupported: false,
    requiredMetadata: [],
    instanceIdentityMetadata: [
      {
        key: 'application_id',
        description: 'Discord application id that owns this bot token.',
      },
      {
        key: 'bot_user_id',
        description: 'Discord bot user id for distinguishing multiple bot tokens.',
      },
      {
        key: 'default_guild_id',
        description: 'Default Discord guild id this credential is intended to operate in.',
      },
    ],
    supportedSecretRefSchemes: ['onecli://', 'env://', 'env:'],
    onecliSetupGuide: {
      storagePath: 'onecli://users/{agency_user_id}/discord-bot/{agency_installation_id}',
      fields: [
        {
          key: 'bot_token',
          label: 'Bot token',
          secret: true,
          description:
            'Paste the Discord bot token from the application bot settings into OneCLI. Open Agency uses the OneCLI proxy for health checks and REST delivery without copying the token.',
        },
        {
          key: 'webhook_public_key',
          label: 'Webhook public key',
          secret: false,
          description:
            'Store the Discord application Public Key as Open Agency metadata for interaction verification. This must be the Public Key hex value, not a Discord webhook URL.',
        },
      ],
      agencyStores: [...INSTALLATION_FIELDS],
      completionSignal: SESSION_COMPLETION_SIGNAL,
      notes: [
        'Each setup session gets its own Open Agency installation id, so multiple Discord bots can coexist without sharing a OneCLI path.',
      ],
    },
  },
  'home-assistant': {
    backendKey: 'home-assistant',
    displayName: 'Smart Home',
    authModel: 'access token',
    providerAliases: ['home-assistant', 'home_assistant', 'homeassistant', 'smart-home'],
    ...buildSmartHomeCapabilityMetadata(),
    onecliTransportMode: 'proxy',
    healthSupported: false,
    requiredMetadata: [],
    instanceIdentityMetadata: [
      {
        key: 'base_url',
        description: 'Base URL for the Home Assistant instance, including scheme and host.',
      },
      {
        key: 'home_name',
        description: 'Operator-facing home or installation name for this Home Assistant instance.',
      },
      {
        key: 'default_area',
        description: 'Default Home Assistant area or room for ambient-home queries.',
      },
    ],
    targetScopeMetadata: [
      {
        key: 'area_id',
        description: "Home Assistant area id used as the workflow's default room target.",
      },
      {
        key: 'entity_id',
        description: 'Default Home Assistant entity id when the workflow acts on one device.',
      },
      {
        key: 'camera_entity_id',
        description:
          'Default Home Assistant camera entity id for snapshot or scene analysis flows.',
      },
    ],
    supportedSecretRefSchemes: ['onecli://', 'env://', 'env:'],
    onecliSetupGuide: {
      storagePath: 'onecli://users/{agency_user_id}/home-assistant/{agency_installation_id}',
      fields: [
        {
          key: 'base_url',
          label: 'Base URL',
          secret: false,
          description: 'Store the full Home Assistant base URL, such as https://home.example.com.',
        },
        {
          key: 'access_token',
          label: 'Long-lived access token',
          secret: true,
          description:
            'Paste a Home Assistant long-lived access token generated from the user profile page.',
        },
        {
          key: 'verify_ssl',
          label: 'Verify SSL',
          secret: false,
          description:
            'Set whether Open Agency should verify the Home Assistant server certificate in production.',
        },
      ],
      options: [
        {
          id: 'long-lived-token',
          name: 'Long-Lived Token',
          authModel: 'access token',
          summary:
            'Recommended for the current MVP and maps directly to Open Agency runtime settings.',
          fields: [
            {
              key: 'base_url',
              label: 'Base URL',
              secret: false,
              description: 'Open Agency needs the reachable Home Assistant base URL.',
            },
            {
              key: 'access_token',
              label: 'Long-lived access token',
              secret: true,
              description:
                'Generate this from the Home Assistant user profile page and store it in OneCLI.',
            },
            {
              key: 'verify_ssl',
              label: 'Verify SSL',
              secret: false,
              description: 'Enable this for publicly trusted HTTPS certificates.',
            },
          ],
          notes: [
            "Use this for today's backend path. Open Agency reads Home Assistant through the stored base URL plus bearer token.",
          ],
        },
        {
          id: 'interactive-browser-connection',
          name: 'Interactive Connection',
          authModel: 'oauth/session bootstrap',
          summary:
            'Frontend-led browser flow that should still complete by storing the same base URL and bearer token fields.',
          fields: [
            {
              key: 'base_url',
              label: 'Base URL',
              secret: false,
              description:
                'Capture the Home Assistant instance URL before handing off to a browser-based connection flow.',
            },
          ],
          notes: [
            'Home Assistant is still the single integration point. Do not introduce separate Aqara, Xiaomi, or Google Home connector frameworks for the same home setup path.',
          ],
        },
      ],
      agencyStores: [...INSTALLATION_FIELDS],
      completionSignal:
        'Open Agency verifies the matching OneCLI resource through the metadata API, stores its reference, and then marks the installation active.',
      notes: [
        'Connect Open Agency through the Smart Home path backed by Home Assistant. Aqara, Xiaomi, Google Home, and similar ecosystems should already be bridged into Home Assistant before this step.',
      ],
    },
  },
};

export const PRODUCTION_WEBHOOK_METADATA: Record<
  string,
  Array<{ key: string; description: string }>
> = {
  'telegram-bot': [
    {
      key: 'webhook_secret_ref',
      description: 'Reference the secret used to verify Telegram production webhooks.',
    },
  ],
  'discord-bot': [
    {
      key: 'webhook_public_key',
      description:
        'Discord production interaction webhooks require webhook_public_key. Ordinary server/channel messages and DMs can use the background Discord Gateway path when the credential is completed in direct mode.',
    },
  ],
  'whatsapp-cloud-api': [
    {
      key: 'app_secret_ref',
      description: 'Reference the Meta app secret used to verify WhatsApp production webhooks.',
    },
  ],
};
