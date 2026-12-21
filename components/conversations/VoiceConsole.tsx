import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  ChevronRight,
  History,
  Inbox,
  Layers,
  Activity,
  Sparkle,
  Puzzle,
  PanelRight,
  X,
} from 'lucide-react';
import { runsApi } from '@/lib/api/backend/runs';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { VoiceControlPhase, VoiceLink } from './VoiceHome';
import styles from './console.module.css';

export type VoiceRoute = { name: string; path: string; description: string };
const primary = [
  '/workflows',
  '/runs',
  '/operations/main-agent-monitor',
  '/operations/memory',
  '/integrations/smart-home',
];
const secondary = [
  '/agents',
  '/operators',
  '/goals',
  '/integrations',
  '/models',
  '/operations/devices',
  '/profile',
];
const titles: Record<string, string> = {
  '/runs': 'Activity',
  '/operations/main-agent-monitor': 'Approvals',
  '/operations/memory': 'Memory',
};

export function consoleRoutes(routes: VoiceRoute[], advanced: boolean) {
  return (advanced ? [...primary, ...secondary] : primary).flatMap((path) => {
    const route = routes.find((item) => item.path === path);
    return route ? [{ ...route, name: titles[path] ?? route.name }] : [];
  });
}

// Match only a fresh, explicit navigation request and a destination already
// available in this interface. A generated reply can never navigate the user.
export function spokenDestination(
  text: string,
  routes: VoiceRoute[],
  workflows: { id: string; name?: string | null }[] = []
) {
  const match = /^(?:please )?(open|show)(?: me)? (?:the )?(.+?)(?: page)?[.!?]*$/i.exec(
    text.trim()
  );
  if (!match) return;
  const route = routes.find((item) => item.name.toLowerCase() === match[2].toLowerCase());
  const open = match[1].toLowerCase() === 'open';
  if (route) return { route, open };
  // A workflow name can resolve to a page, never an execution. Avoid guessing
  // between two accessible workflows with the same name.
  if (!open || !routes.some((item) => item.path === '/workflows')) return;
  const matches = workflows.filter(
    (workflow) => workflow.name?.toLowerCase() === match[2].toLowerCase()
  );
  if (matches.length === 1) {
    return {
      route: {
        name: match[2],
        path: '/workflows/' + encodeURIComponent(matches[0].id),
        description: '',
      },
      open,
    };
  }
}

const shortcutIcons: Record<string, typeof Activity> = {
  '/workflows': Layers,
  '/runs': Activity,
  '/operations/main-agent-monitor': Inbox,
  '/agents': Sparkle,
  '/integrations': Puzzle,
};

export function VoiceConsole({
  advanced,
  agent,
  question,
  answer,
  phase,
  links,
  routes,
  approvals,
  onOpenPage,
  ring,
  children,
  transcriptOpen,
  onTranscript,
}: {
  advanced: boolean;
  agent: string;
  question?: string;
  answer?: string;
  phase: VoiceControlPhase;
  links: VoiceLink[];
  routes: VoiceRoute[];
  approvals: number;
  onOpenPage?: (route: VoiceRoute) => void;
  ring: ReactNode;
  children: ReactNode;
  transcriptOpen: boolean;
  onTranscript: () => void;
}) {
  const [contextOpen, setContextOpen] = useState(true);
  const [selected, setSelected] = useState<VoiceRoute>();
  const [dismissed, setDismissed] = useState<string>();

  const runs = useQuery({
    queryKey: [...queryKeys.backendAgentRuns(), 'voice-active'],
    queryFn: () => runsApi.listActiveRuns(),
    enabled: advanced || selected?.path === '/runs',
    refetchInterval: 20000,
    staleTime: 12000,
    retry: false,
  });
  const workflows = useQuery({
    queryKey: queryKeys.backendWorkflowList(),
    queryFn: () => workflowsApi.listWorkflows(),
    staleTime: 60000,
    retry: false,
  });
  const activeRuns = runs.data ?? [];
  const names = new Map(workflows.data?.items.map((w) => [w.id, w.name]));
  const menu = consoleRoutes(routes, advanced);
  const result = links.find((link) => link.href.startsWith('/'));
  const focusKey = result?.href;

  const focus = menu.find((route) => route.path === selected?.path);
  const showResult =
    !focus && result && dismissed !== focusKey && (phase === 'speaking' || phase === 'listening');
  const focusedPath = focus?.path ?? (showResult ? result.href : undefined);
  const close = () => {
    setSelected(undefined);

    setDismissed(focusKey);
  };
  const details =
    focus?.path === '/workflows'
      ? workflows.data?.items
          .slice(0, 3)
          .map((w) => ({ href: '/workflows/' + encodeURIComponent(w.id), title: w.name }))
      : focus?.path === '/runs'
        ? activeRuns.slice(0, 3).map((run) => ({
            href: '/runs/' + encodeURIComponent(run.id),
            title: names.get(run.workflowId ?? '') || run.workflowId || run.id,
          }))
        : undefined;
  const expanded = focus || showResult;
  return (
    <div
      className={styles.console}
      data-level={advanced ? 'advanced' : 'intermediate'}
      onClickCapture={(event) => {
        if (!onOpenPage || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const link = (event.target as Element).closest('a');
        const path = link?.getAttribute('href');
        if (!link || !path || !path.startsWith('/')) return;
        const parent = routes.find(route => route.path === path ||
          (['/runs', '/workflows'].includes(route.path) && path.startsWith(route.path + '/')));
        if (!parent) return;
        event.preventDefault();
        onOpenPage(path === parent.path ? parent : {...parent, path, name: link.textContent?.trim() || parent.name});
        close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && expanded) close();
      }}
    >
      <div className={styles.left}>
        <h2>Shortcuts</h2>
        <nav aria-label="Voice workspace" className={styles.menu}>
          {menu
            .filter((route) => shortcutIcons[route.path])
            .map((route) => {
              const Icon = shortcutIcons[route.path];
              return (
                <button
                  type="button"
                  key={route.path}
                  aria-expanded={focusedPath === route.path}
                  onClick={() => (focus?.path === route.path ? close() : setSelected(route))}
                >
                  <Icon size={18} aria-hidden />
                  {route.name}
                  {route.name === 'Approvals' && approvals > 0 && (
                    <span aria-hidden>{approvals}</span>
                  )}
                </button>
              );
            })}
        </nav>
      </div>
      <div className={styles.center}>
        <div className={styles.core}>
          {ring}
          {expanded && (
            <section aria-label="Voice preview" className={styles.preview}>
              <button type="button" aria-label="Close preview" onClick={close}>
                <X size={17} />
              </button>
              <small>{focus?.name || result?.label}</small>
              <strong>
                {focus
                  ? focus.path === '/runs' && runs.data
                    ? activeRuns.length + ' active runs'
                    : focus.path === '/workflows' && workflows.data
                      ? names.size + ' workflows'
                      : focus.path === '/operations/main-agent-monitor'
                        ? approvals + ' pending in this chat'
                        : focus.description
                  : result?.title}
              </strong>
              {details?.map((detail) => (
                <Link key={detail.href} href={detail.href}>
                  {detail.title}
                </Link>
              ))}
              <Link className={styles.go} href={focus?.path || result?.href || '/runs'}>
                Open {focus?.name || result?.label} <ArrowUpRight size={16} />
              </Link>
            </section>
          )}
        </div>
        <div className={styles.words}>{children}</div>
      </div>
      <div className={styles.right}>
        {advanced && (
          <button
            className={styles.toggle}
            type="button"
            aria-label={contextOpen ? 'Hide task panel' : 'Show task panel'}
            aria-expanded={contextOpen}
            onClick={() => setContextOpen(!contextOpen)}
          >
            <PanelRight size={18} />
          </button>
        )}
        {advanced && contextOpen ? (
          <section className={styles.activity}>
            <h2>Current activity</h2>
            {approvals > 0 && (
              <a href="#voice-approvals" className={styles.review}>
                Review {approvals} pending {approvals === 1 ? 'request' : 'requests'}{' '}
                <ChevronRight size={16} />
              </a>
            )}
            {links
              .filter((link) => link.href.startsWith('/'))
              .map((link) => (
                <Link key={link.href} href={link.href}>
                  {link.title}
                  <ArrowUpRight size={16} />
                </Link>
              ))}
            {menu.some((route) => route.path === '/runs') && (
              <>
                <Link href="/runs">
                  Active runs <b>{runs.data ? activeRuns.length : '—'}</b>
                </Link>
                {runs.isError && <p>Run history unavailable.</p>}
                {activeRuns.slice(0, 3).map((run) => (
                  <Link
                    className={styles.run}
                    href={'/runs/' + encodeURIComponent(run.id)}
                    key={run.id}
                  >
                    <span>{names.get(run.workflowId ?? '') || run.workflowId || run.id}</span>
                    <small>{run.status.replaceAll('_', ' ')}</small>
                  </Link>
                ))}
              </>
            )}
            {menu.some((route) => route.path === '/workflows') && (
              <Link href="/workflows">
                Workflows <b>{workflows.data?.items.length ?? '—'}</b>
              </Link>
            )}
          </section>
        ) : (
          !advanced && (
            <section className={styles.exchange}>
              <h2>Latest exchange</h2>
              {question && (
                <div>
                  <small>You</small>
                  <p>{question}</p>
                </div>
              )}
              {answer && (
                <div>
                  <small>{agent}</small>
                  <p>{answer}</p>
                </div>
              )}
              {!question && !answer && <p>Your conversation will appear here.</p>}
              {links.map((link) => (
                <Link key={link.href} href={link.href}>
                  {link.title}
                  <ArrowUpRight size={16} />
                </Link>
              ))}
            </section>
          )
        )}
        <button
          type="button"
          className={styles.transcript}
          aria-expanded={transcriptOpen}
          onClick={onTranscript}
        >
          <History size={16} />
          {transcriptOpen ? 'Close transcript' : 'Transcript'}
        </button>
      </div>
    </div>
  );
}
