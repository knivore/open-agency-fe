'use client';
import { FormField, FormFieldGroup } from '@/components/app-shell/FormSection';

import { NativeSelect } from '@/components/library/shadcn/select';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { signIn, useSession } from 'next-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Globe2,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Save,
  Workflow,
} from 'lucide-react';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { Label } from '@/components/library/shadcn/label';
import { agencyApiClient } from '@/lib/api/clientInstances';
import { getAgencyApiBaseUrl } from '@/lib/api/config';
import type { ModelProfileDefinition } from '@/types/integrations';
import OpenVoiceSettingsCard from '@/components/profile/OpenVoiceSettingsCard';
import { PublicAccessPage } from '@/components/app-shell/PublicAccessPage';
import SetupConfigurationGuide from '@/modules/onboarding/components/SetupConfigurationGuide';

type SetupStatus = {
  ready: boolean;
  next_path: string;
  blockers: string[];
  database: {
    configured: boolean;
    reachable: boolean;
    detail: string | null;
  };
  users: {
    count: number;
    has_admin: boolean;
    auth_bootstrap_supported: boolean;
    recommended_bootstrap: string;
  };
  models: {
    has_usable_model_profiles: boolean;
    bootstrap_configured: boolean;
  };
  main_agent: {
    configured: boolean;
  };
  openvoice: {
    optional: true;
    ready: boolean;
    supports_cloning: boolean;
    runtime_installed: boolean;
    checkpoints_installed: boolean;
    default_voice: string;
  };
};

type ModelProfilesResponse = {
  items: ModelProfileDefinition[];
};

type TunnelProvider = 'auto' | 'none' | 'ngrok' | 'cloudflare';

type TunnelPreference = {
  provider: TunnelProvider;
  custom_domain: string | null;
  source: string;
  updated_at: string;
  current_public_url: string | null;
  requirements: {
    restart_required: boolean;
    custom_domain_requires_provider_setup: boolean;
    ngrok: {
      requires_reserved_domain_and_dns: boolean;
      requires_paid_plan_for_custom_domain: boolean;
    };
    cloudflare: {
      requires_managed_tunnel_token: boolean;
      requires_published_application_route: boolean;
      managed_tunnel_token_configured: boolean;
    };
  };
};

// The authenticated API proxy cannot be used to check or create the first account.
// Docker exposes these two public endpoints through the backend rewrite.
const apiBase = getAgencyApiBaseUrl();
const setupBase = apiBase === '/api/agency' ? '/backend' : apiBase;
const STATUS_URL = `${setupBase}/setup/status`;
const BOOTSTRAP_URL = `${setupBase}/auth/bootstrap`;
const SETUP_MODEL_PROFILE_URL = '/setup/model-profile';
const SETUP_MAIN_AGENT_URL = '/setup/main-agent';
const SUGGESTED_AGENT_NAME = 'Atlas';
const SETUP_RECOMMENDED_AGENTS_URL = '/setup/recommended-agents';
const MODEL_PROFILES_URL = '/model-profiles';
const TUNNEL_PREFERENCE_URL = '/setup/tunnel-preference';
const CREATE_NEW_PROFILE_VALUE = '__create_new_profile__';

const BLOCKER_LABELS: Record<string, string> = {
  database_not_configured: 'Configure the backend database connection.',
  database_unreachable: 'Start the backend database and make it reachable.',
  no_users: 'Create the local admin user.',
  no_admin_user: 'Create the local admin user.',
  no_model_profiles: 'Choose and configure at least one model provider/profile.',
  main_agent_not_configured:
    'Finish main-agent setup so Open Agency has a default runtime entrypoint.',
};

const setupSelectClassName =
  'flex h-10 w-full rounded-lg border border-input bg-(--agency-input-bg) px-3 py-2 text-sm text-(--agency-shell-text) shadow-(--agency-input-shadow) outline-none focus:border-primary focus:ring-2 focus:ring-ring/25';

async function loadStatus(): Promise<SetupStatus> {
  const response = await fetch(STATUS_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Failed to load setup status (${response.status}).`);
  }
  return (await response.json()) as SetupStatus;
}

export default function LocalSetupPage() {
  const router = useRouter();
  const { status: sessionStatus } = useSession();
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [availableProfiles, setAvailableProfiles] = useState<ModelProfileDefinition[]>([]);
  const [selectedProfileValue, setSelectedProfileValue] = useState(CREATE_NEW_PROFILE_VALUE);
  const [tunnelPreference, setTunnelPreference] = useState<TunnelPreference | null>(null);
  const [tunnelProvider, setTunnelProvider] = useState<TunnelProvider>('auto');
  const [tunnelCustomDomain, setTunnelCustomDomain] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [provider, setProvider] = useState<'openai' | 'ollama'>('ollama');
  const [model, setModel] = useState('llama3.1:8b');
  const [providerApiKey, setProviderApiKey] = useState('');
  const [providerBaseUrl, setProviderBaseUrl] = useState('');
  const [agentName, setAgentName] = useState(SUGGESTED_AGENT_NAME);
  const [configuredName, setConfiguredName] = useState('');
  const [setupRecommendedAgents, setSetupRecommendedAgents] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingProfiles, setIsLoadingProfiles] = useState(false);
  const [isSavingTunnel, setIsSavingTunnel] = useState(false);

  const [tunnelError, setTunnelError] = useState<string | null>(null);
  const [tunnelNotice, setTunnelNotice] = useState<string | null>(null);

  const refreshStatus = () => setIsLoading(true);

  useEffect(() => {
    if (!isLoading) return;
    let cancelled = false;
    loadStatus().then(
      (status) => {
        if (cancelled) return;
        setSetupStatus(status);
        setErrorMessage(null);
        setIsLoading(false);
      },
      (error: unknown) => {
        if (cancelled) return;
        setSetupStatus(null);
        setErrorMessage(error instanceof Error ? error.message : 'Failed to load setup status.');
        setIsLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [isLoading]);

  const refreshProfiles = useCallback(
    async (nextStatus: SetupStatus | null = setupStatus) => {
      if (sessionStatus !== 'authenticated') {
        return;
      }

      setIsLoadingProfiles(true);
      try {
        const response = await agencyApiClient.get<ModelProfilesResponse>(MODEL_PROFILES_URL);
        const profiles = Array.isArray(response.items) ? response.items : [];
        setAvailableProfiles(profiles);
        setSelectedProfileValue((current) => {
          if (profiles.length === 0) {
            return CREATE_NEW_PROFILE_VALUE;
          }
          if (
            current !== CREATE_NEW_PROFILE_VALUE &&
            profiles.some((profile) => profile.id === current)
          ) {
            return current;
          }
          if (nextStatus?.blockers.includes('main_agent_not_configured')) {
            return profiles[0].id;
          }
          return current;
        });
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : 'Failed to load model profiles.');
      } finally {
        setIsLoadingProfiles(false);
      }
    },
    [sessionStatus, setupStatus]
  );

  // Optional settings must never delay the public readiness check.
  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    let cancelled = false;
    async function loadTunnel() {
      try {
        const preference = await agencyApiClient.get<TunnelPreference>(TUNNEL_PREFERENCE_URL);
        if (cancelled) return;
        setTunnelPreference(preference);
        setTunnelProvider(preference.provider);
        setTunnelCustomDomain(preference.custom_domain ?? '');
        setTunnelError(null);
      } catch (error) {
        if (!cancelled) {
          setTunnelError(
            error instanceof Error ? error.message : 'Failed to load tunnel preference.'
          );
        }
      }
    }
    void loadTunnel();
    return () => {
      cancelled = true;
    };
  }, [sessionStatus]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated' || !setupStatus || setupStatus.ready) {
      return;
    }

    let cancelled = false;
    const activeSetupStatus = setupStatus;

    async function loadProfilesForSetup() {
      try {
        const response = await agencyApiClient.get<ModelProfilesResponse>(MODEL_PROFILES_URL);
        const profiles = Array.isArray(response.items) ? response.items : [];

        if (cancelled) {
          return;
        }

        setAvailableProfiles(profiles);
        setSelectedProfileValue((current) => {
          if (profiles.length === 0) {
            return CREATE_NEW_PROFILE_VALUE;
          }
          if (
            current !== CREATE_NEW_PROFILE_VALUE &&
            profiles.some((profile) => profile.id === current)
          ) {
            return current;
          }
          if (activeSetupStatus.blockers.includes('main_agent_not_configured')) {
            return profiles[0].id;
          }
          return current;
        });
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Failed to load model profiles.'
          );
        }
      }
    }

    void loadProfilesForSetup();

    return () => {
      cancelled = true;
    };
  }, [sessionStatus, setupStatus]);

  const canBootstrapAdmin = Boolean(
    setupStatus?.users.auth_bootstrap_supported &&
    (setupStatus.blockers.includes('no_users') || setupStatus.blockers.includes('no_admin_user'))
  );
  const canConfigureRuntime = Boolean(
    sessionStatus === 'authenticated' &&
    setupStatus &&
    !setupStatus.ready &&
    !canBootstrapAdmin &&
    (setupStatus.blockers.includes('no_model_profiles') ||
      setupStatus.blockers.includes('main_agent_not_configured'))
  );
  const selectedExistingProfile =
    availableProfiles.find((profile) => profile.id === selectedProfileValue) ?? null;
  const shouldCreateNewProfile =
    availableProfiles.length === 0 || selectedProfileValue === CREATE_NEW_PROFILE_VALUE;
  const customDomainEnabled = tunnelProvider === 'ngrok' || tunnelProvider === 'cloudflare';

  const handleBootstrap = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const response = await fetch(BOOTSTRAP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          display_name: displayName.trim() || null,
          email,
          password,
        }),
      });

      const payload = (await response.json()) as { detail?: unknown };
      if (!response.ok) {
        const detail = typeof payload.detail === 'string' ? payload.detail : 'Bootstrap failed.';
        throw new Error(detail);
      }

      // Reuse the normal credentials flow so the frontend session shape stays
      // aligned with the rest of the app once the local admin exists.
      const signInResult = await signIn('credentials', {
        email,
        password,
        callbackUrl: '/setup',
        redirect: false,
      });

      if (!signInResult || signInResult.error) {
        setInfoMessage('Local admin created. Sign in to continue setup.');
      } else {
        setInfoMessage('Local admin created. Continuing setup…');
      }
      setPassword('');
      setConfirmPassword('');
      refreshStatus();
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Bootstrap failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRuntimeSetup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      let modelProfileId = selectedExistingProfile?.id ?? '';
      if (shouldCreateNewProfile) {
        const modelPayload = (await agencyApiClient.post<{ id: string }>(SETUP_MODEL_PROFILE_URL, {
          provider,
          model,
          api_key: provider === 'openai' ? providerApiKey : undefined,
          base_url: provider === 'ollama' ? providerBaseUrl || 'http://localhost:11434' : undefined,
        })) as { id: string };
        modelProfileId = modelPayload.id;
      } else if (!modelProfileId) {
        throw new Error('Choose an existing model profile or create a new one.');
      }
      const profile = await agencyApiClient.post<{ name?: string }>(SETUP_MAIN_AGENT_URL, {
        model_profile_id: modelProfileId,
        agent_name: agentName.trim() || SUGGESTED_AGENT_NAME,
      });
      // Setup can reuse a profile. Confirm the saved identity, not a discarded suggestion.
      setConfiguredName(profile?.name?.trim() || '');
      if (setupRecommendedAgents) {
        await agencyApiClient.post(SETUP_RECOMMENDED_AGENTS_URL, {
          include_coder: true,
          include_embedding: true,
          include_evaluation: true,
        });
      }

      setInfoMessage(
        setupRecommendedAgents
          ? 'Runtime is configured. The main agent and recommended supporting agents are ready.'
          : 'Runtime is configured. Open Agency is ready.'
      );
      refreshStatus();
      setProviderApiKey('');
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Setup failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTunnelPreferenceSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSavingTunnel(true);
    setTunnelError(null);
    setTunnelNotice(null);

    try {
      const preference = await agencyApiClient.put<TunnelPreference>(TUNNEL_PREFERENCE_URL, {
        provider: tunnelProvider,
        custom_domain: customDomainEnabled ? tunnelCustomDomain.trim() || null : null,
      });
      setTunnelPreference(preference);
      setTunnelProvider(preference.provider);
      setTunnelCustomDomain(preference.custom_domain ?? '');
      setTunnelNotice(
        'Tunnel preference saved. It will take precedence the next time Open Agency starts or restarts.'
      );
    } catch (error) {
      setTunnelError(
        error instanceof Error ? error.message : 'Failed to save the tunnel preference.'
      );
    } finally {
      setIsSavingTunnel(false);
    }
  };

  const busy = isLoading || sessionStatus === 'loading';
  const databaseProblem = setupStatus && !setupStatus.database.reachable;
  const isReady = Boolean(setupStatus?.ready);
  const needsSignIn = sessionStatus !== 'authenticated' && !canBootstrapAdmin;
  const blocked =
    !setupStatus ||
    databaseProblem ||
    (!isReady && !needsSignIn && !canBootstrapAdmin && !canConfigureRuntime);

  if (busy || !setupStatus || blocked || needsSignIn) {
    const Icon = busy ? LoaderCircle : blocked ? CircleAlert : isReady ? CheckCircle2 : LockKeyhole;
    const title = busy
      ? 'Checking your setup'
      : !setupStatus
        ? 'Can’t check setup'
        : databaseProblem
          ? 'Database unavailable'
          : blocked
            ? 'Setup needs attention'
            : isReady
              ? 'Open Agency is ready'
              : 'Sign in to finish setup';

    return (
      <PublicAccessPage setup>
        <div className="flex flex-col items-center text-center">
          <span className="mb-5 grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
            <Icon
              className={busy ? 'size-8 motion-safe:animate-spin' : 'size-9'}
              aria-hidden="true"
            />
          </span>
          <h1 id="setup-title" className="agency-display text-balance text-3xl sm:text-4xl">
            {title}
          </h1>
          <div
            className="mt-3 text-balance text-[15px] leading-6 text-muted-foreground"
            role={blocked && !busy ? 'alert' : 'status'}
          >
            {busy ? (
              'Checking the connection to your workspace…'
            ) : !setupStatus ? (
              <>{errorMessage} Check that the Open Agency backend is running, then try again.</>
            ) : databaseProblem ? (
              setupStatus.database.configured ? (
                'Start the database and check that the backend can reach it.'
              ) : (
                'Configure the database connection, then restart the backend.'
              )
            ) : blocked ? (
              setupStatus.blockers.map((item) => BLOCKER_LABELS[item] ?? item).join(' ')
            ) : isReady ? (
              'Sign in to open your workspace.'
            ) : (
              'An administrator account already exists. Sign in to connect your model and main agent.'
            )}
          </div>
          {!busy && !blocked && (
            <Button asChild size="lg" className="mt-7 h-12 w-full text-base font-semibold">
              <Link href={isReady ? '/login' : '/login?callbackUrl=/setup'}>
                Sign in <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          )}
          {!busy && (
            <Button
              type="button"
              variant={blocked ? 'default' : 'ghost'}
              className={blocked ? 'mt-7 h-12 w-full' : 'mt-3 h-11 text-primary'}
              onClick={refreshStatus}
            >
              <RefreshCw aria-hidden="true" /> {blocked ? 'Try again' : 'Refresh status'}
            </Button>
          )}
        </div>
      </PublicAccessPage>
    );
  }

  return (
    <PublicAccessPage setup wide>
      <h1 id="setup-title" className="agency-display text-center text-3xl sm:text-4xl">
        {isReady ? 'Open Agency is ready' : 'Set up Open Agency'}
      </h1>
      {!isReady && (
        <ol aria-label="Setup progress" className="mt-6 flex gap-2 text-center text-xs font-medium">
          {['Administrator', 'Model & agent', 'Ready'].map((label, index) => {
            const current = canBootstrapAdmin ? 0 : 1;
            return (
              <li
                key={label}
                aria-current={index === current ? 'step' : undefined}
                className={`flex-1 border-t-4 pt-2 ${index <= current ? 'border-primary text-primary' : 'border-foreground/15 text-muted-foreground'}`}
              >
                {label}
              </li>
            );
          })}
        </ol>
      )}
      {errorMessage ? (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-100"
        >
          {errorMessage}
        </div>
      ) : null}

      {infoMessage ? (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-100">
          {infoMessage}
        </div>
      ) : null}

      {canBootstrapAdmin ? (
        <form className="mt-7 space-y-5" onSubmit={handleBootstrap}>
          <div>
            <h2 className="agency-display text-2xl text-foreground">
              Step 1: Create the local admin
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Use this account to sign in and manage your workspace.
            </p>
          </div>

          <FormFieldGroup columns={2} className="grid gap-5 md:grid-cols-2">
            <FormField label="Admin name" htmlFor="display-name">
              <Input
                id="display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Local Admin"
              />
            </FormField>
            <FormField label="Email" htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="admin@example.com"
                required
              />
            </FormField>
          </FormFieldGroup>

          <FormFieldGroup columns={2} className="grid gap-5 md:grid-cols-2">
            <FormField label="Password" htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                required
              />
            </FormField>
            <FormField label="Confirm password" htmlFor="confirm-password">
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Repeat the password"
                required
              />
            </FormField>
          </FormFieldGroup>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button className="min-h-11" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating admin…' : 'Create local admin'}
            </Button>
            <Button type="button" variant="outline" onClick={refreshStatus}>
              Refresh status
            </Button>
          </div>
        </form>
      ) : null}
      {canConfigureRuntime ? (
        <form className="mt-7 space-y-5" onSubmit={handleRuntimeSetup}>
          <div>
            <h2 className="agency-display text-2xl text-foreground">Step 2: Connect the runtime</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Choose an installed model and name your main agent. Model access starts local only.
            </p>
          </div>

          {availableProfiles.length ? (
            <div className="space-y-2">
              <Label htmlFor="model-profile-choice">Model profile</Label>
              <NativeSelect
                id="model-profile-choice"
                className={setupSelectClassName}
                value={selectedProfileValue}
                onChange={(event) => setSelectedProfileValue(event.target.value)}
              >
                {availableProfiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name} ({profile.model})
                  </option>
                ))}
                <option value={CREATE_NEW_PROFILE_VALUE}>Create a new model profile</option>
              </NativeSelect>
              <p className="text-sm leading-6 text-muted-foreground">
                Reuse an existing runtime profile when you already trust its provider and model
                settings. Create a new one only when you actually need a different runtime path.
              </p>
            </div>
          ) : null}

          {selectedExistingProfile ? (
            <div className="rounded-2xl border border-border bg-card px-4 py-4 text-sm text-foreground">
              <p className="font-medium text-foreground">Selected existing profile</p>
              <p className="mt-2">{selectedExistingProfile.name}</p>
              <p className="mt-1 text-muted-foreground">
                Provider: <code>{selectedExistingProfile.provider}</code>
              </p>
              <p className="mt-1 text-muted-foreground">
                Model: <code>{selectedExistingProfile.model}</code>
              </p>
            </div>
          ) : null}

          {shouldCreateNewProfile ? (
            <>
              <FormFieldGroup columns={2} className="grid gap-5 md:grid-cols-2">
                <FormField label="Provider" htmlFor="provider">
                  <NativeSelect
                    id="provider"
                    className={setupSelectClassName}
                    value={provider}
                    onChange={(event) => {
                      const nextProvider = event.target.value === 'ollama' ? 'ollama' : 'openai';
                      setProvider(nextProvider);
                      setModel(nextProvider === 'ollama' ? 'llama3.1:8b' : 'gpt-4.1-mini');
                    }}
                  >
                    <option value="ollama">Ollama</option>
                    <option value="openai">OpenAI</option>
                  </NativeSelect>
                </FormField>
                <FormField label="Model" htmlFor="model">
                  <Input
                    id="model"
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                    placeholder={provider === 'ollama' ? 'llama3.1:8b' : 'gpt-4.1-mini'}
                    required
                  />
                </FormField>
              </FormFieldGroup>

              <div className="grid gap-5 md:grid-cols-2">
                {provider === 'openai' ? (
                  <FormField
                    label="API key"
                    htmlFor="provider-api-key"
                    description="Before chatting, allow this profile in the Main Agent workflow under Design → Autonomy and approvals → Model access."
                  >
                    <Input
                      id="provider-api-key"
                      type="password"
                      value={providerApiKey}
                      onChange={(event) => setProviderApiKey(event.target.value)}
                      placeholder="sk-..."
                      required
                    />
                  </FormField>
                ) : (
                  <FormField
                    label="Base URL"
                    htmlFor="provider-base-url"
                    description="Keep Ollama running locally before you finish setup. The launcher starts Open Agency services, but it does not install Ollama for you."
                  >
                    <Input
                      id="provider-base-url"
                      value={providerBaseUrl}
                      onChange={(event) => setProviderBaseUrl(event.target.value)}
                      placeholder="http://localhost:11434"
                    />
                  </FormField>
                )}
                <FormField label="Agent name" htmlFor="agent-name">
                  <Input
                    id="agent-name"
                    value={agentName}
                    onChange={(event) => setAgentName(event.target.value)}
                    placeholder={SUGGESTED_AGENT_NAME}
                    required
                  />
                </FormField>
              </div>
            </>
          ) : (
            <FormField label="Agent name" htmlFor="agent-name">
              <Input
                id="agent-name"
                value={agentName}
                onChange={(event) => setAgentName(event.target.value)}
                placeholder={SUGGESTED_AGENT_NAME}
                required
              />
            </FormField>
          )}

          {isLoadingProfiles ? (
            <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              Loading available model profiles…
            </div>
          ) : null}

          <section className="space-y-1 rounded-2xl border border-border bg-card p-4 text-sm">
            <h3 className="font-medium">Supervised model reviews</h3>
            <p className="leading-6 text-muted-foreground">
              The main agent monitors itself, all agents and workflows. It compares installed models
              when idle from 1 to 5 am in the configured time zone. You approve every switch.
            </p>
            <p className="leading-6 text-muted-foreground">
              Change the schedule or pause reviews in the Main Agent workflow under Design → Model
              management. Public searches, model downloads and paid tests start off.
            </p>
          </section>

          <label className="flex items-start gap-3 rounded-2xl border border-border bg-card px-4 py-4 text-sm text-foreground">
            <Input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border-neutral-300"
              checked={setupRecommendedAgents}
              onChange={(event) => setSetupRecommendedAgents(event.target.checked)}
            />
            <span>
              <span className="block font-medium text-foreground">
                Optional: add recommended supporting agents
              </span>
              <span className="mt-1 block text-muted-foreground">
                Add Coder, Embedding and Evaluation. Coder starts with your local model. Independent
                reviews need a separate model such as Gemma 4 12B installed in Ollama.
              </span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button className="min-h-11" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Configuring Open Agency…' : 'Finish Open Agency setup'}
            </Button>
            <Button type="button" variant="outline" onClick={refreshStatus}>
              Refresh status
            </Button>
            <Button type="button" variant="outline" onClick={() => void refreshProfiles()}>
              Refresh profiles
            </Button>
          </div>
        </form>
      ) : null}
      {isReady && (
        <section className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="agency-display text-2xl">Ready to use</h2>
            <Link className="font-medium text-primary underline" href="/workflows">
              Open workflows
            </Link>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Your model and main agent are connected.
          </p>
          <div className="mt-6 rounded-(--agency-radius-panel) border border-primary/20 bg-(--agency-active-bg) p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Workflow className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-(--agency-shell-text)">
                  Build your first workflow
                </p>
                <p className="mt-1 text-sm leading-6 text-(--agency-shell-muted)">
                  Start with one agent and one task. Your main agent can help build the rest.
                </p>
              </div>
            </div>
            <ol className="mt-4 space-y-2 text-sm">
              <li className="flex items-center gap-2 text-(--agency-success-text)">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Model connected
              </li>
              <li className="flex items-center gap-2 text-(--agency-success-text)">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Main Agent ready
              </li>
              <li className="flex items-center gap-2 font-medium text-(--agency-shell-text)">
                <span className="flex size-4 items-center justify-center rounded-full border border-primary text-[0.65rem] text-primary">
                  3
                </span>
                Create and run a small workflow
              </li>
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/workflows">Create first workflow</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/workspace">Open workspace</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/assistant">Ask {configuredName || 'the Main Agent'}</Link>
              </Button>
            </div>
          </div>
        </section>
      )}
      <details className="mt-7 border-t border-foreground/15 pt-3">
        <summary className="cursor-pointer py-3 font-semibold text-primary">
          Setup details and settings
        </summary>
        <SetupConfigurationGuide
          statusKnown={Boolean(setupStatus)}
          tunnelKnown={Boolean(tunnelPreference)}
          databaseReady={setupStatus.database.reachable}
          adminReady={setupStatus.users.has_admin}
          modelReady={setupStatus.models.has_usable_model_profiles}
          mainAgentReady={setupStatus.main_agent.configured}
          openVoiceReady={Boolean(setupStatus?.openvoice?.ready)}
          tunnelProvider={tunnelProvider}
        />
      </details>
      {sessionStatus === 'authenticated' && (
        <>
          <section id="public-tunnel" className="mt-6 border-t border-foreground/15 pt-6">
            <div className="flex items-center gap-2 text-foreground">
              <Globe2 className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-lg font-semibold">Public tunnel</h3>
              <Badge variant="secondary">Optional</Badge>
            </div>

            {tunnelError && (
              <p role="alert" className="mt-2 text-sm">
                {tunnelError}
              </p>
            )}
            {tunnelNotice && (
              <p role="status" className="mt-2 text-sm text-primary">
                {tunnelNotice}
              </p>
            )}
            {tunnelPreference ? (
              <form onSubmit={handleTunnelPreferenceSave}>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Open Agency starts with a public tunnel by default when one is available. Use the
                  current public URL below as the backend base URL for webhook callbacks and
                  external integrations.
                </p>

                <FormField label="Tunnel provider" htmlFor="tunnel-provider" className="mt-5 ">
                  <NativeSelect
                    id="tunnel-provider"
                    className={setupSelectClassName}
                    value={tunnelProvider}
                    onChange={(event) => {
                      const nextProvider = event.target.value as TunnelProvider;
                      setTunnelProvider(nextProvider);
                      if (nextProvider === 'auto' || nextProvider === 'none') {
                        setTunnelCustomDomain('');
                      }
                    }}
                  >
                    <option value="auto">Automatic recommendation</option>
                    <option value="none">Local only</option>
                    <option value="cloudflare">Cloudflare Tunnel</option>
                    <option value="ngrok">ngrok</option>
                  </NativeSelect>
                </FormField>

                <FormField
                  label="Custom domain"
                  htmlFor="tunnel-custom-domain"
                  description="Leave blank to use the provider-assigned URL."
                  className="mt-4 "
                >
                  <Input
                    id="tunnel-custom-domain"
                    value={tunnelCustomDomain}
                    disabled={!customDomainEnabled}
                    onChange={(event) => setTunnelCustomDomain(event.target.value)}
                    placeholder="agency.example.com"
                  />
                </FormField>

                {tunnelProvider === 'ngrok' && tunnelCustomDomain ? (
                  <p className="mt-4 text-xs leading-5 text-amber-800 dark:text-amber-200">
                    The hostname must already be reserved in ngrok and pointed at ngrok with the
                    required DNS CNAME. Custom domains require an ngrok paid plan.
                  </p>
                ) : null}

                {tunnelProvider === 'cloudflare' && tunnelCustomDomain ? (
                  <p className="mt-4 text-xs leading-5 text-amber-800 dark:text-amber-200">
                    The hostname must already be a published application route on a managed
                    Cloudflare Tunnel.
                    {tunnelPreference?.requirements.cloudflare.managed_tunnel_token_configured
                      ? ' A managed tunnel token is configured.'
                      : ' Set AGENCY_CLOUDFLARE_TUNNEL_TOKEN before restarting Open Agency.'}
                  </p>
                ) : null}

                {tunnelPreference?.current_public_url ? (
                  <div className="mt-4 rounded-2xl border border-primary/25 bg-accent px-4 py-3">
                    <p className="text-xs font-medium uppercase text-muted-foreground">
                      Current tunnel URL
                    </p>
                    <a
                      className="mt-1 block break-all text-sm text-sky-700 underline dark:text-sky-300"
                      href={tunnelPreference.current_public_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {tunnelPreference.current_public_url}
                    </a>
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      For integration setup, use this as the public Open Agency backend base URL.
                      Personal API tokens and account-specific setup details live on{' '}
                      <Link
                        className="font-medium text-sky-700 underline dark:text-sky-300"
                        href="/profile"
                      >
                        your profile
                      </Link>
                      .
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 rounded-2xl border border-dashed border-neutral-300 bg-card px-4 py-3 text-sm text-muted-foreground">
                    No public tunnel URL has been reported yet. After Open Agency starts with a
                    tunnel, the current backend URL will appear here and on your profile.
                  </div>
                )}

                <div className="mt-5">
                  <Button type="submit" disabled={isSavingTunnel}>
                    <Save data-icon="inline-start" aria-hidden="true" />
                    {isSavingTunnel ? 'Saving…' : 'Save tunnel preference'}
                  </Button>
                </div>
              </form>
            ) : (
              !tunnelError && <p role="status">Loading tunnel settings…</p>
            )}
          </section>
          <div className="mt-8">
            <OpenVoiceSettingsCard id="setup-openvoice" context="setup" />
          </div>
        </>
      )}
    </PublicAccessPage>
  );
}
