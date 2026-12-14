'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Layers,
  Sparkle,
  Puzzle,
  BrainCircuit,
  BrainCog,
  Database,
  CircleHelp,
  CircleUserRound,
  Code2,
  LayoutDashboard,
  Menu,
  MessagesSquare,
  Moon,
  Plug,
  Radar,
  RadioTower,
  Router,
  SlidersHorizontal,
  Stethoscope,
  Sun,
  TabletSmartphone,
  Target,
  UserRoundCog,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';

import { useAgencyTheme } from '@/app/providers';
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
import { useAgencyUserPreferences } from '@/lib/userPreferences';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { cn } from '@/lib/utils';

import {
  WorkspaceChrome,
  WorkspaceNavigation,
  workspaceSections,
} from '@/components/workspace/WorkspaceChrome';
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
        name: 'Coding',
        path: '/coding',
        icon: Code2,
        description: 'Work on local repositories with the main agent',
      },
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
        name: 'Assistant',
        path: '/assistant',
        icon: MessagesSquare,
        description: 'Work with the Main Agent',
      },
      {
        name: 'Devices',
        path: '/operations/devices',
        icon: TabletSmartphone,
        description: 'Operate Smart Home and physical devices',
        requiresDeviceOperations: true,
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
        name: 'Memory Ops',
        path: '/operations/memory',
        icon: BrainCircuit,
        description: 'Inspect memory, provenance, and controls',
      },
    ],
  },
  {
    title: 'Workspace',
    description: 'Manage your workspace and find guidance',
    items: [
      {
        name: 'Profile',
        path: '/profile',
        icon: CircleUserRound,
        description: 'Manage identity, session, and API tokens',
      },
      {
        name: 'FAQ',
        path: '/help/faq',
        icon: CircleHelp,
        description: 'Find answers and setup guidance',
      },
      {
        name: 'Customize Observatory',
        path: '/observatory/builder',
        icon: SlidersHorizontal,
        description: 'Edit the Observatory layout',
      },
      {
        name: 'Runtime',
        path: '/runtime',
        icon: Router,
        description: 'Inspect runtime adapters',
      },
      {
        name: 'Behavior profiles',
        path: '/behavior-profiles',
        icon: UserRoundCog,
        description: 'Configure reusable model behavior',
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

function ThemeToggleButton() {
  const { theme, toggleTheme } = useAgencyTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className="group inline-flex h-9 items-center rounded-full border border-(--agency-control-border) bg-(--agency-control-bg) p-0.5 shadow-(--agency-outline-shadow) outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        className={cn(
          'inline-flex size-7 items-center justify-center rounded-full transition-colors',
          !isDark && 'bg-background text-primary shadow-sm'
        )}
      >
        <Sun className="size-4 stroke-[1.75]" />
      </span>
      <span
        className={cn(
          'inline-flex size-7 items-center justify-center rounded-full transition-colors',
          isDark && 'bg-accent text-foreground shadow-sm'
        )}
      >
        <Moon className="size-4 stroke-[1.75]" />
      </span>
    </button>
  );
}

type ShellProps = { children: React.ReactNode };

function AppShellChrome({ children }: ShellProps) {
  const pathname = usePathname();
  const getAssistantContextMetadata = useAssistantPageContextMetadata();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const {
    preferences: { interfaceMode, assistantLauncherMode, assistantLauncherIcon, sidebarCollapsed },
    setInterfaceMode,
  } = useAgencyUserPreferences();
  const advanced = interfaceMode === 'advanced';
  const assistantHome = pathname === '/assistant';
  const workspaceHome = pathname === '/workspace';
  useEffect(() => {
    // A restored background tab must not overwrite the last foreground view.
    if (document.hidden || (!workspaceHome && !assistantHome)) return;
    document.cookie =
      'agency.home=' +
      (workspaceHome ? 'workspace' : 'assistant') +
      '; Path=/; Max-Age=31536000; SameSite=Lax';
  }, [workspaceHome, assistantHome]);
  const [showChat, setShowChat] = useState(false);
  const voiceHome = assistantHome && !(advanced && showChat);
  const available = useVisibleNavSections(interfaceMode !== 'basic');
  const groups = useMemo(
    () => workspaceSections(available, interfaceMode),
    [available, interfaceMode]
  );
  const destination = currentDestination(available, pathname);
  const current = workspaceHome ? '/workspace' : destination?.path;
  const commandPaletteRoutes = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const { data: session } = useSession();
  const user = session?.user;
  const { settings: voiceSettings } = useVoicePreferences(user?.id);
  const [voiceOwner, setVoiceOwner] = useState<string>();
  // Only carry a session opened in Assistant or explicitly enabled in the dock. A direct link
  // to a workspace must never start the microphone on its own.
  const nextOwner = voiceHome ? user?.id : undefined;
  if ((assistantHome || user?.id !== voiceOwner) && voiceOwner !== nextOwner) {
    setVoiceOwner(nextOwner);
  }
  if (assistantHome && assistantOpen) setAssistantOpen(false);
  const carryingVoice = Boolean(user?.id && user.id === voiceOwner);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed && (assistantHome || assistantOpen)) setDismissed(false);
  // A hidden launcher must not strand an active microphone without a stop control.
  const floating =
    !assistantHome &&
    (assistantOpen ||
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
      if (desktop.matches && !assistantHome) setMobileOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    closeOnDesktop();
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [assistantHome]);

  useEffect(() => {
    if (!destination) return;
    rememberWorkspaceItem({
      path: pathname,
      label: destination.name,
      description:
        pathname === destination.path ? destination.description : 'Open ' + destination.name,
    });
  }, [destination, pathname]);

  return (
    <div
      data-voice-home={voiceHome || undefined}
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
            <SheetTitle>Open Agency navigation</SheetTitle>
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
            groups={groups}
            current={current}
            onNavigate={() => setMobileOpen(false)}
          />
          <div className="flex shrink-0 items-center justify-between gap-2 border-t p-4">
            <InterfaceModeMenu mode={interfaceMode} onChange={setInterfaceMode} />
            <ThemeToggleButton />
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
            className={cn(
              'flex min-h-16 shrink-0 items-center gap-3 px-4 sm:px-6 lg:px-8',
              advanced ? 'agency-masthead lg:min-h-[76px] lg:gap-7' : 'border-b bg-background'
            )}
          >
            {advanced && (
              <Button
                ref={mobileMenuRef}
                aria-label="Open navigation menu"
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(true)}
              >
                <Menu />
              </Button>
            )}
            <Link href="/assistant" className="voice-brand font-semibold">
              Open Agency
            </Link>
            <Link
              href="/workspace"
              aria-label="Workspace"
              title="Workspace"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-current/25 px-2 text-sm hover:bg-current/10 sm:px-3"
            >
              <LayoutDashboard size={18} />
              <span className="hidden md:inline">Workspace</span>
            </Link>
            {advanced && (
              <div className="voice-tabs" aria-label="Assistant view" role="group">
                {['Voice', 'Chat'].map((label, index) => (
                  <Button
                    key={label}
                    variant="ghost"
                    aria-pressed={index === Number(showChat)}
                    onClick={() => setShowChat(index === 1)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
              <InterfaceModeMenu
                mode={interfaceMode}
                onChange={(mode) => {
                  setShowChat(false);
                  setInterfaceMode(mode);
                }}
              />
              <div title={user?.name || 'Your profile'}>
                <UserAvatar />
              </div>
            </div>
          </header>
        ) : (
          <WorkspaceChrome
            current={current}
            groups={groups}
            showRecent={(path) => {
              const target = path.split(/[?#]/, 1)[0];
              const item = currentDestination(navSections, target);
              return (
                target === '/workspace' ||
                commandPaletteRoutes.some((route) => route.path === item?.path)
              );
            }}
            mode={interfaceMode}
            onChange={setInterfaceMode}
            theme={<ThemeToggleButton />}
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
              voiceHome
                ? 'grid min-h-full'
                : cn(workspaceStyles.content, !workspaceHome && workspaceStyles.feature)
            }
          >
            {children}
            {(assistantHome || floating) && (
              <ConversationWorkspace
                key={user?.id}
                interfaceMode={interfaceMode}
                voiceFirst={voiceHome || floating}
                voiceRoutes={commandPaletteRoutes}
                contextMetadata={floating ? getAssistantContextMetadata : undefined}
                companion={
                  floating
                    ? {
                        workspace: true,
                        placement: assistantLauncherMode,
                        icon: assistantLauncherIcon,
                        manualOnly: !carryingVoice,
                        onVoiceRequest: () => setVoiceOwner(user?.id),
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

export default function AppShell({ children }: ShellProps) {
  return (
    <AssistantPageContextProvider>
      <AppShellChrome>{children}</AppShellChrome>
    </AssistantPageContextProvider>
  );
}
