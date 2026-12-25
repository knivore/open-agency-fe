'use client';

import { useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, Maximize, Minimize, PanelsTopLeft, Radio } from 'lucide-react';
import PageHeader from '@/components/app-shell/PageHeader';
import { AppInlineState } from '@/components/app-shell/AppState';
import { useWorkspaceActivity } from '@/components/workspace/useDashboard';
import { agentsApi } from '@/lib/api/backend/agents';
import { queryKeys } from '@/lib/react-query/queryKeys';

import { Button } from '@/components/library/shadcn/button';
import { useFloorFullscreen } from './useFloorFullscreen';
import { recentWork } from './history';
import { officeActivity } from './activity';
import styles from './live.module.css';

const OfficeFloor = dynamic(() => import('./OfficeFloor'), {
  ssr: false,
  loading: () => <AppInlineState variant="loading" title="Loading floor" />,
});

type Props = { activity: ReturnType<typeof useWorkspaceActivity>; expanded?: boolean };

export function LiveObservatory({ activity, expanded = false }: Props) {
  const { data: session } = useSession();
  const { panel, active: fullscreen, toggle, error: fullscreenError } = useFloorFullscreen();
  const screenLabel = fullscreen ? 'Exit fullscreen' : 'Enter fullscreen';
  const { workflows, active, reviews } = activity;
  const agents = useQuery({
    queryKey: [...queryKeys.backendAgentCatalog(), session?.user.id],
    queryFn: () => agentsApi.listAgentCatalog(),
    refetchInterval: 15000,
    staleTime: 5000,
    retry: 1,
  });
  const { events, delayed, executions, runs } = activity;
  const recent = useMemo(() => {
    if (!expanded) return [];
    // A short run can finish before the next history refresh. Include the
    // stream's terminal state until the server's run list has caught up.
    const snapshots = new Map(runs.data?.map((run) => [run.id, run]));
    for (const run of executions ?? []) snapshots.set(run.id, run);
    return recentWork([...snapshots.values()], workflows.data?.items ?? [], events);
  }, [expanded, runs.data, executions, workflows.data, events]);
  const queries = [agents, active, reviews, workflows];
  const error = queries.some((q) => q.isError || q.isPaused);
  const loading = queries.some((q) => q.isPending);
  const office = useMemo(
    () =>
      officeActivity(
        agents.data ?? [],
        workflows.data?.items ?? [],
        executions ?? [],
        reviews.data?.pending_approvals ?? [],
        events,
        reviews.data?.active_profile
      ),
    [agents.data, workflows.data, executions, reviews.data, events]
  );
  return (
    <div
      ref={panel}
      className={styles.panel}
      data-expanded={expanded || fullscreen || undefined}
      data-fullscreen={fullscreen || undefined}
    >
      <div className={styles.header}>
        {(!expanded || fullscreen) && (
          <h2>
            <Link href="/observatory">Observatory</Link>
          </h2>
        )}
        <span
          className={styles.signal}
          data-degraded={error || delayed || loading || undefined}
          role="status"
        >
          <Radio size={16} aria-hidden />
          {error
            ? 'Updates unavailable'
            : loading
              ? 'Connecting'
              : delayed
                ? 'Reconnecting'
                : 'Live'}
        </span>
        {!expanded && !fullscreen && (
          <Link
            className={styles.expand}
            href="/observatory"
            aria-label="Open full Observatory"
            title="Open full Observatory"
          >
            <ArrowUpRight size={18} />
          </Link>
        )}
        <Button
          className={styles.fullscreen}
          variant="outline"
          size="icon"
          title={screenLabel}
          aria-label={screenLabel}
          onClick={toggle}
        >
          {fullscreen ? <Minimize /> : <Maximize />}
        </Button>
      </div>
      {fullscreenError && <p role="status">Fullscreen is unavailable in this browser.</p>}
      {expanded && error && (
        <AppInlineState
          variant="error"
          title="Some activity may be out of date"
          actionLabel="Retry"
          onAction={() => queries.forEach((q) => void q.refetch())}
        />
      )}
      <OfficeFloor
        accountId={session?.user.id}
        office={office}
        recent={recent}
        expanded={expanded}
        fullscreen={fullscreen}
        rosterPending={agents.isLoading || reviews.isLoading}
        rosterReady={
          agents.isSuccess &&
          reviews.isSuccess &&
          !agents.isPlaceholderData &&
          !reviews.isPlaceholderData
        }
        loading={loading || error || delayed}
      />
    </div>
  );
}

export function ObservatoryPage() {
  const { data, status } = useSession();
  if (status === 'loading') return <AppInlineState variant="loading" title="Loading observatory" />;
  return <ExpandedOffice key={data?.user?.id} />;
}

function ExpandedOffice() {
  const activity = useWorkspaceActivity();
  return (
    <div className={styles.page}>
      <PageHeader
        title="Observatory"
        actions={
          <div className={styles.actions}>
            <Link className={styles.open} href="/workspace">
              <ArrowLeft size={16} /> My workspace
            </Link>
            <Link className={styles.build} href="/observatory/builder">
              <PanelsTopLeft size={16} /> Edit layout
            </Link>
          </div>
        }
      />
      <LiveObservatory activity={activity} expanded />
    </div>
  );
}
