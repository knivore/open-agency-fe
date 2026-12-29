'use client';

import { useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { Maximize, Minimize } from 'lucide-react';
import displays from './OfficeDisplays.module.css';
import { AppInlineState } from '@/components/app-shell/AppState';
import type { Dashboard } from './OfficeStations';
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

type Props = { activity: Dashboard };

export function LiveObservatory({ activity }: Props) {
  const { data: session } = useSession();
  const {
    panel,
    active: fullscreen,
    toggle,
    error: fullscreenError,
  } = useFloorFullscreen();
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
    // A short run can finish before the next history refresh. Include the
    // stream's terminal state until the server's run list has caught up.
    const snapshots = new Map(runs.data?.map((run) => [run.id, run]));
    for (const run of executions ?? []) snapshots.set(run.id, run);
    return recentWork(
      [...snapshots.values()],
      workflows.data?.items ?? [],
      events
    );
  }, [runs.data, executions, workflows.data, events]);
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
  const tools = (
    <>
      <Button variant="outline" onClick={toggle}>
        {fullscreen ? <Minimize /> : <Maximize />}
        {screenLabel}
      </Button>
      {fullscreenError && <p role="status">Fullscreen unavailable</p>}
      {error && (
        <Button
          variant="outline"
          onClick={() => queries.forEach((q) => void q.refetch())}
        >
          Retry live feed
        </Button>
      )}
    </>
  );
  return (
    <div ref={panel} className={styles.panel + ' ' + displays.world}>
      <h1 className="sr-only">Workspace · Observatory</h1>
      <OfficeFloor
        accountId={session?.user.id}
        office={office}
        recent={recent}
        dashboard={activity}
        tools={tools}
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
