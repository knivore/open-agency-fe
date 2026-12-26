import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { agentsApi } from '@/lib/api/backend/agents';
import { mainAgentMonitorApi } from '@/lib/api/backend/workflows';
import { residentRoster, type Resident } from '../live/activity';
import type { Assignment } from '../live/organization';
import { teamDemand } from '../generation/departmentPlan';

async function readSeating(
  account: string,
  world: string,
  signal: AbortSignal,
  includeHomes: boolean
) {
  const response = await fetch(
    '/api/observatory/seating?' +
      new URLSearchParams(includeHomes ? { world, include: 'homes' } : { world }),
    {
      headers: { 'X-Observatory-User': encodeURIComponent(account) },
      cache: 'no-store',
      signal,
    }
  );
  if (!response.ok) throw Error('Cannot read department choices.');
  const data: { overrides?: Resident[]; assignments?: Assignment[]; revision?: string } =
    await response.json();
  if (includeHomes) {
    if (!Array.isArray(data.assignments) || typeof data.revision !== 'string')
      throw Error('Cannot read assigned desks.');
    const overrides = data.assignments.flatMap((a) =>
      a.override ? [{ id: a.id, department: a.override }] : []
    );
    return { overrides, saved: data.assignments, revision: data.revision };
  }
  if (!Array.isArray(data.overrides)) throw Error('Cannot read department choices.');
  return { overrides: data.overrides, saved: [], revision: undefined };
}

export function useBuildingTeams(world: string, enabled: boolean, includeHomes = false) {
  const { data: session, status } = useSession();
  const account = session?.user.id;
  const query = useQuery({
    queryKey: ['observatory', 'building-teams', account, world, includeHomes],
    enabled: enabled && !!account,
    retry: 1,
    refetchInterval: 15000,
    queryFn: async ({ signal }) => {
      if (!account) throw Error('Sign in to read the live roster.');
      // Keep all three reads together. Never size a building from a partial
      // catalog or perform the live seating POST while editing a draft.
      const [agents, monitor, seating] = await Promise.all([
        agentsApi.listAgentCatalog(),
        mainAgentMonitorApi.getCommandCenter(),
        readSeating(account, world, signal, includeHomes),
      ]);
      const { residents } = residentRoster(agents, monitor.active_profile);
      return {
        residents,
        saved: seating.saved,
        revision: seating.revision,
        teams: teamDemand(residents, seating.overrides),
      };
    },
  });
  const unavailable = status === 'unauthenticated' || query.isError || query.isPaused;
  return {
    teams: unavailable ? undefined : query.data?.teams,
    roster: unavailable ? undefined : query.data,
    unavailable,
    refresh: query.refetch,
    refreshing: query.isFetching,
  };
}
