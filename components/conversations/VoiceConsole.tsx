import { useMemo, useState, type ReactNode } from 'react';
import {
  recordedActivity,
  teamDestinations,
  VoiceConstellation,
  VoiceTeams,
} from './VoiceTeams';
import { logsApi } from '@/lib/api/backend/logs';
import { VoiceInsight } from './VoiceInsight';
import type { VoiceMeters } from './VoiceRing';
import type { VoiceSpeaker } from './voiceSpeaker';
import { voiceDestination, type InsightRequest } from './voiceWindowState';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, X } from 'lucide-react';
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

export function consoleRoutes(routes: VoiceRoute[]) {
  return [...primary, ...secondary].flatMap((path) => {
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
  const match =
    /^(?:please )?(open|show)(?: me)? (?:the )?(.+?)(?: page)?[.!?]*$/i.exec(
      text.trim()
    );
  if (!match) return;
  const route = routes.find(
    (item) => item.name.toLowerCase() === match[2].toLowerCase()
  );
  const open = match[1].toLowerCase() === 'open';
  if (route) return { route, open };
  // A workflow name can resolve to a page, never an execution. Avoid guessing
  // between two accessible workflows with the same name.
  if (!open || !routes.some((item) => item.path === '/workflows')) return;
  const matches = workflows.filter(
    (workflow) => workflow.name?.toLowerCase() === match[2].toLowerCase()
  );
  if (matches.length === 1 && !['', '.', '..'].includes(matches[0].id)) {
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

export type VoicePanel =
  | 'activity'
  | 'workflows'
  | (InsightRequest & { returnTo?: 'activity'; groupId?: string });
type Slot = ReactNode | ((speaker?: string, inOrbit?: boolean) => ReactNode);
function matchesName(a: string, b: string) {
  const normal = (text: string) =>
    text.trim().toLowerCase().replaceAll('’', "'");
  return normal(a) === normal(b);
}

export function VoiceConsole({
  panel,
  speaker,
  meters,
  answer,
  onInspect,
  onStop,
  onClosePanel,
  phase,
  links,
  routes,
  approvals,
  onOpenPage,
  ring,
  children,
  actions,
}: {
  panel?: VoicePanel;
  speaker?: VoiceSpeaker;
  meters?: VoiceMeters;
  answer?: string;
  onInspect?: (request?: VoicePanel) => void;
  onStop?: () => void;
  onClosePanel: () => void;
  phase: VoiceControlPhase;
  links: VoiceLink[];
  routes: VoiceRoute[];
  approvals: number;
  onOpenPage?: (route: VoiceRoute) => void;
  ring: Slot;
  children: Slot;
  actions?: ReactNode;
}) {
  const runs = useQuery({
    queryKey: [...queryKeys.backendAgentRuns(), 'voice-active'],
    queryFn: () => runsApi.listActiveRuns(),
    enabled: routes.some((route) => route.path === '/runs'),
    refetchInterval:
      panel === 'activity' ||
      typeof panel === 'object' ||
      links.some((link) => link.href.startsWith('/runs/'))
        ? 20000
        : false,
    staleTime: 12000,
    retry: false,
  });
  const workflows = useQuery({
    queryKey: queryKeys.backendWorkflowList(),
    queryFn: () => workflowsApi.listWorkflows(),
    enabled: routes.some((route) => route.path === '/workflows'),
    staleTime: 60000,
    retry: false,
  });
  // Disabled queries can still hold cached data after a permission change.
  const availableRuns = runs.isEnabled && !runs.isError ? runs.data : undefined;
  const availableWorkflows =
    workflows.isEnabled && !workflows.isError
      ? workflows.data?.items
      : undefined;
  const activeRuns = availableRuns ?? [];
  const names = new Map(availableWorkflows?.map((w) => [w.id, w.name]));
  const groups = useMemo(
    () => teamDestinations(availableWorkflows, availableRuns),
    [availableWorkflows, availableRuns]
  );
  const results = links.filter((link) => voiceDestination(routes, link.href));
  const insight = typeof panel === 'object' ? panel : undefined;
  const preview = typeof panel === 'object' ? panel.returnTo : panel;
  // Never match speech by name. An explicit run or workflow scope must agree
  // even if the same agent belongs to multiple teams.
  const speakerGroups = speaker
    ? groups.filter(
        (group) =>
          group.ids.includes(speaker.id) &&
          (!speaker.workflowId || group.id === speaker.workflowId) &&
          (!speaker.runId || group.runs.some((r) => r.id === speaker.runId))
      )
    : [];
  const context =
    phase === 'speaking' || phase === 'listening' || insight
      ? groups.flatMap((group) => {
          const linkedRuns = group.runs.filter((run) =>
            results.some(
              (item) => item.href === '/runs/' + encodeURIComponent(run.id)
            )
          );
          if (linkedRuns.length) return [{ ...group, runs: linkedRuns }];
          return results.some(
            (item) => item.href === '/workflows/' + encodeURIComponent(group.id)
          )
            ? [{ ...group, runs: [] }]
            : [];
        })
      : [];
  const inferred =
    phase === 'speaking' &&
    !context.length &&
    !links.length &&
    speakerGroups.length === 1
      ? speakerGroups
      : context;
  const candidates =
    insight?.kind === 'agent'
      ? groups.filter((group) =>
          group.members.some((name) => matchesName(name, insight.name))
        )
      : groups;
  const inspectingTeam = insight && insight.kind !== 'result';
  const teams = inspectingTeam
    ? candidates
    : preview === 'activity'
      ? groups
      : preview
        ? []
        : inferred;
  const [selection, setSelection] = useState<{
    id: string;
    panel?: VoicePanel;
  }>();
  // A panel choice belongs to that preview. New turns must not inherit it.
  const selectionScope = preview ?? insight;
  const selected =
    selection?.panel === selectionScope
      ? teams.find((group) => group.id === selection?.id)
      : undefined;
  const activeTeams = teams.filter((group) => group.runs.length);
  const focus =
    teams.find((group) => group.id === insight?.groupId) ??
    selected ??
    (context.length === 1 && teams.some((group) => group.id === context[0].id)
      ? context[0]
      : activeTeams.length === 1 && insight?.kind !== 'agent'
        ? activeTeams[0]
        : teams.length === 1
          ? teams[0]
          : undefined);
  const member =
    speaker && focus && speakerGroups.some((group) => group.id === focus.id)
      ? focus.ids.indexOf(speaker.id)
      : -1;
  const uniqueMember =
    member >= 0 &&
    focus &&
    speaker &&
    member === focus.ids.lastIndexOf(speaker.id);
  const speakerName = uniqueMember
    ? focus.members[member]
    : (speaker?.name ?? (speaker ? 'Agent' : undefined));
  const speaking = phase === 'speaking' && uniqueMember ? member : undefined;
  // Read at most one timeline, and only for an unambiguous permitted run.
  const run = focus?.runs.length === 1 ? focus.runs[0] : undefined;
  const id = run?.id ?? '';
  const trace = useQuery({
    queryKey: queryKeys.backendRunTimeline(id),
    queryFn: () => logsApi.getRunTimeline(id),
    enabled: !!id,
    staleTime: 10000,
    refetchInterval: id ? 10000 : false,
    retry: false,
  });
  const events =
    focus &&
    run &&
    !trace.isError &&
    trace.data?.execution?.id === id &&
    trace.data.execution.workflow_id === focus.id &&
    trace.data.execution.status === run.status
      ? (trace.data.events ?? [])
      : undefined;
  const activity =
    focus && run && events ? recordedActivity(focus, run, events) : {};
  const agents =
    insight?.kind === 'agent'
      ? focus?.members.flatMap((name, i) =>
          matchesName(name, insight.name) ? [i] : []
        )
      : undefined;
  const close = () => {
    setSelection(undefined);
    onClosePanel();
  };
  const roster = teams.length > 0 && (
    <VoiceTeams
      groups={teams}
      focus={focus}
      onSelect={(id) => setSelection({ id, panel: selectionScope })}
    />
  );
  const canRun = routes.some((route) => route.path === '/runs');
  const canBrowse = routes.some((route) => route.path === '/workflows');
  const waiting = activeRuns.filter(
    (run) => run.status === 'waiting_for_approval'
  ).length;
  return (
    <div
      className={styles.console}
      data-inspecting={!!insight || undefined}
      onClickCapture={(event) => {
        if (
          !onOpenPage ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const link = (event.target as Element).closest('a');
        const path = link?.getAttribute('href');
        if (!link || !path || !path.startsWith('/')) return;
        const parent = voiceDestination(routes, path);
        if (!parent) return;
        event.preventDefault();
        onOpenPage(
          path === parent.path
            ? parent
            : { ...parent, path, name: link.textContent?.trim() || parent.name }
        );
        close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && panel && !insight) close();
      }}
    >
      <div className={styles.core} data-team={!!focus || undefined}>
        <div className={styles.beacon}>
          {typeof ring === 'function'
            ? ring(speakerName, speaking !== undefined)
            : ring}
        </div>
        {focus && (
          <VoiceConstellation
            key={JSON.stringify([focus.id, id])}
            group={focus}
            meters={meters}
            speaking={speaking}
            onInspect={
              onInspect &&
              ((request) =>
                onInspect({
                  ...request,
                  groupId: focus.id,
                  returnTo: preview === 'activity' ? 'activity' : undefined,
                }))
            }
            {...activity}
          />
        )}
      </div>
      <div className={styles.words}>
        {typeof children === 'function' ? children(speakerName) : children}
      </div>
      {approvals > 0 && (
        <a href="#voice-approvals" className={styles.review}>
          Review {approvals} pending {approvals === 1 ? 'request' : 'requests'}
        </a>
      )}
      {actions}
      {insight && (
        <VoiceInsight
          request={insight}
          group={focus}
          run={run}
          events={events}
          loading={runs.isLoading || workflows.isLoading || trace.isLoading}
          agent={agents?.length === 1 ? agents[0] : undefined}
          activity={activity}
          answer={answer}
          links={results}
          speaker={phase === 'speaking' ? speakerName : undefined}
          onClose={() => (onInspect ? onInspect(insight.returnTo) : close())}
          onStop={onStop}
        >
          {!focus && teams.length > 1 && roster}
        </VoiceInsight>
      )}
      {preview ? (
        <section aria-label="Voice preview" className={styles.preview}>
          <div className={styles.heading}>
            <h2>
              {preview === 'workflows' ? 'Workflows' : 'Current activity'}
            </h2>
            <button type="button" aria-label="Close preview" onClick={close}>
              <X size={18} />
            </button>
          </div>
          {roster}
          {preview === 'activity' && canRun && (
            <>
              <Link href="/runs">
                Activity{' '}
                <span>
                  {availableRuns
                    ? `${activeRuns.length - waiting} active · ${waiting} awaiting approval`
                    : runs.isError
                      ? 'Unavailable'
                      : 'Loading…'}
                </span>
              </Link>
              {activeRuns
                .filter(
                  (run) => !teams.some((group) => group.id === run.workflowId)
                )
                .slice(0, 3)
                .map((run) => (
                  <Link
                    key={run.id}
                    href={'/runs/' + encodeURIComponent(run.id)}
                  >
                    {names.get(run.workflowId ?? '') ||
                      run.workflowId ||
                      run.id}
                    <small>{run.status.replaceAll('_', ' ')}</small>
                  </Link>
                ))}
            </>
          )}
          {preview === 'workflows' &&
            canBrowse &&
            availableWorkflows?.slice(0, 4).map((w) => (
              <Link key={w.id} href={'/workflows/' + encodeURIComponent(w.id)}>
                {w.name}
              </Link>
            ))}
          {canBrowse && (
            <Link href="/workflows">
              Open Workflows <ArrowUpRight size={16} />
            </Link>
          )}
        </section>
      ) : (
        <>
          {roster}
          {results
            .filter(
              (item) =>
                !teams.some(
                  (group) =>
                    group.runs.some(
                      (run) =>
                        item.href === '/runs/' + encodeURIComponent(run.id)
                    ) ||
                    (!group.runs.length &&
                      item.href ===
                        '/workflows/' + encodeURIComponent(group.id))
                )
            )
            .map((link) => (
              <Link key={link.href} className={styles.result} href={link.href}>
                {link.title} <ArrowUpRight size={15} />
              </Link>
            ))}
        </>
      )}
    </div>
  );
}
