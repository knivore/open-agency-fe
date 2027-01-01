import { useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { useExecutionFeed } from '@/modules/observatory/live/useExecutionFeed';
import { applyProgress } from '@/modules/observatory/live/activity';
import { useQuery } from '@tanstack/react-query';
import { runsApi } from '@/lib/api/backend/runs';
import { schedulesApi } from '@/lib/api/backend/schedules';
import { mainAgentMonitorApi, workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';

const refresh = { staleTime: 15000, refetchInterval: 30000, retry: 1 };

// These screens share account-specific cached data across compact and expanded views.
export function useReviews(enabled = true, live = false) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: [...queryKeys.backendMainAgentMonitor(), session?.user.id],
    queryFn: () => mainAgentMonitorApi.getCommandCenter(),
    enabled,
    ...refresh,
    refetchOnMount: live ? 'always' : true,
    refetchInterval: live ? 5000 : refresh.refetchInterval,
  });
}

export function useWorkspaceActivity(live = true) {
  const { data: session } = useSession();
  const account = session?.user.id;
  const workflows = useQuery({
    queryKey: [...queryKeys.backendWorkflowList(), account],
    queryFn: () => workflowsApi.listWorkflows(),
    ...refresh,
    refetchInterval: live ? 15000 : 60000,
  });
  const runs = useQuery({
    queryKey: [...queryKeys.backendActiveRunSessions(), account],
    queryFn: () => runsApi.listRuns(),
    ...refresh,
    refetchOnMount: live ? 'always' : true,
  });
  const active = useQuery({
    queryKey: [...queryKeys.backendAgentRuns(), 'voice-active', account],
    queryFn: () => runsApi.listActiveRuns(),
    ...refresh,
    refetchOnMount: live ? 'always' : true,
    refetchInterval: live ? 3000 : refresh.refetchInterval,
  });
  const reviews = useReviews(true, live);
  const { events, delayed } = useExecutionFeed(live ? (active.data ?? []) : []);
  const executions = useMemo(
    () => active.data && applyProgress(active.data, events),
    [active.data, events]
  );
  return { workflows, runs, reviews, active, executions, events, delayed };
}

export function useDashboard(live = false) {
  const { data: session } = useSession();
  const activity = useWorkspaceActivity(live);
  const schedules = useQuery({
    queryKey: queryKeys.backendDashboardSchedules(session?.user.id),
    queryFn: async () => (await schedulesApi.listSchedules()).items,
    ...refresh,
  });
  const { runs, active, executions } = activity;
  // The boards and open desks must agree when two polls straddle completion.
  const snapshots = useMemo(() => {
    const merged = active.dataUpdatedAt > runs.dataUpdatedAt
      ? [...(runs.data ?? []), ...(executions ?? [])]
      : [...(executions ?? []), ...(runs.data ?? [])];
    return new Map(merged.map((run) => [run.id, run]));
  }, [runs.data, runs.dataUpdatedAt, active.dataUpdatedAt, executions]);
  return { ...activity, schedules, snapshots };
}

export type Dashboard = ReturnType<typeof useDashboard>;
