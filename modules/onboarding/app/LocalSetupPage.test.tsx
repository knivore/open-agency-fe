import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LocalSetupPage from '@/modules/onboarding/app/LocalSetupPage';

const { getMock, postMock, putMock, refreshMock, replaceMock, signInMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  putMock: vi.fn(),
  refreshMock: vi.fn(),
  replaceMock: vi.fn(),
  signInMock: vi.fn(),
}));

let sessionStatus: 'authenticated' | 'unauthenticated' | 'loading' = 'unauthenticated';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: refreshMock,
    replace: replaceMock,
  }),
}));

vi.mock('next-auth/react', () => ({
  signIn: signInMock,
  useSession: () => ({
    status: sessionStatus,
  }),
}));

vi.mock('@/lib/api/clientInstances', () => ({
  agencyApiClient: {
    get: getMock,
    post: postMock,
    put: putMock,
  },
}));

vi.mock('@/lib/api/config', () => ({
  getAgencyApiBaseUrl: () => '/api/agency',
}));

vi.mock('@/components/profile/OpenVoiceSettingsCard', () => ({
  default: () => <div>Optional OpenVoice settings</div>,
}));

function jsonResponse(payload: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

function setupStatus(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    ready: false,
    next_path: '/setup',
    blockers: ['no_users', 'no_admin_user'],
    database: {
      configured: true,
      reachable: true,
      detail: null,
    },
    users: {
      count: 0,
      has_admin: false,
      auth_bootstrap_supported: true,
      recommended_bootstrap: 'local_admin_setup',
    },
    models: {
      has_usable_model_profiles: false,
      bootstrap_configured: false,
    },
    main_agent: {
      configured: false,
    },
    openvoice: {
      optional: true,
      ready: true,
      supports_cloning: true,
      runtime_installed: true,
      checkpoints_installed: true,
      default_voice: 'friendly',
    },
    ...overrides,
  };
}

function tunnelPreference(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    provider: 'auto',
    custom_domain: null,
    source: 'launcher-default',
    updated_at: '2026-06-24T00:00:00Z',
    current_public_url: null,
    requirements: {
      restart_required: true,
      custom_domain_requires_provider_setup: false,
      ngrok: {
        requires_reserved_domain_and_dns: false,
        requires_paid_plan_for_custom_domain: false,
      },
      cloudflare: {
        requires_managed_tunnel_token: false,
        requires_published_application_route: false,
        managed_tunnel_token_configured: false,
      },
    },
    ...overrides,
  };
}

describe('LocalSetupPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStatus = 'unauthenticated';
    getMock.mockImplementation((path: string) => {
      if (path === '/setup/tunnel-preference') {
        return Promise.resolve(tunnelPreference());
      }
      return Promise.resolve({ items: [] });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('checks readiness before sign-in without requesting private settings', async () => {
    const fetchStatus = vi
      .fn()
      .mockResolvedValue(jsonResponse(setupStatus({ ready: true, blockers: [] })));
    vi.stubGlobal('fetch', fetchStatus);
    sessionStatus = 'loading';
    const { rerender } = render(<LocalSetupPage />);
    await waitFor(() =>
      expect(fetchStatus).toHaveBeenCalledWith('/backend/setup/status', { cache: 'no-store' })
    );
    expect(getMock).not.toHaveBeenCalled();
    sessionStatus = 'unauthenticated';
    rerender(<LocalSetupPage />);
    expect(
      await screen.findByRole('heading', { name: 'Open Agency is ready' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('Tunnel provider')).not.toBeInTheDocument();
    expect(getMock).not.toHaveBeenCalled();
  });

  it('retries a failed status check without offering to create another admin', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({}, { status: 503 }))
        .mockResolvedValueOnce(
          jsonResponse(
            setupStatus({
              blockers: ['no_model_profiles'],
              users: { has_admin: true, auth_bootstrap_supported: false },
            })
          )
        )
    );
    render(<LocalSetupPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('503');
    expect(screen.queryByText('Create local admin')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?callbackUrl=/setup'
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps optional tunnel failures separate from a ready workspace', async () => {
    sessionStatus = 'authenticated';
    getMock.mockRejectedValueOnce(new Error('Tunnel unavailable'));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(setupStatus({ ready: true, blockers: [] })))
    );
    render(<LocalSetupPage />);
    expect(await screen.findByRole('link', { name: 'Open workspace' })).toBeInTheDocument();
    expect(await screen.findByText('Tunnel unavailable')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Save tunnel preference' })
    ).not.toBeInTheDocument();
  });

  it('shows the first-admin step when no admin exists', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(setupStatus())));

    render(<LocalSetupPage />);

    expect(
      await screen.findByRole('heading', {
        name: 'Set up Open Agency',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Step 1: Create the local admin' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create local admin' })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Step 2: Connect the runtime' })
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Setup details and settings'));
    expect(screen.getByRole('heading', { name: 'What setup manages' })).toBeInTheDocument();
    expect(screen.getByText('Required for readiness')).toBeInTheDocument();
    expect(screen.getByText('Optional and configurable later')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Sign-in and personal settings in Profile/i })
    ).toHaveAttribute('href', '/profile#local-sign-in');
    expect(screen.getByRole('link', { name: /OpenVoice in Profile/i })).toHaveAttribute(
      'href',
      '/profile#openvoice'
    );
  });

  it('bootstraps the first local admin and signs in to continue setup', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(setupStatus()))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(
        jsonResponse(
          setupStatus({
            blockers: ['no_model_profiles', 'main_agent_not_configured'],
            users: {
              count: 1,
              has_admin: true,
              auth_bootstrap_supported: false,
              recommended_bootstrap: 'signin_and_continue_setup',
            },
          })
        )
      );
    vi.stubGlobal('fetch', fetchMock);
    signInMock.mockResolvedValue({ error: null });

    render(<LocalSetupPage />);

    fireEvent.change(await screen.findByLabelText('Admin name'), {
      target: { value: 'Local Admin' },
    });
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'admin@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'change-me-123' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'change-me-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create local admin' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/backend/auth/bootstrap',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            display_name: 'Local Admin',
            email: 'admin@example.com',
            password: 'change-me-123',
          }),
        })
      );
    });

    await waitFor(() => {
      expect(signInMock).toHaveBeenCalledWith('credentials', {
        email: 'admin@example.com',
        password: 'change-me-123',
        callbackUrl: '/setup',
        redirect: false,
      });
    });

    await waitFor(() => {
      expect(refreshMock).toHaveBeenCalled();
    });
  });

  it('shows runtime setup for authenticated users after admin bootstrap', async () => {
    sessionStatus = 'authenticated';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          setupStatus({
            blockers: ['no_model_profiles', 'main_agent_not_configured'],
            users: {
              count: 1,
              has_admin: true,
              auth_bootstrap_supported: false,
              recommended_bootstrap: 'signin_and_continue_setup',
            },
          })
        )
      )
    );

    render(<LocalSetupPage />);

    expect(
      await screen.findByRole('heading', { name: 'Step 2: Connect the runtime' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Provider')).toHaveValue('ollama');
    expect(screen.getByLabelText('Agent name')).toHaveValue('Atlas');
    expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
    expect(screen.getByText(/all agents and workflows/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Model')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish Open Agency setup' })).toBeInTheDocument();
    expect(screen.getByText('Optional: add recommended supporting agents')).toBeInTheDocument();
  });

  it('configures the model profile and main agent, then redirects once ready', async () => {
    sessionStatus = 'authenticated';
    getMock.mockImplementation((path: string) => {
      if (path === '/setup/tunnel-preference') {
        return Promise.resolve(tunnelPreference());
      }
      return Promise.resolve({ items: [] });
    });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            setupStatus({
              blockers: ['no_model_profiles', 'main_agent_not_configured'],
              users: {
                count: 1,
                has_admin: true,
                auth_bootstrap_supported: false,
                recommended_bootstrap: 'signin_and_continue_setup',
              },
            })
          )
        )
        .mockResolvedValueOnce(
          jsonResponse(
            setupStatus({
              ready: true,
              next_path: '/workflows',
              blockers: [],
              users: {
                count: 1,
                has_admin: true,
                auth_bootstrap_supported: false,
                recommended_bootstrap: 'signin_and_continue_setup',
              },
              models: {
                has_usable_model_profiles: true,
                bootstrap_configured: false,
              },
              main_agent: {
                configured: true,
              },
            })
          )
        )
    );
    postMock
      .mockResolvedValueOnce({ id: 'setup-profile-openai' })
      .mockResolvedValueOnce({ id: 'main-agent-profile', name: 'Nova' })
      .mockResolvedValueOnce({
        coder_agent_id: 'coder',
        embedding_agent_id: 'embedding',
        evaluation_agent_id: 'evaluation',
      });

    render(<LocalSetupPage />);

    fireEvent.change(await screen.findByLabelText('Provider'), { target: { value: 'openai' } });
    fireEvent.change(await screen.findByLabelText('API key'), {
      target: { value: 'sk-test-setup' },
    });
    fireEvent.change(screen.getByLabelText('Agent name'), { target: { value: 'Nova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finish Open Agency setup' }));

    await waitFor(() => {
      expect(postMock).toHaveBeenNthCalledWith(1, '/setup/model-profile', {
        provider: 'openai',
        model: 'gpt-4.1-mini',
        api_key: 'sk-test-setup',
        base_url: undefined,
      });
    });

    await waitFor(() => {
      expect(postMock).toHaveBeenNthCalledWith(2, '/setup/main-agent', {
        model_profile_id: 'setup-profile-openai',
        agent_name: 'Nova',
      });
    });

    await waitFor(() => {
      expect(postMock).toHaveBeenNthCalledWith(3, '/setup/recommended-agents', {
        include_coder: true,
        include_embedding: true,
        include_evaluation: true,
      });
    });

    expect(
      await screen.findByRole('heading', { name: 'Open Agency is ready' })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ready to use' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Open workflows' }).length).toBeGreaterThan(0);
    expect(screen.getByText('Build your first workflow')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open workspace' })).toHaveAttribute(
      'href',
      '/workspace'
    );
    expect(screen.getByRole('link', { name: 'Create first workflow' })).toHaveAttribute(
      'href',
      '/workflows'
    );
    expect(screen.getByRole('link', { name: 'Ask Nova' })).toHaveAttribute(
      'href',
      '/assistant'
    );
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('reuses an existing model profile when one already exists', async () => {
    sessionStatus = 'authenticated';
    getMock.mockImplementation((path: string) => {
      if (path === '/setup/tunnel-preference') {
        return Promise.resolve(tunnelPreference());
      }
      return Promise.resolve({
        items: [
          {
            id: 'existing-profile',
            name: 'Existing Profile',
            provider: 'setup-provider-openai',
            model: 'gpt-4.1-mini',
          },
        ],
      });
    });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            setupStatus({
              blockers: ['main_agent_not_configured'],
              users: {
                count: 1,
                has_admin: true,
                auth_bootstrap_supported: false,
                recommended_bootstrap: 'signin_and_continue_setup',
              },
              models: {
                has_usable_model_profiles: true,
                bootstrap_configured: false,
              },
            })
          )
        )
        .mockResolvedValueOnce(
          jsonResponse(
            setupStatus({
              ready: true,
              next_path: '/workflows',
              blockers: [],
              users: {
                count: 1,
                has_admin: true,
                auth_bootstrap_supported: false,
                recommended_bootstrap: 'signin_and_continue_setup',
              },
              models: {
                has_usable_model_profiles: true,
                bootstrap_configured: false,
              },
              main_agent: {
                configured: true,
              },
            })
          )
        )
    );
    postMock.mockResolvedValueOnce({ id: 'main-agent-profile' }).mockResolvedValueOnce({
      coder_agent_id: 'coder',
      embedding_agent_id: 'embedding',
      evaluation_agent_id: 'evaluation',
    });

    render(<LocalSetupPage />);

    expect(await screen.findByLabelText('Model profile')).toBeInTheDocument();
    expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Finish Open Agency setup' }));

    await waitFor(() => {
      expect(postMock).toHaveBeenNthCalledWith(1, '/setup/main-agent', {
        model_profile_id: 'existing-profile',
        agent_name: 'Atlas',
      });
    });

    expect(postMock).not.toHaveBeenCalledWith('/setup/model-profile', expect.anything());
  });

  it('saves a browser tunnel preference with a custom domain', async () => {
    sessionStatus = 'authenticated';
    putMock.mockResolvedValue(
      tunnelPreference({
        provider: 'cloudflare',
        custom_domain: 'agency.example.com',
        source: 'browser',
        requirements: {
          ...tunnelPreference().requirements,
          custom_domain_requires_provider_setup: true,
          cloudflare: {
            requires_managed_tunnel_token: true,
            requires_published_application_route: true,
            managed_tunnel_token_configured: true,
          },
        },
      })
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          setupStatus({
            blockers: ['main_agent_not_configured'],
            users: {
              count: 1,
              has_admin: true,
              auth_bootstrap_supported: false,
              recommended_bootstrap: 'signin_and_continue_setup',
            },
            models: {
              has_usable_model_profiles: true,
              bootstrap_configured: false,
            },
          })
        )
      )
    );

    render(<LocalSetupPage />);

    fireEvent.change(await screen.findByLabelText('Tunnel provider'), {
      target: { value: 'cloudflare' },
    });
    fireEvent.change(screen.getByLabelText('Custom domain'), {
      target: { value: 'agency.example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save tunnel preference' }));

    await waitFor(() => {
      expect(putMock).toHaveBeenCalledWith('/setup/tunnel-preference', {
        provider: 'cloudflare',
        custom_domain: 'agency.example.com',
      });
    });
    expect(
      await screen.findByText(/will take precedence the next time Open Agency starts or restarts/i)
    ).toBeInTheDocument();
  });

  it('shows the active tunnel URL and points users to profile setup details', async () => {
    sessionStatus = 'authenticated';
    getMock.mockImplementation((path: string) => {
      if (path === '/setup/tunnel-preference') {
        return Promise.resolve(
          tunnelPreference({
            current_public_url: 'https://agency.trycloudflare.com',
          })
        );
      }
      return Promise.resolve({ items: [] });
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(setupStatus())));

    render(<LocalSetupPage />);

    expect(await screen.findByText('https://agency.trycloudflare.com')).toBeInTheDocument();
    expect(
      screen.getByText(/use this as the public Open Agency backend base URL/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'your profile' })).toHaveAttribute('href', '/profile');
    expect(screen.getAllByText('Public tunnel').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Optional').length).toBeGreaterThan(0);
  });
});
