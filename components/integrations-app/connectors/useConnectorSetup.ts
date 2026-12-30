import {
  useId,
  useRef,
  useMemo,
  useState,
  useSyncExternalStore,
  useCallback,
  useEffect,
  type MouseEvent,
  type KeyboardEvent,
} from 'react';
import { useQueryClient, useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  IntegrationProvider,
  ConnectorCapabilityDefinition,
  PlannedIntegrationState,
  ConnectorSetupSessionPayload,
  CredentialDefinition,
  ConnectorHealthHistoryPayload,
  ConnectorInstallationDefinition,
} from '@/types/integrations';
import {
  getOneCLIAppUrl,
  buildOneCLIConnectorSetupUrl,
  isTrustedOneCLIEmbedUrl,
} from '@/lib/integrations/onecliNavigation';
import { credentialsApi } from '@/lib/api/backend/credentials';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { smartHomeApi, type SmartHomeEntityListPayload } from '@/lib/api/backend/smartHome';
import { connectorsApi } from '@/lib/api/backend/connectors';
import { isApiError } from '@/lib/api/errors';
import { getIntegrationSetupGuide } from '@/lib/integrations/setupGuides';
import {
  type PlannedProviderFilter,
  plannedProviderReadinessState,
  plannedReadinessCue,
} from '../categories/readiness';
import {
  subscribeToStaticBrowserLocation,
  getServerOneCLIAppUrl,
  canCompleteConnectorInstallation,
  isConnectorSetupSessionPayload,
  buildFallbackOneCLISetupGuide,
  buildOneCLIGenericSecretGuide,
  onecliGenericSecretPrefill,
} from './oneCli';
import { fallbackConnectorCapability, mergeMetadataRequirements } from './metadata';
import { PRODUCTION_WEBHOOK_METADATA } from './catalog';
import { toStringValue, connectorFailureHint } from './format';

type ConnectorSetupMode = 'new' | 'update';

export function useConnectorSetup({
  provider,
  onRefresh,
  onConnectorTestResult,
  isSelected,
  onSelect,
  readinessState,
  capabilityOverride,
  autoOpenSetup,
}: {
  provider: IntegrationProvider;
  onRefresh: () => Promise<void>;
  onConnectorTestResult: (credentialId: string, result: Record<string, unknown>) => void;
  isSelected: boolean;
  onSelect: (connectorId: string | null) => void;
  readinessState: PlannedProviderFilter;
  capabilityOverride?: ConnectorCapabilityDefinition | null;
  autoOpenSetup?: boolean;
}) {
  const fieldIdPrefix = useId();
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const queryClient = useQueryClient();
  const planned = provider.raw as PlannedIntegrationState | undefined;
  const backendKey = planned?.backendKey ?? '';
  const matchedCredentialIds = useMemo(
    () => planned?.matchedCredentialIds ?? [],
    [planned?.matchedCredentialIds]
  );
  const matchedCredentials = planned?.matchedCredentials ?? [];
  const [selectedCredentialId, setSelectedCredentialId] = useState(matchedCredentialIds[0] ?? '');
  const matchedCredentialId =
    selectedCredentialId && matchedCredentialIds.includes(selectedCredentialId)
      ? selectedCredentialId
      : matchedCredentialIds[0] || null;
  const hasCredentials = matchedCredentialIds.length > 0;
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState(provider.name);
  const [nameTouched, setNameTouched] = useState(false);
  const [setupBaseline, setSetupBaseline] = useState<{
    name: string;
    metadata: Record<string, string>;
  }>({ name: provider.name, metadata: {} });
  const [setupSession, setSetupSession] = useState<ConnectorSetupSessionPayload | null>(null);
  const [onecliFrameLoaded, setOneCLIFrameLoaded] = useState(false);
  const [setupClock, setSetupClock] = useState(() => Date.now());
  const [setupMode, setSetupMode] = useState<ConnectorSetupMode>('new');
  const [metadataValues, setMetadataValues] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastHealthResult, setLastHealthResult] = useState<Record<string, unknown> | null>(null);
  const [smartHomePreviewOpen, setSmartHomePreviewOpen] = useState(false);
  const [smartHomePreviewDomain, setSmartHomePreviewDomain] = useState('');
  const trustedOneCLIAppUrl = useSyncExternalStore(
    subscribeToStaticBrowserLocation,
    getOneCLIAppUrl,
    getServerOneCLIAppUrl
  );
  const isUpdateMode = setupMode === 'update' && Boolean(matchedCredentialId);
  const autoOpenedSetupRef = useRef(false);

  const schemaQuery = useQuery({
    queryKey: ['connectorCredentialSchema', backendKey],
    queryFn: (): Promise<ConnectorCapabilityDefinition> =>
      credentialsApi.getConnectorCredentialSchema(backendKey),
    enabled: Boolean(backendKey) && !capabilityOverride && (hasCredentials || isOpen),
    retry: false,
  });

  const smartHomeAvailabilityQuery = useQuery({
    queryKey: queryKeys.backendSmartHomeAvailability(),
    queryFn: () => smartHomeApi.getAvailability(),
    enabled: backendKey === 'home-assistant',
    staleTime: 60 * 1000,
    retry: 1,
  });
  const smartHomeAvailable = smartHomeAvailabilityQuery.data?.available !== false;

  const smartHomeEntitiesQuery = useQuery({
    queryKey: ['homeAssistantEntitiesPreview', smartHomePreviewDomain],
    queryFn: (): Promise<SmartHomeEntityListPayload> =>
      smartHomeApi.listEntities({
        domain: smartHomePreviewDomain.trim() || undefined,
      }),
    enabled: backendKey === 'home-assistant' && smartHomePreviewOpen && smartHomeAvailable,
    retry: false,
  });

  const existingCredentialQuery = useQuery({
    queryKey: ['connectorCredential', matchedCredentialId],
    queryFn: (): Promise<CredentialDefinition> =>
      credentialsApi.getCredential(matchedCredentialId as string),
    enabled: false,
    retry: false,
  });

  const historyQuery = useQuery({
    queryKey: ['connectorHistory', matchedCredentialId],
    queryFn: (): Promise<ConnectorHealthHistoryPayload> =>
      connectorsApi.getConnectorHistory(matchedCredentialId as string),
    enabled: Boolean(matchedCredentialId),
    retry: false,
  });

  const installationsQuery = useQuery({
    queryKey: ['connectorInstallations'],
    queryFn: () => connectorsApi.listConnectorInstallations(),
    enabled: Boolean(backendKey),
    retry: false,
    staleTime: 5000,
  });
  const providerInstallation: ConnectorInstallationDefinition | null =
    installationsQuery.data?.items.find(
      (installation) =>
        installation.provider === backendKey &&
        !['revoked', 'disabled'].includes(installation.status)
    ) ?? null;
  const sessionInstallation: ConnectorInstallationDefinition | null = setupSession
    ? (installationsQuery.data?.items.find(
        (installation) => installation.id === setupSession.installation.id
      ) ?? setupSession.installation)
    : null;
  const latestInstallation: ConnectorInstallationDefinition | null =
    sessionInstallation ?? (isUpdateMode ? providerInstallation : null);
  const setupSessionCompleted = latestInstallation?.status === 'active';
  const completionAvailable = canCompleteConnectorInstallation(latestInstallation);
  const setupStage = setupSessionCompleted ? 3 : setupSession ? 2 : 1;
  const setupExpiresAt = setupSession?.expires_at
    ? new Date(setupSession.expires_at).getTime()
    : null;
  const setupSessionExpired = setupExpiresAt !== null && setupClock >= setupExpiresAt;
  const setupMinutesRemaining = setupExpiresAt
    ? Math.max(0, Math.ceil((setupExpiresAt - setupClock) / 60_000))
    : null;

  const metadataPayload = () =>
    Object.fromEntries(
      Object.entries(metadataValues)
        .map(([key, value]) => [key, value.trim()])
        .filter(([, value]) => Boolean(value))
    );

  const openSetupDialog = useCallback(
    async (mode: ConnectorSetupMode = hasCredentials ? 'update' : 'new') => {
      setSetupMode(mode);
      setIsOpen(true);
      setSaveError(null);
      setSetupSession(null);
      setOneCLIFrameLoaded(false);
      let resumedSession: ConnectorSetupSessionPayload | null = null;

      const [schemaResult, existingCredentialResult, installationResult] = await Promise.all([
        backendKey ? schemaQuery.refetch() : Promise.resolve({ data: null }),
        mode === 'update' && matchedCredentialId
          ? existingCredentialQuery.refetch()
          : Promise.resolve({ data: null }),
        mode === 'new' ? installationsQuery.refetch() : Promise.resolve({ data: null }),
      ]);

      if (mode === 'new') {
        const resumable = installationResult.data?.items
          .filter(
            (installation) =>
              installation.provider === backendKey &&
              ['setup_pending', 'rotation_required'].includes(installation.status) &&
              (!installation.setup_expires_at ||
                new Date(installation.setup_expires_at).getTime() > Date.now())
          )
          .sort(
            (left, right) =>
              new Date(right.setup_started_at ?? 0).getTime() -
              new Date(left.setup_started_at ?? 0).getTime()
          )[0];
        if (resumable) {
          try {
            const resumed = await connectorsApi.resumeConnectorSetupSession(resumable.id);
            resumedSession = resumed;
            setSetupSession(resumed);
            setSetupClock(Date.now());
            toast.info(
              backendKey === 'whatsapp-personal'
                ? 'Resumed your WhatsApp pairing session.'
                : 'Resumed your unexpired OneCLI setup session.',
              {
                position: 'top-right',
              }
            );
          } catch {
            // A session can expire between the list and resume calls. The
            // normal start action will create a fresh server-owned session.
          }
        }
      }

      const existingCredential = existingCredentialResult.data ?? null;
      const capability = schemaResult.data ?? fallbackConnectorCapability(provider, planned);
      const metadataFields = mergeMetadataRequirements(
        capability.requiredMetadata,
        capability.instanceIdentityMetadata,
        PRODUCTION_WEBHOOK_METADATA[backendKey] ?? []
      );
      const sourceMetadata =
        existingCredential?.metadata ?? resumedSession?.installation.metadata ?? {};

      const nextName =
        existingCredential?.name ?? resumedSession?.installation.name ?? provider.name;
      const nextMetadata = Object.fromEntries(
        metadataFields.map((requirement) => [
          requirement.key,
          toStringValue(sourceMetadata[requirement.key]),
        ])
      );

      setNameTouched(false);
      setName(nextName);
      setMetadataValues(nextMetadata);
      setSetupBaseline({ name: nextName, metadata: nextMetadata });
    },
    [
      backendKey,
      existingCredentialQuery,
      hasCredentials,
      matchedCredentialId,
      planned,
      provider,
      schemaQuery,
      installationsQuery,
    ]
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      setSaveError(null);
      const metadata = metadataPayload();
      const payload = {
        provider: backendKey,
        name: name.trim(),
        metadata,
      };
      // Configured providers can have more than one installation; update mode edits the matched
      // credential while new mode always starts a separate OneCLI setup session.
      if (isUpdateMode && matchedCredentialId) {
        return credentialsApi.updateConnectorCredential(matchedCredentialId, payload);
      }
      return connectorsApi.createConnectorSetupSession(backendKey, payload);
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.backendIntegrations() });
      await queryClient.invalidateQueries({ queryKey: ['connectorInstallations'] });
      await onRefresh();
      if (isConnectorSetupSessionPayload(result)) {
        setSetupSession(result);
        setOneCLIFrameLoaded(false);
        setSetupClock(Date.now());
        setSetupBaseline({ name, metadata: metadataValues });
        toast.success('OneCLI setup session created.', { position: 'top-right' });
        return;
      }
      toast.success('Connector credential updated.', { position: 'top-right' });
      setIsOpen(false);
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 404) {
        setSaveError(
          'Connector setup is not available from the running Open Agency backend yet. Restart the backend and try again.'
        );
        return;
      }
      setSaveError(error instanceof Error ? error.message : 'Failed to save connector credential.');
    },
  });

  const completeInstallationMutation = useMutation({
    mutationFn: async () => {
      if (!latestInstallation) {
        throw new Error('No connector installation is available to complete.');
      }

      setSaveError(null);
      const payload: Record<string, unknown> = {
        // OneCLI metadata verification is authoritative; the browser sends no
        // resource reference or provider secret into Open Agency.
        metadata: metadataPayload(),
      };
      return connectorsApi.completeConnectorInstallation(latestInstallation.id, payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.backendIntegrations() });
      await queryClient.invalidateQueries({ queryKey: ['connectorInstallations'] });
      await installationsQuery.refetch();
      await onRefresh();
      toast.success('Connector setup completed.', { position: 'top-right' });
      if (!['telegram-bot', 'whatsapp-cloud-api'].includes(backendKey)) setIsOpen(false);
    },
    onError: (error) => {
      setSaveError(error instanceof Error ? error.message : 'Failed to complete connector setup.');
    },
  });

  const healthMutation = useMutation({
    mutationFn: async () => {
      if (!matchedCredentialId) {
        throw new Error('No saved backend credential is available for this connector yet.');
      }
      return connectorsApi.testConnector(matchedCredentialId);
    },
    onSuccess: (result) => {
      setLastHealthResult(result);
      if (matchedCredentialId) {
        onConnectorTestResult(matchedCredentialId, result);
      }
      void queryClient.invalidateQueries({ queryKey: ['aggregateConnectorHistory'] });
      void historyQuery.refetch();
      toast.success('Connector test completed.', { position: 'top-right' });
    },
    onError: (error) => {
      const result = {
        ok: false,
        error: error instanceof Error ? error.message : 'Connector test failed.',
      };
      setLastHealthResult(result);
      if (matchedCredentialId) {
        onConnectorTestResult(matchedCredentialId, result);
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!selectedDeleteInstallationId) {
        throw new Error('No connector instance is selected for deletion.');
      }

      return connectorsApi.deleteConnectorInstallation(selectedDeleteInstallationId);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['connectorInstallations'] }),
        queryClient.invalidateQueries({
          queryKey: ['connectorHistory', matchedCredentialId ?? ''],
        }),
        queryClient.invalidateQueries({ queryKey: ['aggregateConnectorHistory'] }),
        onRefresh(),
      ]);
      toast.success('Connector instance deleted.', { position: 'top-right' });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Failed to delete connector instance.', {
        position: 'top-right',
      });
    },
  });

  const abandonSetupMutation = useMutation({
    mutationFn: async () => {
      if (!setupSession) throw new Error('No setup session is available to abandon.');
      return connectorsApi.deleteConnectorInstallation(setupSession.installation.id);
    },
    onSuccess: async () => {
      setSetupSession(null);
      setOneCLIFrameLoaded(false);
      setSaveError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['connectorInstallations'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendIntegrations() }),
        onRefresh(),
      ]);
      toast.success('Setup session abandoned. You can start a fresh one.', {
        position: 'top-right',
      });
    },
    onError: (error) => {
      setSaveError(error instanceof Error ? error.message : 'Failed to abandon setup session.');
    },
  });

  const effectiveCapability: ConnectorCapabilityDefinition =
    capabilityOverride ?? schemaQuery.data ?? fallbackConnectorCapability(provider, planned);
  const researchedSetupGuide = getIntegrationSetupGuide(backendKey);
  const capabilitySetupGuide = effectiveCapability.onecliSetupGuide;
  const onecliSetupGuide = researchedSetupGuide
    ? {
        ...capabilitySetupGuide,
        ...researchedSetupGuide,
        // A live backend schema remains authoritative for the fields OneCLI accepts.
        fields: capabilitySetupGuide?.fields ?? researchedSetupGuide.fields,
        options: capabilitySetupGuide?.options ?? researchedSetupGuide.options,
      }
    : (capabilitySetupGuide ?? buildFallbackOneCLISetupGuide(provider, planned));
  const setupSupported =
    effectiveCapability.setupSupported ??
    Boolean(effectiveCapability.onecliAppId || effectiveCapability.onecliSecretProfile);
  const discoveredTelegramFields = [
    'bot_user_id',
    'bot_username',
    'webhook_secret_token',
    'webhook_secret_ref',
  ];
  const requiredMetadata = (effectiveCapability.requiredMetadata ?? []).filter(
    (field) => backendKey !== 'telegram-bot' || !discoveredTelegramFields.includes(field.key)
  );
  const capabilitySurface = effectiveCapability.capabilitySurface ?? 'connector';
  const moduleCapabilities = effectiveCapability.moduleCapabilities ?? [];
  const agencyCapabilityDependencies = effectiveCapability.dependsOnAgencyCapabilities ?? [];
  const ownershipNotes = effectiveCapability.ownershipNotes ?? [];
  const instanceIdentityMetadata = mergeMetadataRequirements(
    effectiveCapability.instanceIdentityMetadata
  ).filter(
    (requirement) =>
      (backendKey !== 'telegram-bot' || !discoveredTelegramFields.includes(requirement.key)) &&
      !requiredMetadata.some((required) => required.key === requirement.key)
  );
  const productionWebhookMetadata = (PRODUCTION_WEBHOOK_METADATA[backendKey] ?? []).filter(
    (requirement) =>
      (backendKey !== 'telegram-bot' || !discoveredTelegramFields.includes(requirement.key)) &&
      !requiredMetadata.some((required) => required.key === requirement.key) &&
      !instanceIdentityMetadata.some((identity) => identity.key === requirement.key)
  );
  const missingRequiredMetadata = requiredMetadata.some(
    (requirement) =>
      !(metadataValues[requirement.key] ?? '').trim() &&
      !(
        backendKey === 'whatsapp-cloud-api' &&
        requirement.key === 'phone_number_id' &&
        (metadataValues.business_account_id ?? '').trim()
      )
  );
  const missingProductionWebhookMetadata = productionWebhookMetadata.some((requirement) => {
    return !(metadataValues[requirement.key] ?? '').trim();
  });
  const healthSupported = Boolean(effectiveCapability.healthSupported);
  const historyItems = historyQuery.data?.items ?? [];
  const persistedHealthResult =
    !lastHealthResult && historyItems.length > 0
      ? {
          ok: historyItems[0].status === 'completed',
          error: historyItems[0].error ?? null,
          audit_execution_id: historyItems[0].executionId,
        }
      : null;
  const effectiveLastHealthResult = lastHealthResult ?? persistedHealthResult;
  const lastHealthOk = effectiveLastHealthResult?.ok === true;
  const cardReadinessState = historyItems[0]
    ? plannedProviderReadinessState(provider, historyItems[0].status)
    : readinessState;
  const canStartSetup = Boolean(name.trim());
  const onecliGenericSecretGuide = buildOneCLIGenericSecretGuide(
    provider,
    backendKey,
    setupSession,
    onecliSetupGuide.fields,
    effectiveCapability.onecliSecretProfile,
    onecliSetupGuide.notes ?? []
  );
  const onecliCopyRows = onecliGenericSecretGuide.rows.filter((row) => Boolean(row.value));
  const setupUrl = setupSession
    ? buildOneCLIConnectorSetupUrl({
        setupUrl: setupSession.setup_url,
        nativeAppId: effectiveCapability.onecliAppId,
        genericSecret: onecliGenericSecretPrefill(onecliCopyRows),
      })
    : null;
  const onecliEmbedIsolated = setupUrl
    ? isTrustedOneCLIEmbedUrl(setupUrl, trustedOneCLIAppUrl)
    : false;
  const readinessCue = plannedReadinessCue(cardReadinessState);
  const selectedCredential =
    matchedCredentials.find((credential) => credential.id === matchedCredentialId) ??
    matchedCredentials[0] ??
    null;
  const selectedInstallation =
    selectedCredential?.secret_ref && installationsQuery.data?.items
      ? (installationsQuery.data.items.find(
          (installation) => installation.onecli_credential_ref === selectedCredential.secret_ref
        ) ?? null)
      : null;
  const selectedDeleteInstallationId = selectedInstallation?.id ?? latestInstallation?.id ?? null;
  const selectedCredentialMetadata = selectedCredential?.metadata ?? {};
  const selectedIdentityFields = instanceIdentityMetadata.filter((requirement) =>
    Boolean(toStringValue(selectedCredentialMetadata[requirement.key]).trim())
  );
  const agentSelectionHint = selectedIdentityFields
    .slice(0, 3)
    .map(
      (requirement) =>
        `${requirement.key}: ${toStringValue(selectedCredentialMetadata[requirement.key])}`
    )
    .join(' | ');
  const setupDirty =
    isOpen &&
    (name !== setupBaseline.name ||
      JSON.stringify(metadataValues) !== JSON.stringify(setupBaseline.metadata));
  const setupBusy =
    saveMutation.isPending ||
    completeInstallationMutation.isPending ||
    abandonSetupMutation.isPending;
  const healthFailureHint = lastHealthOk
    ? null
    : connectorFailureHint(toStringValue(effectiveLastHealthResult?.error));

  const resetSetupForm = () => {
    setNameTouched(false);
    setName(setupBaseline.name);
    setMetadataValues(setupBaseline.metadata);
    setSaveError(null);
  };

  useEffect(() => {
    if (!setupSession || !isOpen || setupSessionCompleted) {
      return;
    }
    const interval = window.setInterval(() => {
      void installationsQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: queryKeys.backendIntegrations() });
    }, 4000);
    return () => window.clearInterval(interval);
  }, [installationsQuery, isOpen, queryClient, setupSession, setupSessionCompleted]);

  useEffect(() => {
    if (!isOpen || !setupExpiresAt || setupSessionCompleted) return;
    const interval = window.setInterval(() => setSetupClock(Date.now()), 15_000);
    return () => window.clearInterval(interval);
  }, [isOpen, setupExpiresAt, setupSessionCompleted]);

  useEffect(() => {
    if (!isSelected) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const card = cardRef.current;

      if (!card) {
        return;
      }

      if (typeof card.scrollIntoView === 'function') {
        card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      card.focus({ preventScroll: true });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [isSelected]);

  useEffect(() => {
    if (!autoOpenSetup || !isSelected || isOpen || autoOpenedSetupRef.current) {
      return;
    }

    autoOpenedSetupRef.current = true;
    void openSetupDialog(hasCredentials ? 'update' : 'new');
  }, [autoOpenSetup, hasCredentials, isOpen, isSelected, openSetupDialog]);

  const handleCardActionClick = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
  };

  const handleCardActionKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    event.stopPropagation();
  };

  const copyOneCLIValue = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`, { position: 'top-right' });
    } catch (error) {
      console.error('Unable to copy OneCLI setup value.', error);
      toast.error('Copy failed.', { position: 'top-right' });
    }
  };

  return {
    provider,
    readinessCue,
    isSelected,
    cardRef,
    onSelect,
    hasCredentials,
    matchedCredentialIds,
    planned,
    cardReadinessState,
    capabilitySurface,
    moduleCapabilities,
    agencyCapabilityDependencies,
    matchedCredentials,
    matchedCredentialId,
    setSelectedCredentialId,
    handleCardActionClick,
    handleCardActionKeyDown,
    selectedCredential,
    deleteMutation,
    selectedDeleteInstallationId,
    agentSelectionHint,
    backendKey,
    setupSupported,
    openSetupDialog,
    healthSupported,
    healthMutation,
    smartHomeAvailabilityQuery,
    smartHomeAvailable,
    setSmartHomePreviewOpen,
    effectiveLastHealthResult,
    lastHealthOk,
    healthFailureHint,
    historyItems,
    historyQuery,
    lastHealthResult,
    isOpen,
    setIsOpen,
    setupBusy,
    setSaveError,
    setupDirty,
    resetSetupForm,
    isUpdateMode,
    setupSession,
    setupSessionCompleted,
    abandonSetupMutation,
    completionAvailable,
    completeInstallationMutation,
    schemaQuery,
    missingRequiredMetadata,
    setupSessionExpired,
    saveMutation,
    name,
    canStartSetup,
    setNameTouched,
    existingCredentialQuery,
    latestInstallation,
    setupStage,
    nameTouched,
    setName,
    effectiveCapability,
    onecliSetupGuide,
    setupMinutesRemaining,
    setupUrl,
    onecliEmbedIsolated,
    onecliFrameLoaded,
    setOneCLIFrameLoaded,
    trustedOneCLIAppUrl,
    onecliGenericSecretGuide,
    onecliCopyRows,
    copyOneCLIValue,
    selectedInstallation,
    installationsQuery,
    queryClient,
    requiredMetadata,
    fieldIdPrefix,
    metadataValues,
    setMetadataValues,
    productionWebhookMetadata,
    missingProductionWebhookMetadata,
    instanceIdentityMetadata,
    ownershipNotes,
    saveError,
    smartHomePreviewOpen,
    smartHomeEntitiesQuery,
    smartHomePreviewDomain,
    setSmartHomePreviewDomain,
  };
}

export type ConnectorSetup = ReturnType<typeof useConnectorSetup>;
