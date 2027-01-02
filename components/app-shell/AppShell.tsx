'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Activity,
  AudioLines,
  LayoutGrid,
  Layers,
  Sparkle,
  Puzzle,
  BrainCircuit,
  BrainCog,
  Database,
  CircleUserRound,
  BookOpen,
  Package,
  Menu,
  Plug,
  Radar,
  RadioTower,
  Router,
  SlidersHorizontal,
  Stethoscope,
  TabletSmartphone,
  Target,
  UserRoundCog,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';

import { AgencyWordmark } from './PublicBrand';
import AppearancePicker from '@/components/theme/AppearancePicker';
import {
  AssistantPageContextProvider,
  useAssistantPageContextMetadata,
} from '@/components/assistant/AssistantPageContext';
import ConversationWorkspace from '@/components/conversations/ConversationWorkspace';
import { Button } from '@/components/library/shadcn/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/library/shadcn/sheet';
import UserAvatar from '@/components/navbar/UserAvatar';
import { assistantOpenEvent } from '@/lib/assistant/events';
import { chatSource } from '@/components/assistant/ChatSource';
import { physicalDevicesApi } from '@/lib/api/backend/physicalDevices';
import { smartHomeApi } from '@/lib/api/backend/smartHome';
import { confirmPageExit } from '@/lib/assistant/confirmPageExit';
import {
  useAgencyUserPreferences,
  userPreferencesStorageKey,
  type Home,
} from '@/lib/userPreferences';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { cn } from '@/lib/utils';

import {
  OpenWorkspaceMenu,
  OfficePhoneSlot,
  WorkspaceChrome,
  homeForMode,
  WorkspaceNavigation,
} from '@/components/workspace/WorkspaceChrome';
import workspaceStyles from '@/components/workspace/workspace.module.css';
import { useVoicePreferences } from '@/lib/voicePreferences';
import { rememberWorkspaceItem } from '@/lib/workspaceHistory';

interface NavItem {
  name: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  requiresDiagnosticsOptIn?: boolean;
  requiresPhysicalDevices?: boolean;
  requiresSmartHome?: boolean;
  requiresDeviceOperations?: boolean;
}

interface NavSection {
  title: string;
  description: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    title: 'Build',
    description: 'Configure agents, workflows, models, and capabilities',
    items: [
      {
        name: 'Workflows',
        path: '/workflows',
        icon: Layers,
        description: 'Design and run reusable workflows',
      },
      {
        name: 'Agents',
        path: '/agents',
        icon: Sparkle,
        description: 'Configure agents and their capabilities',
      },
      {
        name: 'Operators',
        path: '/operators',
        icon: RadioTower,
        description: 'Manage persistent responsibility owners',
      },
      {
        name: 'Goals',
        path: '/goals',
        icon: Target,
        description: 'Set durable objectives and supervision',
      },
      {
        name: 'Persona',
        path: '/persona',
        icon: UserRoundCog,
        description: 'Reuse identity and expertise',
      },
      {
        name: 'Models',
        path: '/models',
        icon: BrainCog,
        description: 'Manage model connections and profiles',
      },
      {
        name: 'Integrations',
        path: '/integrations',
        icon: Puzzle,
        description: 'Connect services and assign capabilities',
      },
      {
        name: 'Smart Home',
        path: '/integrations/smart-home',
        icon: Plug,
        description: 'Connect and verify home devices',
        requiresSmartHome: true,
      },
      {
        name: 'Physical Devices',
        path: '/operations/physical-devices',
        icon: Router,
        description: 'Enable audited device operations',
        requiresPhysicalDevices: true,
      },
    ],
  },
  {
    title: 'Operate',
    description: 'Follow execution and review human decisions',
    items: [
      {
        name: 'Runs',
        path: '/runs',
        icon: Activity,
        description: 'Inspect live runs and execution history',
      },
      {
        name: 'Monitor',
        path: '/operations/main-agent-monitor',
        icon: Radar,
        description: 'Review findings, approvals, and repository gates',
      },
      {
        name: 'Devices',
        path: '/operations/devices',
        icon: TabletSmartphone,
        description: 'Operate Smart Home and physical devices',
        requiresDeviceOperations: true,
      },
    ],
  },
  {
    title: 'Knowledge',
    description: 'Explore agency context and inspect retained memory',
    items: [
      {
        name: 'Agency Graph',
        path: '/memory-graph',
        icon: Database,
        description: 'Explore operations and knowledge relationships',
      },
      {
        name: 'Memory',
        path: '/operations/memory',
        icon: BrainCircuit,
        description: 'Inspect memory, provenance, and controls',
      },
    ],
  },
  {
    title: 'System',
    description: 'Manage modules and inspect the local runtime',
    items: [
      {
        name: 'Module Manager',
        path: '/module-manager',
        icon: Package,
        description: 'Review modules and manage tool permissions',
      },
      {
        name: 'Runtime',
        path: '/runtime',
        icon: Router,
        description: 'Inspect runtime adapters',
      },
      {
        name: 'Diagnostics',
        path: '/operations/diagnostics',
        icon: Stethoscope,
        description: 'Inspect system health and observability',
        requiresDiagnosticsOptIn: true,
      },
    ],
  },
  {
    title: 'Help',
    description: 'Find documentation and support',
    items: [
      {
        name: 'Documentation',
        path: '/docs',
        icon: BookOpen,
        description: 'Read the Open Agency handbook and FAQ',
      },
    ],
  },
  {
    title: 'Account',
    description: 'User menu destinations',
    items: [
      {
        name: 'Profile',
        path: '/profile',
        icon: CircleUserRound,
        description: 'Manage identity, session, and API tokens',
      },
      {
        name: 'Customize Observatory',
        path: '/observatory/builder',
        icon: SlidersHorizontal,
        description: 'Edit the Observatory layout',
      },
    ],
  },
];

function isNavItemActive(pathname: string, path: string) {
  return pathname === path || pathname.startsWith(`${path}/`);
}

function useVisibleNavSections() {
  const {
    preferences: { showDiagnostics },
  } = useAgencyUserPreferences();
  const physicalDevicesAvailabilityQuery = useQuery({
    queryKey: queryKeys.backendPhysicalDevicesAvailability(),
    queryFn: () => physicalDevicesApi.getAvailability(),
    staleTime: 60 * 1000,
    retry: 1,
  });
  const smartHomeAvailabilityQuery = useQuery({
    queryKey: queryKeys.backendSmartHomeAvailability(),
    queryFn: () => smartHomeApi.getAvailability(),
    staleTime: 60 * 1000,
    retry: 1,
  });
  const physicalDevicesAvailable = physicalDevicesAvailabilityQuery.data?.available === true;
  const smartHomeAvailable = smartHomeAvailabilityQuery.data?.available === true;
  const deviceOperationsAvailable = physicalDevicesAvailable || smartHomeAvailable;

  return useMemo(
    () =>
      navSections
        .map((section) => ({
          ...section,
          items: section.items.filter(
            (item) =>
              (!item.requiresDiagnosticsOptIn || showDiagnostics) &&
              (!item.requiresPhysicalDevices || physicalDevicesAvailable) &&
              (!item.requiresSmartHome || smartHomeAvailable) &&
              (!item.requiresDeviceOperations || deviceOperationsAvailable)
          ),
        }))
        .filter((section) => section.items.length > 0),
    [deviceOperationsAvailable, physicalDevicesAvailable, showDiagnostics, smartHomeAvailable]
  );
}

/** Longest match prevents a nested destination from marking its parent current too. */
function currentDestination(sections: NavSection[], pathname: string) {
  return sections
    .flatMap((section) => section.items)
    .filter((item) => isNavItemActive(pathname, item.path))
    .sort((left, right) => right.path.length - left.path.length)[0];
}

// Keep a tab-local destination only. Do not carry edit mode, form contents,
// arbitrary query data or a stale module grant into the new surface.
function returnPage(path: string, groups: NavSection[]) {
  if (!path.startsWith('/') || path.startsWith('//')) return;
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin) return;
  const item = currentDestination(navSections, url.pathname);
  if (!item || !groups.some((group) => group.items.includes(item))) return;
  const params = new URLSearchParams();
  for (const name of ['event', 'evidence', 'tab', 'task', 'workflowId', 'runId', 'run', 'focus']) {
    const value = url.searchParams.get(name);
    if (value) params.set(name, value);
  }
  return { label: item.name, href: url.pathname + (params.size ? '?' + params : '') };
}

type ShellProps = { children: React.ReactNode };

function AppShellChrome({ children }: ShellProps) {
  const pathname = usePathname();
  const getAssistantContextMetadata = useAssistantPageContextMetadata();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const [phone, setPhone] = useState<HTMLDivElement | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  // AppShellChrome is keyed by account. References never enter shared browser storage.
  const [source, setSource] = useState<ReturnType<typeof chatSource>>();
  const {
    isLoaded,
    preferences: {
      home: selectedHome,
      assistantLauncherMode,
      assistantLauncherIcon,
      sidebarCollapsed,
    },
    setHome,
  } = useAgencyUserPreferences();
  const [returnTo, setReturnTo] = useState<ReturnType<typeof returnPage>>();
  const [keepWindows, setKeepWindows] = useState(false);
  useEffect(() => {
    // A preference change in another tab must never close this tab's editors.
    function retainWindows(event: StorageEvent) {
      if (event.key !== null && event.key !== userPreferencesStorageKey) return;
      if (document.querySelector('iframe[data-voice-page]')) setKeepWindows(true);
    }
    window.addEventListener('storage', retainWindows, true);
    return () => window.removeEventListener('storage', retainWindows, true);
  }, []);
  const shownHome = keepWindows && pathname === '/assistant' ? 'voice' : selectedHome;
  const home = homeForMode(shownHome);
  const savedPath = homeForMode(selectedHome).path;
  const homeRoute = pathname === '/assistant' || pathname === '/workspace';
  // A camera focus, replay or explicit conversation link wins over the home cookie.
  const search = useSearchParams();
  const explicit = search.size > 0;
  const activePath = explicit ? pathname : home.path;
  const assistantHome = isLoaded && homeRoute && activePath === '/assistant';
  const workspaceHome = isLoaded && homeRoute && activePath === '/workspace';
  useEffect(() => {
    if (!isLoaded) return;
    if (homeRoute && pathname !== activePath) router.replace(activePath);
    const syncCookie = () => {
      if (!document.hidden)
        document.cookie =
          'agency.home=' + savedPath.slice(1) + '; Path=/; Max-Age=31536000; SameSite=Lax';
    };
    syncCookie();
    document.addEventListener('visibilitychange', syncCookie);
    return () => document.removeEventListener('visibilitychange', syncCookie);
  }, [isLoaded, homeRoute, savedPath, activePath, pathname, router]);
  // Availability, module grants and diagnostics opt-in apply equally in both homes.
  const groups = useVisibleNavSections();
  const destination = currentDestination(
    groups,
    pathname === '/behavior-profiles' ? '/models' : pathname
  );
  const current = workspaceHome
    ? '/workspace'
    : destination?.requiresPhysicalDevices || destination?.requiresSmartHome
      ? '/operations/devices'
      : destination?.path;
  const commandPaletteRoutes = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const showRecent = (path: string) => {
    const target = path.split(/[?#]/, 1)[0];
    const item = currentDestination(navSections, target);
    return (
      target === home.path ||
      (target !== '/assistant' && commandPaletteRoutes.some((route) => route.path === item?.path))
    );
  };
  const { data: session } = useSession();
  const user = session?.user;
  const { settings: voiceSettings } = useVoicePreferences(user?.id);
  const [voiceOwner, setVoiceOwner] = useState<string>();
  // Only restore wake-name standby on Workspace entry. Continuous listening
  // requires a gesture there. Keep the same session across in-app navigation.
  const resumeWake = workspaceHome && voiceSettings.enabled && !voiceSettings.always;
  // Switching homes is not consent to start continuous capture.
  const nextOwner =
    (assistantHome && !voiceSettings.always) || resumeWake || voiceOwner === user?.id
      ? user?.id
      : undefined;
  const [keepConversation, setKeepConversation] = useState(false);
  if (!keepConversation && (assistantHome || assistantOpen || workspaceHome))
    setKeepConversation(true);
  if (voiceOwner !== nextOwner) setVoiceOwner(nextOwner);
  if (assistantHome && assistantOpen) setAssistantOpen(false);
  const carryingVoice = Boolean(user?.id && user.id === voiceOwner);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed && (assistantHome || assistantOpen)) setDismissed(false);
  // A hidden launcher must not strand an active microphone without a stop control.
  const floating =
    !assistantHome &&
    (workspaceHome ||
      assistantOpen ||
      keepConversation ||
      (carryingVoice && voiceSettings.enabled) ||
      (!dismissed && assistantLauncherMode !== 'hidden'));
  useEffect(() => {
    const openAssistant = (event: Event) => {
      const selected = chatSource((event as CustomEvent).detail);
      if (selected) setSource(selected);
      setAssistantOpen(true);
    };
    window.addEventListener(assistantOpenEvent, openAssistant);
    return () => window.removeEventListener(assistantOpenEvent, openAssistant);
  }, []);

  useEffect(() => {
    // Match the navigation breakpoint so a hidden drawer cannot retain the modal lock.
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => {
      if (desktop.matches && !assistantHome) setMobileOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    closeOnDesktop();
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [assistantHome]);

  useEffect(() => {
    if (!destination || assistantHome) return;
    rememberWorkspaceItem({
      path: pathname,
      label: destination.name,
      description:
        pathname === destination.path ? destination.description : 'Open ' + destination.name,
    });
  }, [assistantHome, destination, pathname]);

  function changeMode(mode: Home) {
    const path = homeForMode(mode).path;
    if (pathname !== path && !confirmPageExit()) return;
    const frame =
      document.querySelector<HTMLIFrameElement>(
        'iframe[data-voice-page][data-assistant-focused=true]'
      ) ?? document.querySelector<HTMLIFrameElement>('iframe[data-voice-page]');
    const location = frame?.contentDocument?.location;
    if (frame || !homeRoute) {
      const route = frame
        ? location && location.origin === window.location.origin
          ? location.pathname + location.search
          : frame.dataset.voicePage
        : pathname + '?' + search;
      setReturnTo(returnPage(route ?? '', groups));
    }
    setKeepWindows(false);
    setMobileOpen(false);
    setHome(mode);
    // Non-home pages must stay put on hydration or another tab's preference update.
    if ((!homeRoute || explicit) && pathname !== path) router.push(path);
  }

  if (!isLoaded && homeRoute) return null;
  const resume = workspaceHome && returnTo && returnPage(returnTo.href, groups);
  // An explicit conversation or office link can show a different home from the saved one.
  const toVoice = workspaceHome || (!assistantHome && shownHome === 'workspace');
  const destinationLabel = toVoice ? 'Voice' : 'Workspace';
  const DestinationIcon = toVoice ? AudioLines : LayoutGrid;
  const homeSwitch = (
    <div className={workspaceStyles.homeSwitch}>
      <Button
        type="button"
        variant="ghost"
        aria-label={`Switch to ${destinationLabel}`}
        title={`Switch to ${destinationLabel}`}
        className="h-11 gap-2 rounded-full px-3 text-sm font-medium text-primary sm:px-4"
        onClick={() => changeMode(toVoice ? 'voice' : 'workspace')}
      >
        <DestinationIcon className="size-5" aria-hidden />
        {destinationLabel}
      </Button>
    </div>
  );
  const profile = (
    <div title={user?.name || 'Your profile'}>
      <UserAvatar />
    </div>
  );

  return (
    <div
      data-voice-home={assistantHome || undefined}
      data-workspace-home={workspaceHome || undefined}
      className="h-dvh overflow-hidden bg-(--agency-shell-bg) text-(--agency-shell-text)"
    >
      <a
        href="#main-content"
        className="fixed left-4 top-3 z-[70] -translate-y-20 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-lg transition-transform focus:translate-y-0 focus:outline-none focus:ring-2 focus:ring-ring motion-reduce:transition-none"
      >
        Skip to main content
      </a>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          hideCloseButton
          className="flex w-[min(90vw,21rem)] flex-col gap-0 bg-background p-0"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!assistantHome && window.matchMedia('(min-width: 1024px)').matches) {
              document.getElementById('main-content')?.focus();
            } else {
              mobileMenuRef.current?.focus();
            }
          }}
        >
          <div className="flex items-center justify-between border-b px-5 py-3">
            <SheetTitle aria-label="Open Agency navigation">
              <AgencyWordmark />
            </SheetTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close navigation menu"
              onClick={() => setMobileOpen(false)}
            >
              <X />
            </Button>
          </div>
          <SheetDescription className="sr-only">Workspace pages and preferences</SheetDescription>
          <WorkspaceNavigation
            mode={shownHome}
            groups={groups}
            current={current}
            onNavigate={() => setMobileOpen(false)}
          />
          <div className="border-t px-4 pt-3">
            <AppearancePicker />
          </div>
          <div className="flex shrink-0 items-center justify-end p-4">
            <div
              onClick={(event) => {
                if ((event.target as Element).closest('a')) setMobileOpen(false);
              }}
            >
              <UserAvatar rail alignEnd />
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <div
        className={cn('flex h-full min-w-0 flex-col', !assistantHome && workspaceStyles.shell)}
        data-compact={sidebarCollapsed || undefined}
      >
        {assistantHome ? (
          <header
            data-assistant-header=""
            className="flex shrink-0 items-center border-b bg-background"
          >
            <Button
              ref={mobileMenuRef}
              aria-label="Open navigation menu"
              variant="ghost"
              size="icon"
              onClick={() => setMobileOpen(true)}
            >
              <Menu />
            </Button>
            <Link href={home.path} className="voice-brand hidden sm:mr-4 sm:flex">
              <AgencyWordmark />
            </Link>
            {homeSwitch}
            {profile}
          </header>
        ) : (
          <WorkspaceChrome
            current={current}
            groups={groups}
            showRecent={showRecent}
            mode={shownHome}
            homeSwitch={homeSwitch}
            profile={profile}
            menuRef={mobileMenuRef}
            openMobile={() => setMobileOpen(true)}
          />
        )}
        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            'min-h-0 min-w-0 flex-1 overflow-y-auto outline-none',
            !assistantHome && workspaceStyles.canvas
          )}
        >
          <div
            className={
              assistantHome
                ? 'grid h-full min-h-full'
                : workspaceHome
                  ? 'h-full overflow-hidden'
                  : cn(workspaceStyles.content, workspaceStyles.feature)
            }
          >
            <OpenWorkspaceMenu.Provider value={() => setMobileOpen(true)}>
              {resume && (
                <aside
                  aria-label="Previous page"
                  className="absolute top-3 left-1/2 z-20 flex w-max max-w-[94%] -translate-x-1/2 items-center gap-2 rounded-xl border bg-popover px-3 py-2 text-popover-foreground shadow-md"
                >
                  <div>
                    <Link
                      href={resume.href}
                      prefetch={false}
                      className="text-sm font-medium underline underline-offset-4"
                      onClick={() => setReturnTo(undefined)}
                    >
                      Continue in {resume.label}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      Reopens saved data. Temporary filters and replay position may reset.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Dismiss return link"
                    onClick={() => setReturnTo(undefined)}
                  >
                    <X />
                  </Button>
                </aside>
              )}
              <OfficePhoneSlot.Provider value={setPhone}>
                {(!homeRoute || pathname === activePath) && children}
              </OfficePhoneSlot.Provider>
            </OpenWorkspaceMenu.Provider>
            {(assistantHome || floating) && (
              <ConversationWorkspace
                key={user?.id}
                voiceFirst
                voiceActivation={{
                  manualOnly: !carryingVoice,
                  enableVoice: () => setVoiceOwner(user?.id),
                }}
                voiceRoutes={commandPaletteRoutes}
                contextMetadata={floating ? getAssistantContextMetadata : undefined}
                chatSource={source}
                clearSource={() => setSource((current) => current === source ? undefined : current)}
                companion={
                  floating
                    ? {
                        workspace: true,
                        pinned: workspaceHome,
                        officePhone: workspaceHome ? phone : undefined,
                        placement: workspaceHome
                          ? 'floating'
                          : dismissed
                            ? 'hidden'
                            : assistantLauncherMode,
                        enableVoice: () => setVoiceOwner(user?.id),
                        icon: assistantLauncherIcon,
                        manualOnly: !carryingVoice,
                        expanded: assistantOpen,
                        setExpanded: setAssistantOpen,
                        dismiss: () => {
                          setAssistantOpen(false);
                          setVoiceOwner(undefined);
                          setDismissed(true);
                        },
                      }
                    : undefined
                }
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function AppShell({
  children,
  embedded = false,
}: ShellProps & { embedded?: boolean }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  // Docs share this layout to preserve the running assistant between routes.
  // The proxy also allows public handbook visits before initial setup.
  if (!session?.user && isNavItemActive(pathname, '/docs')) return children;

  return (
    <AssistantPageContextProvider>
      {embedded ? (
        <div
          className={cn(workspaceStyles.shell, 'h-dvh overflow-auto')}
          style={{ paddingLeft: 0 }}
        >
          <main id="main-content" className={cn(workspaceStyles.content, workspaceStyles.feature)}>
            {children}
          </main>
        </div>
      ) : (
        <AppShellChrome key={session?.user?.id}>{children}</AppShellChrome>
      )}
    </AssistantPageContextProvider>
  );
}
