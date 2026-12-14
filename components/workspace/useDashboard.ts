import { useQuery } from '@tanstack/react-query';
import { runsApi } from '@/lib/api/backend/runs';
import { schedulesApi } from '@/lib/api/backend/schedules';
import { mainAgentMonitorApi, workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';

const refresh = { staleTime: 15000, refetchInterval: 30000, retry: 1 };

export function useReviews(enabled = true) {
  return useQuery({
    queryKey: queryKeys.backendMainAgentMonitor(),
    queryFn: () => mainAgentMonitorApi.getCommandCenter(),
    enabled,
    ...refresh,
  });
}

export function useDashboard() {
  const workflows = useQuery({
    queryKey: queryKeys.backendWorkflowList(),
    queryFn: () => workflowsApi.listWorkflows(),
    ...refresh,
    refetchInterval: 60000,
  });
  const runs = useQuery({
    queryKey: queryKeys.backendAgentRuns(),
    queryFn: () => runsApi.listRuns(),
    ...refresh,
  });
  const active = useQuery({
    queryKey: [...queryKeys.backendAgentRuns(), 'voice-active'],
    queryFn: () => runsApi.listActiveRuns(),
    ...refresh,
  });
  const reviews = useReviews();
  const schedules = useQuery({
    queryKey: ['backendSchedules'],
    queryFn: async () => (await schedulesApi.listSchedules()).items,
    ...refresh,
  });
  return { workflows, runs, reviews, schedules, active };
}
