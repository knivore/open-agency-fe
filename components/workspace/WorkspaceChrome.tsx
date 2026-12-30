import { AgencyWordmark } from '@/components/app-shell/PublicBrand';
import { createContext, useEffect, useRef, useState, type Ref } from 'react';
import Link from 'next/link';
import { AudioLines, Bell, Menu, PanelLeftClose, PanelLeftOpen, Telescope } from 'lucide-react';
import CommandPalette, { type CommandPaletteRoute } from '@/components/app-shell/CommandPalette';
import { InterfaceModeMenu } from '@/components/app-shell/InterfaceModeMenu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/library/shadcn/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from '@/components/library/shadcn/tooltip';
import UserAvatar from '@/components/navbar/UserAvatar';
import { useAgencyUserPreferences, type InterfaceMode } from '@/lib/userPreferences';
import { monitorPath } from './dashboard';
import { useReviews } from './useDashboard';
import styles from './workspace.module.css';

// The directory uses the shell's existing permission-filtered navigation drawer.
export const OfficePhoneSlot = createContext<Ref<HTMLDivElement>>(null);
export const OpenWorkspaceMenu = createContext<() => void>(() => {});

export type WorkspaceSection = { title: string; items: CommandPaletteRoute[] };

const workspaceHome = {
  name: 'Observatory',
  path: '/workspace',
  icon: Telescope,
  description: 'Live workspace, agents, runs and approvals',
};
const voiceHome = {
  name: 'Voice',
  path: '/assistant',
  icon: AudioLines,
  description: 'Talk to your main agent',
};

export function homeForMode(mode: InterfaceMode) {
  return mode === 'advanced' ? workspaceHome : voiceHome;
}

const shortcuts = ['/workflows', '/agents', '/runs', '/goals', '/memory-graph', '/integrations'];
const everyday = ['/workflows', '/runs', monitorPath, '/profile', '/module-manager', '/docs'];
const productivity = [
  ...everyday,
  '/agents',
  '/goals',
  '/integrations',
  '/integrations/smart-home',
  '/operations/devices',
  '/persona',
];

// Start from AppShell's availability-filtered routes. Changing complexity only
// changes discovery and can never grant a device or diagnostics capability.
export function workspaceSections(sections: WorkspaceSection[], mode: InterfaceMode) {
  const paths = mode === 'basic' ? everyday : productivity;
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => mode === 'advanced' || paths.includes(item.path)),
    }))
    .filter((group) => group.items.length);
}

function Notifications({ home }: { home: boolean }) {
  const [open, setOpen] = useState(false);
  const query = useReviews(home || open);
  const pending = query.data?.pending_approvals;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className={styles.bell}
          aria-label="Notifications"
          data-pending={!!pending?.length || undefined}
        >
          <Bell />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="space-y-3 text-sm">
        <strong>Approvals</strong>
        {pending?.length ? (
          pending.slice(0, 3).map((item) => (
            <p key={item.id} className="line-clamp-3 break-words">
              {item.summary}
            </p>
          ))
        ) : (
          <p>
            {query.isError
              ? 'Approvals unavailable'
              : pending
                ? 'No pending approvals'
                : 'Checking approvals…'}
          </p>
        )}
        <Link
          onClick={() => setOpen(false)}
          className="block font-medium underline"
          href={monitorPath}
        >
          Open monitor
        </Link>
      </PopoverContent>
    </Popover>
  );
}

function NavLink({
  item,
  current,
  onNavigate,
  compact,
}: {
  item: CommandPaletteRoute;
  current?: string;
  onNavigate?: () => void;
  compact?: boolean;
}) {
  const Icon = item.icon;
  const link = (
    <Link
      href={item.path}
      onClick={onNavigate}
      aria-label={item.name}
      aria-current={current === item.path ? 'page' : undefined}
      className={styles.navLink}
    >
      <Icon aria-hidden="true" className="shrink-0" />
      {!compact && <span>{item.name}</span>}
    </Link>
  );
  return compact ? (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.name}</TooltipContent>
    </Tooltip>
  ) : (
    link
  );
}

export function WorkspaceNavigation({
  mode,
  groups,
  current,
  onNavigate,
  compact = false,
}: {
  mode: InterfaceMode;
  groups: WorkspaceSection[];
  current?: string;
  onNavigate?: () => void;
  compact?: boolean;
}) {
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    // A deep link can select a destination below the fold. Scroll only this list.
    const nav = navigation.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !link) return;
    const reveal = () => {
      const bounds = nav.getBoundingClientRect();
      const selected = link.getBoundingClientRect();
      if (selected.top < bounds.top) nav.scrollTop += selected.top - bounds.top - 8;
      if (selected.bottom > bounds.bottom) nav.scrollTop += selected.bottom - bounds.bottom + 8;
    };
    reveal();
    // Returning from the mobile drawer can make a previously hidden rail visible.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [current, compact, groups]);
  // Device setup lives under Devices and account pages
  // under the avatar. Keep all of them discoverable by search and speech.
  const sections = groups
    .filter((group) => group.title !== 'Account')
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !['/integrations/smart-home', '/operations/physical-devices'].includes(item.path)
      ),
    }));
  const routes = sections.flatMap((group) => group.items);
  const pinned = shortcuts
    .map((path) => routes.find((item) => item.path === path))
    .filter((item): item is CommandPaletteRoute => !!item);
  // Keep a deep-linked destination visible even when it is outside the pinned set.
  const active = routes.find((item) => item.path === current);
  if (active && !pinned.includes(active)) pinned.push(active);
  return (
    <TooltipProvider delayDuration={150}>
      <nav
        ref={navigation}
        className={compact ? styles.pinned : styles.groups}
        aria-label={compact ? 'Workspace shortcuts' : 'Workspace navigation'}
      >
        <NavLink
          item={homeForMode(mode)}
          current={current}
          compact={compact}
          onNavigate={onNavigate}
        />
        {compact
          ? pinned.map((item) => <NavLink key={item.path} item={item} current={current} compact />)
          : sections.map((group) => (
              <section key={group.title} aria-label={group.title + ' destinations'}>
                <h2>{group.title}</h2>
                {group.items.map((item) => (
                  <NavLink key={item.path} item={item} current={current} onNavigate={onNavigate} />
                ))}
              </section>
            ))}
      </nav>
    </TooltipProvider>
  );
}

export function WorkspaceChrome({
  showRecent,
  groups,
  current,
  mode,
  onChange,
  menuRef,
  openMobile,
}: {
  showRecent: (path: string) => boolean;
  groups: WorkspaceSection[];
  current?: string;
  mode: InterfaceMode;
  onChange: (mode: InterfaceMode) => void;
  menuRef: Ref<HTMLButtonElement>;
  openMobile: () => void;
}) {
  const {
    preferences: { sidebarCollapsed },
    setSidebarCollapsed,
  } = useAgencyUserPreferences();
  const compact = Boolean(sidebarCollapsed);
  const expandLabel = compact ? 'Expand sidebar' : 'Collapse sidebar';
  const Toggle = compact ? PanelLeftOpen : PanelLeftClose;
  const home = homeForMode(mode);
  const routes = [home, ...groups.flatMap((group) => group.items)];
  return (
    <>
      <aside className={styles.rail} aria-label="Workspace sidebar" data-compact={compact}>
        <div className={styles.railHead}>
          {!compact && (
            <Link className={styles.brand} href={home.path}>
              <AgencyWordmark />
            </Link>
          )}
          <button
            aria-expanded={!compact}
            aria-label={expandLabel}
            title={expandLabel}
            onClick={() => setSidebarCollapsed(!compact)}
          >
            <Toggle />
          </button>
        </div>
        <WorkspaceNavigation mode={mode} groups={groups} current={current} compact={compact} />
        <div className={styles.railFoot}>
          {!compact && <InterfaceModeMenu mode={mode} onChange={onChange} />}
          <div className={styles.avatar}>
            <UserAvatar rail />
          </div>
        </div>
      </aside>
      <header className={styles.top}>
        <button
          ref={menuRef}
          className={styles.mobile}
          aria-label="Open navigation menu"
          onClick={openMobile}
        >
          <Menu />
        </button>
        {compact && (
          <Link className={styles.brand} href={home.path}>
            <AgencyWordmark />
          </Link>
        )}
        <div className={styles.search}>
          <CommandPalette workspace routes={routes} showRecent={showRecent} />
        </div>
        <Notifications home={current === '/workspace'} />
      </header>
    </>
  );
}
