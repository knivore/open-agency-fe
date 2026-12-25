import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { agentsApi } from '@/lib/api/backend/agents';
import { mainAgentMonitorApi } from '@/lib/api/backend/workflows';
import { residentRoster, type Resident } from '../live/activity';
import { teamDemand } from '../generation/departmentPlan';

async function readOverrides(account: string, world: string, signal: AbortSignal) {
  const response = await fetch('/api/observatory/seating?' + new URLSearchParams({ world }), {
    headers: { 'X-Observatory-User': encodeURIComponent(account) },
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw Error('Cannot read department choices.');
  const { overrides }: { overrides: Resident[] } = await response.json();
  return overrides;
}

export function useBuildingTeams(world: string, enabled: boolean) {
  const { data: session, status } = useSession();
  const account = session?.user.id;
  const query = useQuery({
    queryKey: ['observatory', 'building-teams', account, world],
    enabled: enabled && !!account,
    retry: 1,
    refetchInterval: 15000,
    queryFn: async ({ signal }) => {
      if (!account) throw Error('Sign in to read the live roster.');
      // Keep all three reads together. Never size a building from a partial
      // catalog or perform the live seating POST while editing a draft.
      const [agents, monitor, overrides] = await Promise.all([
        agentsApi.listAgentCatalog(),
        mainAgentMonitorApi.getCommandCenter(),
        readOverrides(account, world, signal),
      ]);
      const { residents } = residentRoster(agents, monitor.active_profile);
      return teamDemand(residents, overrides);
    },
  });
  const unavailable = status === 'unauthenticated' || query.isError || query.isPaused;
  return {
    teams: unavailable ? undefined : query.data,
    unavailable,
    refresh: query.refetch,
    refreshing: query.isFetching,
  };
}
