import { requestAssistantOpen } from '@/lib/assistant/events';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppShell from '@/components/app-shell/AppShell';
import type { InterfaceMode } from '@/lib/userPreferences';

const navigation = vi.hoisted(() => ({ pathname: '/runs', replace: vi.fn() }));
const availability = vi.hoisted(() => ({ devices: false, smartHome: false, diagnostics: false }));
const desktopMedia = vi.hoisted(() => ({ matches: false, onChange: null as (() => void) | null }));
const interfacePreference = vi.hoisted(() => ({
  mode: 'advanced' as InterfaceMode,
  collapsed: false,
  hidden: false,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn(), replace: navigation.replace }),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { id: 'dev-user', name: 'Dev User' } } }),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: readonly unknown[] }) => ({
    data: queryKey.includes('backendPhysicalDevicesAvailability')
      ? { available: availability.devices }
      : queryKey.includes('backendSmartHomeAvailability')
        ? { available: availability.smartHome }
        : { name: 'Jarvis' },
  }),
}));

vi.mock('@/app/providers', () => ({
  useOptionalAgencyTheme: () => ({ theme: 'light', setTheme: vi.fn() }),
}));

vi.mock('@/lib/userPreferences', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/userPreferences')>()),
  useAgencyUserPreferences: () => ({
    isLoaded: true,
    preferences: {
      interfaceMode: interfacePreference.mode,
      showDiagnostics: availability.diagnostics,
      sidebarCollapsed: interfacePreference.collapsed,
      assistantLauncherMode: interfacePreference.hidden ? 'hidden' : 'dock',
      assistantLauncherIcon: 'bot',
    },
    setInterfaceMode: vi.fn(),
    setSidebarCollapsed: (collapsed: boolean) => {
      interfacePreference.collapsed = collapsed;
    },
  }),
}));

vi.mock('@/components/assistant/AssistantPageContext', () => ({
  AssistantPageContextProvider: ({ children }: { children: React.ReactNode }) => children,
  useAssistantPageContextMetadata: () => () => ({}),
}));

vi.mock('@/components/conversations/ConversationWorkspace', () => ({
  default: ({
    companion,
  }: {
    companion?: import('@/components/conversations/VoiceCompanion').CompanionControls;
  }) => (
    <div
      data-floating={Boolean(companion)}
      data-placement={companion?.placement}
      data-manual={companion?.manualOnly}
      data-expanded={companion?.expanded}
    >
      Assistant conversation
      {companion?.expanded && (
        <>
          <button onClick={() => companion.setExpanded(false)}>Collapse assistant</button>
        </>
      )}
    </div>
  ),
}));

vi.mock('@/components/app-shell/BackendHealthIndicator', () => ({
  default: () => <span>Online</span>,
}));

vi.mock('@/components/app-shell/CommandPalette', () => ({
  default: ({ showRecent }: { showRecent: (path: string) => boolean }) => (
    <button type="button">
      Search Open Agency
      {['/runs/demo?view=all', '/agents', '/integrations/smart-home']
        .filter(showRecent)
        .map((path) => (
          <span key={path}>{path}</span>
        ))}
    </button>
  ),
}));

vi.mock('@/components/navbar/UserAvatar', () => ({
  default: () => <button type="button">Open user menu</button>,
}));

describe('AppShell accessibility', () => {
  beforeEach(() => {
    navigation.replace.mockClear();
    navigation.pathname = '/runs';
    interfacePreference.mode = 'advanced';
    interfacePreference.collapsed = false;
    interfacePreference.hidden = false;
    availability.smartHome = false;
    availability.devices = false;
    availability.diagnostics = false;
    desktopMedia.matches = false;
    desktopMedia.onChange = null;
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        get matches() {
          return desktopMedia.matches;
        },
        addEventListener: (_type: string, callback: () => void) => {
          desktopMedia.onChange = callback;
        },
        removeEventListener: vi.fn(),
      }))
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  it('uses the same shell for nested destinations and progressively reveals more tools', () => {
    navigation.pathname = '/runs/run-42';
    interfacePreference.mode = 'basic';
    const tree = (
      <AppShell>
        <h1>Run details</h1>
      </AppShell>
    );
    const { rerender } = render(tree);
    const nav = screen.getByRole('navigation', { name: 'Workspace navigation' });
    expect(within(nav).getByRole('link', { name: 'Runs' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).queryByRole('link', { name: 'Agents' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Monitor' })).toHaveAttribute(
      'href',
      '/operations/main-agent-monitor'
    );
    interfacePreference.mode = 'intermediate';
    rerender(
      <AppShell>
        <h1>Run details</h1>
      </AppShell>
    );
    expect(within(nav).getByRole('link', { name: 'Agents' })).toHaveAttribute('href', '/agents');
    expect(within(nav).queryByRole('link', { name: 'Runtime' })).not.toBeInTheDocument();
  });

  it('uses the login wordmark in the sidebar, compact header and assistant', () => {
    const { rerender } = render(<AppShell>{null}</AppShell>);
    function checkBrand(href = '/workspace') {
      const home = screen.getByRole('link', { name: 'Open Agency' });
      expect(home).toHaveAttribute('href', href);
      const wordmark = within(home).getByText('Open Agency');
      expect(wordmark).toHaveClass('agency-display');
      expect(wordmark.querySelector('svg.agency-mark')).toBeInTheDocument();
    }
    checkBrand();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    rerender(<AppShell>{null}</AppShell>);
    checkBrand();
    interfacePreference.mode = 'basic';
    navigation.pathname = '/assistant';
    rerender(<AppShell>{null}</AppShell>);
    checkBrand('/assistant');
  });

  it('keeps the current destination and conversation when collapsing the sidebar', () => {
    navigation.pathname = '/operators/op-1';
    const { rerender } = render(<AppShell>{null}</AppShell>);
    const session = screen.getByText('Assistant conversation');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    rerender(<AppShell>{null}</AppShell>);
    const compact = screen.getByRole('navigation', { name: 'Workspace shortcuts' });
    expect(within(compact).getByRole('link', { name: 'Operators' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    rerender(<AppShell>{null}</AppShell>);
    expect(screen.getByRole('navigation', { name: 'Workspace navigation' })).toBeInTheDocument();
    expect(screen.getByText('Assistant conversation')).toBe(session);
  });

  it.each(['basic', 'intermediate'] as const)(
    'retains one assistant across %s page navigation',
    (mode) => {
      interfacePreference.mode = mode;
      navigation.pathname = '/assistant';
      const { rerender } = render(<AppShell>{null}</AppShell>);
      const session = screen.getByText('Assistant conversation');
      expect(session).toHaveAttribute('data-floating', 'false');
      navigation.pathname = '/workflows';
      rerender(
        <AppShell>
          <h1>Workflow list</h1>
        </AppShell>
      );
      expect(screen.getByText('Assistant conversation')).toBe(session);
      expect(session).toHaveAttribute('data-floating', 'true');
      navigation.pathname = '/assistant';
      rerender(<AppShell>{null}</AppShell>);
      expect(screen.getByText('Assistant conversation')).toBe(session);
      expect(session).toHaveAttribute('data-floating', 'false');
    }
  );

  it.each(['basic', 'intermediate'] as const)('uses only Voice as the %s home', (mode) => {
    interfacePreference.mode = mode;
    navigation.pathname = '/workspace';
    const { rerender } = render(
      <AppShell>
        <h1>Old workspace</h1>
      </AppShell>
    );
    expect(navigation.replace).toHaveBeenCalledWith('/assistant');
    expect(screen.queryByText('Old workspace')).toBeNull();
    expect(screen.getByText('Assistant conversation')).toHaveAttribute('data-floating', 'false');
    expect(document.cookie).toContain('agency.home=assistant');
    expect(screen.queryByRole('navigation', { name: 'Home view' })).toBeNull();
    navigation.pathname = '/runs';
    rerender(<AppShell>{null}</AppShell>);
    const nav = screen.getByRole('navigation', { name: 'Workspace navigation' });
    expect(within(nav).getByRole('link', { name: 'Voice' })).toHaveAttribute('href', '/assistant');
    expect(within(nav).queryByRole('link', { name: 'Observatory' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Agents' }) !== null).toBe(
      mode === 'intermediate'
    );
  });

  it('opens Advanced on Workspace with a pinned manual companion even after hiding other launchers', async () => {
    interfacePreference.hidden = true;
    navigation.pathname = '/assistant';
    const { rerender } = render(<AppShell>{null}</AppShell>);
    expect(navigation.replace).toHaveBeenCalledWith('/workspace');
    const session = screen.getByText('Assistant conversation');
    expect(session).toHaveAttribute('data-manual', 'true');
    expect(session).toHaveAttribute('data-placement', 'floating');
    navigation.pathname = '/workspace';
    rerender(
      <AppShell>
        <h1>My workspace</h1>
      </AppShell>
    );
    expect(document.cookie).toContain('agency.home=workspace');
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('button', { name: 'Notifications' })).toBeVisible();
    expect(within(header).getByRole('button', { name: /Search/ })).toBeVisible();
    const sidebar = screen.getByRole('complementary', { name: 'Workspace sidebar' });
    expect(within(sidebar).getByRole('link', { name: 'Observatory' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(within(screen.getByRole('dialog')).queryByRole('link', { name: 'Voice' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Agency Graph' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close navigation menu' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Open navigation menu' })).toHaveFocus()
    );
    act(() => requestAssistantOpen());
    expect(screen.getByRole('heading', { name: 'My workspace' })).toBeVisible();
    expect(session).toHaveAttribute('data-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse assistant' }));
    expect(screen.getByText('Assistant conversation')).toBe(session);
    expect(session).toHaveAttribute('data-expanded', 'false');
  });

  it('keeps the conversation when the selected mode changes homes', () => {
    interfacePreference.mode = 'basic';
    navigation.pathname = '/assistant';
    const { rerender } = render(<AppShell>{null}</AppShell>);
    const session = screen.getByText('Assistant conversation');
    interfacePreference.mode = 'advanced';
    rerender(<AppShell>{null}</AppShell>);
    expect(navigation.replace).toHaveBeenCalledWith('/workspace');
    expect(session).toHaveAttribute('data-floating', 'true');
    navigation.pathname = '/workspace';
    interfacePreference.mode = 'intermediate';
    rerender(<AppShell>{null}</AppShell>);
    expect(navigation.replace).toHaveBeenLastCalledWith('/assistant');
    expect(screen.getByText('Assistant conversation')).toBe(session);
    expect(session).toHaveAttribute('data-floating', 'false');
  });

  it('does not let a background Assistant tab replace the selected home', () => {
    document.cookie = 'agency.home=workspace; Path=/';
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    try {
      navigation.pathname = '/assistant';
      render(<AppShell>{null}</AppShell>);
      expect(document.cookie).toContain('agency.home=workspace');
    } finally {
      hidden.mockRestore();
      document.cookie = 'agency.home=; Path=/; Max-Age=0';
    }
  });

  it('groups destinations and keeps a single current destination for nested routes', () => {
    navigation.pathname = '/integrations/smart-home';
    availability.smartHome = true;
    render(
      <AppShell>
        <h1>Smart Home</h1>
      </AppShell>
    );
    const rail = screen.getByRole('navigation', { name: 'Workspace navigation' });
    expect(within(rail).getByRole('link', { name: 'Devices' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(rail).getByRole('link', { name: 'Integrations' })).not.toHaveAttribute(
      'aria-current'
    );
    navigation.pathname = '/runs';
    availability.smartHome = false;
  });

  it('keeps diagnostics opt-in and unavailable device routes out of navigation', () => {
    render(
      <AppShell>
        <h1>Runs</h1>
      </AppShell>
    );
    expect(screen.queryByRole('link', { name: 'Devices' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Diagnostics' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Open Agency navigation' });
    expect(within(drawer).queryByRole('link', { name: 'Smart Home' })).not.toBeInTheDocument();
    expect(
      within(drawer).queryByRole('link', { name: 'Physical Devices' })
    ).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('link', { name: 'Customize Observatory' })).toBeNull();
    expect(within(drawer).queryByRole('link', { name: 'Profile' })).toBeNull();
    expect(within(drawer).queryByRole('link', { name: 'Behavior profiles' })).toBeNull();
    expect(within(drawer).getByRole('link', { name: 'Module Manager' })).toHaveAttribute(
      'href',
      '/module-manager'
    );
    expect(within(drawer).getByRole('link', { name: 'Documentation' })).toHaveAttribute(
      'href',
      '/docs'
    );
    expect(within(drawer).queryByRole('link', { name: 'FAQ' })).not.toBeInTheDocument();
    const appearance = within(drawer).getByRole('group', { name: 'Appearance' });
    expect(within(appearance).getAllByRole('button')).toHaveLength(2);
    expect(within(appearance).getByRole('button', { name: 'Light', pressed: true })).toBeVisible();
    expect(within(appearance).getByRole('button', { name: 'Dark', pressed: false })).toBeVisible();
  });

  it('provides a keyboard skip target and a labelled focus-trapped mobile navigation dialog', async () => {
    render(
      <AppShell>
        <h1>Runs</h1>
      </AppShell>
    );

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content'
    );
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('dialog', { name: 'Open Agency navigation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close navigation menu' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Close navigation menu' }));
    expect(
      screen.queryByRole('dialog', { name: 'Open Agency navigation' })
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Open navigation menu' })).toHaveFocus()
    );
  });

  it('dismisses the modal drawer and focuses content when resizing to desktop', async () => {
    render(
      <AppShell>
        <h1>Runs</h1>
      </AppShell>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('dialog', { name: 'Open Agency navigation' })).toBeInTheDocument();
    act(() => {
      desktopMedia.matches = true;
      desktopMedia.onChange?.();
    });
    expect(
      screen.queryByRole('dialog', { name: 'Open Agency navigation' })
    ).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(document.body).not.toHaveAttribute('data-scroll-locked');
  });

  it('closes the focused mobile navigation drawer with one Escape', async () => {
    render(
      <AppShell>
        <h1>Runs</h1>
      </AppShell>
    );
    const opener = screen.getByRole('button', { name: 'Open navigation menu' });
    fireEvent.click(opener);
    expect(screen.getByRole('button', { name: 'Close navigation menu' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Open Agency navigation' })
    ).not.toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('filters history using the most specific available destination for the mode', () => {
    interfacePreference.mode = 'basic';
    const { rerender } = render(<AppShell>{null}</AppShell>);
    expect(screen.getByText('/runs/demo?view=all')).toBeVisible();
    expect(screen.queryByText('/agents')).toBeNull();
    interfacePreference.mode = 'intermediate';
    rerender(<AppShell>{null}</AppShell>);
    expect(screen.getByText('/agents')).toBeVisible();
    expect(screen.queryByText('/integrations/smart-home')).toBeNull();
    availability.smartHome = true;
    rerender(<AppShell>{null}</AppShell>);
    expect(screen.getByText('/integrations/smart-home')).toBeVisible();
  });

  it.each(['/workspace', '/assistant'])('resumes saved wake standby on Advanced entry through %s', (path) => {
    navigation.pathname = path;
    interfacePreference.hidden = true;
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true,"always":false}');
    try {
      const { rerender } = render(<AppShell>{null}</AppShell>);
      const session = screen.getByText('Assistant conversation');
      expect(session).toHaveAttribute('data-manual', 'false');
      expect(session).toHaveAttribute('data-expanded', 'false');
      navigation.pathname = '/runs';
      rerender(<AppShell>{null}</AppShell>);
      expect(screen.getByText('Assistant conversation')).toBe(session);
      expect(session).toHaveAttribute('data-manual', 'false');
    } finally {
      localStorage.removeItem('agency:voice:v1:dev-user');
    }
  });

  it.each([
    ['disabled voice', 'dev-user', { enabled: false }],
    ['continuous listening', 'dev-user', { enabled: true, always: true }],
    ['another account', 'another-user', { enabled: true }],
  ] as const)('keeps Advanced manual for %s', (_, userId, settings) => {
    navigation.pathname = '/workspace';
    const key = 'agency:voice:v1:' + userId;
    localStorage.setItem(key, JSON.stringify(settings));
    try {
      render(<AppShell>{null}</AppShell>);
      expect(screen.getByText('Assistant conversation')).toHaveAttribute('data-manual', 'true');
    } finally {
      localStorage.removeItem(key);
    }
  });

  it('keeps a carried voice session reachable even with a hidden launcher', () => {
    interfacePreference.hidden = true;
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    try {
      interfacePreference.mode = 'basic';
      navigation.pathname = '/assistant';
      const { rerender } = render(<AppShell>{null}</AppShell>);
      interfacePreference.mode = 'advanced';
      navigation.pathname = '/workspace';
      rerender(<AppShell>{null}</AppShell>);
      act(() => requestAssistantOpen());
      fireEvent.click(screen.getByRole('button', { name: 'Collapse assistant' }));
      expect(screen.getByText('Assistant conversation')).toHaveAttribute('data-expanded', 'false');
      expect(screen.getByText('Assistant conversation')).toHaveAttribute('data-manual', 'false');
    } finally {
      localStorage.removeItem('agency:voice:v1:dev-user');
    }
  });

  it('respects the launcher preference while supporting explicit commands', () => {
    const { rerender } = render(<AppShell>{null}</AppShell>);
    expect(screen.getByText('Assistant conversation')).toHaveAttribute('data-placement', 'dock');
    expect(screen.getByText('Assistant conversation')).toHaveAttribute('data-manual', 'true');
    interfacePreference.hidden = true;
    rerender(<AppShell>{null}</AppShell>);
    expect(screen.queryByText('Assistant conversation')).toBeNull();
    act(() => requestAssistantOpen());
    expect(screen.getByText('Assistant conversation')).toHaveAttribute('data-expanded', 'true');
  });
});
