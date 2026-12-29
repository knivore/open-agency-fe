'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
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
import { physicalDevicesApi } from '@/lib/api/backend/physicalDevices';
import { smartHomeApi } from '@/lib/api/backend/smartHome';
import { useAgencyUserPreferences, type InterfaceMode } from '@/lib/userPreferences';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { cn } from '@/lib/utils';

import {
  OpenWorkspaceMenu,
  OfficePhoneSlot,
  WorkspaceChrome,
  homeForMode,
  WorkspaceNavigation,
  workspaceSections,
} from '@/components/workspace/WorkspaceChrome';
import CommandPalette from './CommandPalette';
import workspaceStyles from '@/components/workspace/workspace.module.css';
import { InterfaceModeMenu } from './InterfaceModeMenu';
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

function useVisibleNavSections(enabled: boolean) {
  const {
    preferences: { showDiagnostics },
  } = useAgencyUserPreferences();
  const physicalDevicesAvailabilityQuery = useQuery({
    queryKey: queryKeys.backendPhysicalDevicesAvailability(),
    queryFn: () => physicalDevicesApi.getAvailability(),
    staleTime: 60 * 1000,
    retry: 1,
    enabled,
  });
  const smartHomeAvailabilityQuery = useQuery({
    queryKey: queryKeys.backendSmartHomeAvailability(),
    queryFn: () => smartHomeApi.getAvailability(),
    staleTime: 60 * 1000,
    retry: 1,
    enabled,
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

type ShellProps = { children: React.ReactNode };

function AppShellChrome({ children }: ShellProps) {
  const pathname = usePathname();
  const getAssistantContextMetadata = useAssistantPageContextMetadata();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const [phone, setPhone] = useState<HTMLDivElement | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const {
    isLoaded,
    preferences: { interfaceMode, assistantLauncherMode, assistantLauncherIcon, sidebarCollapsed },
    setInterfaceMode,
  } = useAgencyUserPreferences();
  const home = homeForMode(interfaceMode);
  const homeRoute = pathname === '/assistant' || pathname === '/workspace';
  // Resolve the saved mode first so a stale home cookie cannot apply
  // Voice's startup behavior to an Advanced workspace.
  const assistantHome = isLoaded && homeRoute && home.path === '/assistant';
  const workspaceHome = isLoaded && homeRoute && home.path === '/workspace';
  useEffect(() => {
    if (!isLoaded) return;
    if (homeRoute && pathname !== home.path) router.replace(home.path);
    if (document.hidden) return;
    document.cookie =
      'agency.home=' + home.path.slice(1) + '; Path=/; Max-Age=31536000; SameSite=Lax';
  }, [isLoaded, homeRoute, home.path, pathname, router]);
  const available = useVisibleNavSections(interfaceMode !== 'basic');
  const groups = useMemo(
    () => workspaceSections(available, interfaceMode),
    [available, interfaceMode]
  );
  const destination = currentDestination(
    available,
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
  const nextOwner = assistantHome || resumeWake || voiceOwner === user?.id ? user?.id : undefined;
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
      (carryingVoice && voiceSettings.enabled) ||
      (!dismissed && assistantLauncherMode !== 'hidden'));
  useEffect(() => {
    const openAssistant = () => setAssistantOpen(true);
    window.addEventListener(assistantOpenEvent, openAssistant);
    return () => window.removeEventListener(assistantOpenEvent, openAssistant);
  }, []);

  useEffect(() => {
    // Match the navigation breakpoint so a hidden drawer cannot retain the modal lock.
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => {
      if (desktop.matches && !assistantHome && !workspaceHome) setMobileOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    closeOnDesktop();
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [assistantHome, workspaceHome]);

  useEffect(() => {
    if (!destination || assistantHome) return;
    rememberWorkspaceItem({
      path: pathname,
      label: destination.name,
      description:
        pathname === destination.path ? destination.description : 'Open ' + destination.name,
    });
  }, [assistantHome, destination, pathname]);

  function changeMode(mode: InterfaceMode) {
    setMobileOpen(false);
    setInterfaceMode(mode);
  }

  if (!isLoaded && homeRoute) return null;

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
            if (
              !assistantHome &&
              !workspaceHome &&
              window.matchMedia('(min-width: 1024px)').matches
            ) {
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
          {workspaceHome && (
            <div
              className="flex flex-wrap items-center gap-3 px-4"
              onClick={(event) => {
                if ((event.target as Element).closest('a')) setMobileOpen(false);
              }}
            >
              <CommandPalette workspace routes={commandPaletteRoutes} showRecent={showRecent} />
            </div>
          )}
          <WorkspaceNavigation
            mode={interfaceMode}
            groups={groups}
            current={current}
            onNavigate={() => setMobileOpen(false)}
          />
          <div className="border-t px-4 pt-3">
            <AppearancePicker />
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 p-4">
            <InterfaceModeMenu mode={interfaceMode} onChange={changeMode} />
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
        className={cn(
          'flex h-full min-w-0 flex-col',
          !assistantHome && !workspaceHome && workspaceStyles.shell
        )}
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
            <Link href={home.path} className="voice-brand mr-auto flex">
              <AgencyWordmark />
            </Link>
            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden sm:block">
                <InterfaceModeMenu mode={interfaceMode} onChange={changeMode} />
              </div>
              <div title={user?.name || 'Your profile'}>
                <UserAvatar />
              </div>
            </div>
          </header>
        ) : workspaceHome ? (
          <div className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:z-40 focus-within:bg-background">
            <button type="button" ref={mobileMenuRef} onClick={() => setMobileOpen(true)}>
              Open navigation menu
            </button>
            {!mobileOpen && (
              <CommandPalette workspace routes={commandPaletteRoutes} showRecent={showRecent} />
            )}
          </div>
        ) : (
          <WorkspaceChrome
            current={current}
            groups={groups}
            showRecent={showRecent}
            mode={interfaceMode}
            onChange={changeMode}
            menuRef={mobileMenuRef}
            openMobile={() => setMobileOpen(true)}
          />
        )}
        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            'min-h-0 min-w-0 flex-1 overflow-y-auto outline-none',
            !assistantHome && !workspaceHome && workspaceStyles.canvas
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
              <OfficePhoneSlot.Provider value={setPhone}>
                {(!homeRoute || pathname === home.path) && children}
              </OfficePhoneSlot.Provider>
            </OpenWorkspaceMenu.Provider>
            {(assistantHome || floating) && (
              <ConversationWorkspace
                key={user?.id}
                interfaceMode={interfaceMode}
                voiceFirst
                voiceRoutes={commandPaletteRoutes}
                contextMetadata={floating ? getAssistantContextMetadata : undefined}
                companion={
                  floating
                    ? {
                        workspace: true,
                        pinned: workspaceHome,
                        officePhone: workspaceHome ? phone : undefined,
                        placement: workspaceHome ? 'floating' : assistantLauncherMode,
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
        <AppShellChrome>{children}</AppShellChrome>
      )}
    </AssistantPageContextProvider>
  );
}
