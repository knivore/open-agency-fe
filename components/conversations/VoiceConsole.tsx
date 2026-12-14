import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronRight, X } from 'lucide-react';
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
  const match = /^(?:please )?(open|show)(?: me)? (?:the )?(.+?)(?: page)?[.!?]*$/i.exec(text.trim());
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

function LocalTime() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className={styles.time}>
      <time suppressHydrationWarning>
        {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </time>
      <span suppressHydrationWarning>
        {now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}
      </span>
    </div>
  );
}

export function VoiceConsole({
  advanced,
  agent,
  model,
  active,
  always,
  phase,
  links,
  routes,
  approvals,
  preview,
  ring,
  children,
  transcriptOpen,
  onTranscript,
}: {
  advanced: boolean;
  agent: string;
  model?: string | null;
  active: boolean;
  always: boolean;
  phase: VoiceControlPhase;
  links: VoiceLink[];
  routes: VoiceRoute[];
  approvals: number;
  preview?: VoiceRoute;
  ring: ReactNode;
  children: ReactNode;
  transcriptOpen: boolean;
  onTranscript: () => void;
}) {
  const [selected, setSelected] = useState(preview);
  const [previousPreview, setPreviousPreview] = useState(preview);
  if (preview !== previousPreview) {
    setPreviousPreview(preview);
    setSelected(preview);
  }
  const [dismissed, setDismissed] = useState<string>();

  const runs = useQuery({
    queryKey: [...queryKeys.backendAgentRuns(), 'voice-active'],
    queryFn: () => runsApi.listActiveRuns(),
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
      onKeyDown={(e) => {
        if (e.key === 'Escape' && expanded) close();
      }}
    >
      <div className={styles.left}>
        <div className={styles.system}>
          <h2>Voice system</h2>
          <dl>
            <dt>Input</dt>
            <dd>
              {phase === 'opening'
                ? 'Starting'
                : active
                  ? phase === 'standby'
                    ? 'Standby'
                    : 'Live'
                  : 'Off'}
            </dd>
            <dt>Wake word</dt>
            <dd title={agent}>{always ? 'Always listen' : 'Hey ' + agent}</dd>
            {advanced && model && (
              <>
                <dt>Model</dt>
                <dd title={model}>{model}</dd>
              </>
            )}
          </dl>
        </div>
        <nav aria-label="Voice workspace" className={styles.menu}>
          {menu.map((route) => (
            <div
              key={route.path}
              data-selected={
                focusedPath === route.path || focusedPath?.startsWith(route.path + '/') || undefined
              }
            >
              <button
                type="button"
                aria-expanded={focus?.path === route.path}
                onClick={() => {
                  if (focus?.path === route.path) close();
                  else {
                    setSelected(route);
                  }
                }}
              >
                {route.name}
              </button>
              <Link href={route.path} aria-label={'Open ' + route.name}>
                <ChevronRight size={16} />
              </Link>
            </div>
          ))}
        </nav>
      </div>
      <div className={styles.center}>
        <div className={styles.identity}>{agent}</div>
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
        <LocalTime />
        <section className={styles.activity}>
          <h2>Live activity</h2>
          <button
            type="button"
            onClick={() => {
              setSelected(menu.find((route) => route.path === '/runs'));
            }}
          >
            <span>Active runs</span>
            <b>{runs.data ? activeRuns.length : '—'}</b>
          </button>
          <Link href={approvals ? '#voice-approvals' : '/operations/main-agent-monitor'}>
            <span>Chat approvals</span>
            <b>{approvals}</b>
          </Link>
          {advanced && (
            <Link href="/workflows">
              <span>Workflows</span>
              <b>{workflows.data?.items.length ?? '—'}</b>
            </Link>
          )}
          {activeRuns.slice(0, advanced ? 4 : 2).map((run) => (
            <Link className={styles.run} href={'/runs/' + encodeURIComponent(run.id)} key={run.id}>
              <span>{names.get(run.workflowId ?? '') || run.workflowId || run.id}</span>
              <small>{run.status.replaceAll('_', ' ')}</small>
            </Link>
          ))}
          {links.map((link) => (
            <Link key={link.href} className={styles.run} href={link.href}>
              <span>{link.title}</span>
              <ArrowUpRight size={15} />
            </Link>
          ))}
        </section>
        <button
          type="button"
          className={styles.transcript}
          aria-expanded={transcriptOpen}
          onClick={onTranscript}
        >
          {transcriptOpen ? 'Close transcript' : 'Transcript'} <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
