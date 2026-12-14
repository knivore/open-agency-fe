import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import Link from 'next/link';
import { Bell, House, Menu, PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react';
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

export type WorkspaceSection = { title: string; items: CommandPaletteRoute[] };

const home = {
  name: 'Workspace home',
  path: '/workspace',
  icon: House,
  description: 'Overview, runs and reviews',
};
const shortcuts = ['/workflows', '/agents', '/runs', '/goals', '/memory-graph', '/integrations'];
const everyday = ['/coding', '/workflows', '/runs', monitorPath, '/profile', '/help/faq', '/assistant'];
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
  groups,
  current,
  onNavigate,
  compact = false,
}: {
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
  const routes = groups.flatMap((group) => group.items);
  const pinned = shortcuts
    .map((path) => routes.find((item) => item.path === path))
    .filter((item): item is CommandPaletteRoute => !!item);
  // Keep a deep-linked destination visible even when it is outside the pinned set.
  const active = routes.find((item) => item.path === current);
  if (active && !pinned.includes(active) && active.path !== '/assistant') pinned.push(active);
  return (
    <TooltipProvider delayDuration={150}>
      <nav
        ref={navigation}
        className={compact ? styles.pinned : styles.groups}
        aria-label={compact ? 'Workspace shortcuts' : 'Workspace navigation'}
      >
        <NavLink item={home} current={current} compact={compact} onNavigate={onNavigate} />
        {compact
          ? pinned.map((item) => <NavLink key={item.path} item={item} current={current} compact />)
          : groups.map((group) => (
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
  theme,
  menuRef,
  openMobile,
}: {
  showRecent: (path: string) => boolean;
  groups: WorkspaceSection[];
  current?: string;
  mode: InterfaceMode;
  onChange: (mode: InterfaceMode) => void;
  theme: ReactNode;
  menuRef: Ref<HTMLButtonElement>;
  openMobile: () => void;
}) {
  const {
    preferences: { sidebarCollapsed },
    setSidebarCollapsed,
  } = useAgencyUserPreferences();
  const [settings, setSettings] = useState(false);
  const compact = Boolean(sidebarCollapsed);
  const expandLabel = compact ? 'Expand sidebar' : 'Collapse sidebar';
  const Toggle = compact ? PanelLeftOpen : PanelLeftClose;
  const routes = [home, ...groups.flatMap((group) => group.items)];
  return (
    <>
      <aside className={styles.rail} aria-label="Workspace sidebar" data-compact={compact}>
        <div className={styles.railHead}>
          {!compact && (
            <Link className={styles.brand} href="/workspace">
              Open Agency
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
        <WorkspaceNavigation groups={groups} current={current} compact={compact} />
        <div className={styles.railFoot}>
          <Popover open={settings} onOpenChange={setSettings}>
            <PopoverTrigger asChild>
              <button aria-label="Workspace settings" title="Workspace settings">
                <Settings />
                {!compact && <span>Settings</span>}
              </button>
            </PopoverTrigger>
            <PopoverContent side="top" align="start" className="grid w-72 gap-4">
              <h2 className="agency-display text-xl">Workspace settings</h2>
              <div className="flex items-center justify-between gap-2 text-sm">
                Interface <InterfaceModeMenu mode={mode} onChange={onChange} />
              </div>
              <div className="flex items-center justify-between text-sm">Appearance {theme}</div>
              <Link
                href="/profile"
                className="border-t pt-3 text-sm font-semibold text-primary hover:underline"
                onClick={() => setSettings(false)}
              >
                Profile and preferences
              </Link>
            </PopoverContent>
          </Popover>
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
          <Link className={styles.brand} href="/workspace">
            Open Agency
          </Link>
        )}
        <nav aria-label="Home view">
          <Link href="/workspace" aria-current="true">
            Workspace
          </Link>
          <Link href="/assistant">Assistant</Link>
        </nav>
        <div className={styles.search}>
          <CommandPalette workspace routes={routes} showRecent={showRecent} />
        </div>
        <Notifications home={current === '/workspace'} />
      </header>
    </>
  );
}
