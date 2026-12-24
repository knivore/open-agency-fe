import { useQuery } from '@tanstack/react-query';
import { executionsApi } from '@/lib/api/backend/executions';
import type { Work } from './activity';
import { mergeHistory, milestone, historyTypes } from './history';
import styles from './live.module.css';

const time = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});

export function WorkHistory({
  item,
  accountId,
  name,
}: {
  item: Work;
  accountId?: string;
  name: (id: string) => string;
}) {
  const runId = item.runId;
  // Active streams already carry the recent milestones. Fetch filtered history
  // only when inspecting an older run or arriving before the first stream event.
  const archived = ['completed', 'failed', 'cancelled'].includes(item.status);
  const earlier = useQuery({
    queryKey: ['observatory', 'milestones', accountId, runId, archived],
    enabled: !!runId && (archived || !item.history?.length),
    staleTime: 30000,
    retry: false,
    queryFn: async () => {
      const result = await executionsApi.listExecutionEvents(runId!, 0, historyTypes);
      return mergeHistory(
        [],
        result.items.flatMap((e) => {
          if (e.execution_id !== runId) return [];
          const note = milestone(e);
          return note ? [note] : [];
        })
      );
    },
  });
  const entries = mergeHistory(earlier.data, item.history);
  return (
    <details className={styles.history} open>
      <summary>Recent activity</summary>
      {entries.length ? (
        <ol>
          {entries.map((e) => (
            <li key={e.sequence}>
              <div>
                <strong>{e.label}</strong>
                {e.agent && (
                  <span>
                    {e.from && name(e.from) + ' → '}
                    {name(e.agent)}
                  </span>
                )}
              </div>
              {e.at && (
                <time dateTime={e.at} title={new Date(e.at).toLocaleString()}>
                  {time.format(new Date(e.at))}
                </time>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p>
          {earlier.isPending
            ? 'Loading activity…'
            : earlier.isError
              ? 'Activity unavailable'
              : 'No recorded activity yet'}
        </p>
      )}
    </details>
  );
}
