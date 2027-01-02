import { useEffect, useState } from 'react';
import { Button } from '@/components/library/shadcn/button';
import type { Milestone } from './history';
import { useQuery } from '@tanstack/react-query';
import { executionsApi } from '@/lib/api/backend/executions';
import { timelineHref } from '@/lib/executionLinks';
import { WorkLink } from './WorkLink';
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
  reduced,
}: {
  item: Work;
  accountId?: string;
  reduced: boolean;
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
    <Timeline
      key={JSON.stringify([accountId, runId])}
      runId={runId}
      entries={entries}
      name={name}
      reduced={reduced}
      empty={
        earlier.isPending
          ? 'Loading activity…'
          : earlier.isError
            ? 'Activity unavailable'
            : 'No recorded activity yet'
      }
    />
  );
}

type Replay = { events: Milestone[]; index: number; playing: boolean };

function Timeline({
  runId,
  entries,
  name,
  reduced,
  empty,
}: {
  entries: Milestone[];
  runId?: string;
  name: (id: string) => string;
  reduced: boolean;
  empty: string;
}) {
  const [replay, setReplay] = useState<Replay>();
  const pause = () =>
    setReplay((current) => (current?.playing ? { ...current, playing: false } : current));
  if (replay?.playing && reduced) pause();
  useEffect(() => {
    if (!replay?.playing || reduced) return;
    const hide = () => {
      if (document.hidden) pause();
    };
    document.addEventListener('visibilitychange', hide);
    const timer = window.setTimeout(() => {
      if (document.hidden) {
        pause();
        return;
      }
      const index = replay.index + 1;
      setReplay({ ...replay, index, playing: index < replay.events.length - 1 });
    }, 2200);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [replay, reduced]);

  // Freeze only projected milestones. Live updates can continue while a viewer
  // steps through an earlier handoff without moving the agents or the camera.
  const shown = replay ? [replay.events[replay.index]] : entries;
  const last = replay && replay.index === replay.events.length - 1;
  return (
    <details
      className={styles.history}
      open
      onToggle={(e) => {
        if (!e.currentTarget.open) pause();
      }}
    >
      <summary>Recent activity</summary>
      {shown.length ? (
        <div
          role={replay ? 'region' : undefined}
          aria-label={replay ? 'Activity replay' : undefined}
        >
          {replay && (
            <p>
              Replay · {replay.index + 1} of {replay.events.length}
            </p>
          )}
          <ol aria-live={replay ? 'polite' : 'off'}>
            {shown.map((e) => (
              <li key={e.sequence}>
                <div>
                  <strong>{e.label}</strong>
                  {e.agent && (
                    <span>
                      {e.from && name(e.from) + ' → '}
                      {name(e.agent)}
                    </span>
                  )}
                  {e.source && e.source.run === runId && (
                    <WorkLink
                      className="block text-xs text-primary underline underline-offset-2"
                      href={timelineHref(runId, e.source.event)}
                      aria-label={`Replay from here · ${e.label} · ${e.sequence}`}
                    >
                      Replay from here
                    </WorkLink>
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
          {replay ? (
            <div className={styles.replay}>
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={!replay.index}
                onClick={() => setReplay({ ...replay, index: replay.index - 1, playing: false })}
              >
                Previous event
              </Button>
              {!reduced && (
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  disabled={last}
                  onClick={() => setReplay({ ...replay, playing: !replay.playing })}
                >
                  {replay.playing ? 'Pause' : 'Play'}
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={last}
                onClick={() => setReplay({ ...replay, index: replay.index + 1, playing: false })}
              >
                Next event
              </Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => setReplay(undefined)}>
                Exit replay
              </Button>
            </div>
          ) : (
            entries.length > 1 && (
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={() =>
                  setReplay({ events: entries.slice().reverse(), index: 0, playing: false })
                }
              >
                Replay activity
              </Button>
            )
          )}
        </div>
      ) : (
        <p>{empty}</p>
      )}
    </details>
  );
}
