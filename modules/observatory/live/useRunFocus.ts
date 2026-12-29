import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { runsApi } from '@/lib/api/backend/runs';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { AgentRun } from '@/types/runtime';
import type { Workflow } from '@/types/workflows';
import { applyProgress, officeActivity, type Progress, type Work } from './activity';
import { recentWork } from './history';

type Activity = {
  work: Work[];
  recent: Work[];
  runs?: AgentRun[];
  workflows?: Workflow[];
  events: ReadonlyMap<string, Progress>;
};

// A link may outlive the eight-item display window or the entire history page.
// Keep the selected execution separate so opening it never changes the boards,
// assigns work to an idle agent, or starts another stream.
export function useRunFocus(
  key: string | undefined,
  account: string | undefined,
  { work, recent, runs, workflows, events }: Activity
) {
  const live = work.find((item) => item.key === key);
  const known = live ?? recent.find((item) => item.key === key);
  const id = !known && key?.startsWith('run:') ? key.slice(4) : undefined;
  const archived = useMemo(() => {
    if (!id) return;
    const match = runs?.find((run) => run.id === id);
    if (match) return recentWork([match], workflows ?? [], events)[0];
  }, [id, runs, workflows, events]);
  const lookup = !!account && !!id && !archived;
  const detail = useQuery({
    queryKey: [...queryKeys.backendAgentRuns(), 'workspace-focus', account, id],
    enabled: lookup,
    queryFn: async () => {
      const run = await runsApi.getRun(id!);
      if (run.id !== id) throw new Error('Unexpected execution');
      return run;
    },
    retry: false,
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data && !['completed', 'failed', 'cancelled'].includes(state.data.status)
        ? 3000
        : false,
  });
  const fallback = useMemo(() => {
    if (!lookup || !detail.data) return;
    const matches = applyProgress([detail.data], events);
    const history = recentWork(matches, workflows ?? [], events)[0];
    return history ?? officeActivity([], workflows ?? [], matches, [], events).work[0];
  }, [lookup, detail.data, events, workflows]);
  return {
    item: known ?? archived ?? fallback,
    unavailable: lookup && detail.isError && !detail.data,
    pending: lookup && detail.isPending,
  };
}
