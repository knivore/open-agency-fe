import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { executionsApi } from '@/lib/api/backend/executions';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { AgentRun, ExecutionEventRecord } from '@/types/runtime';
import { advance, type Progress } from './activity';
import { readExecutionFeed } from './executionFeed';

export function useExecutionFeed(runs: AgentRun[]) {
  const client = useQueryClient();
  const [events, setEvents] = useState<ReadonlyMap<string, Progress>>(new Map());
  const [delayed, setDelayed] = useState(false);
  const saved = useRef(new Map<string, Progress>());
  // A new snapshot with the same IDs must not reopen the streams or replay the history.
  const ids = JSON.stringify(runs.map((run) => run.id).sort());
  useEffect(() => {
    const runIds: string[] = JSON.parse(ids);
    // Preserve surviving cursors when another run starts or ends. Never replay
    // the entire history of a busy workflow for an unrelated roster change.
    const cursors = saved.current;
    for (const id of cursors.keys()) if (!runIds.includes(id)) cursors.delete(id);
    const failed = new Set<string>();
    const changed = new Set<string>();
    let controller: AbortController;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    let publish: ReturnType<typeof setTimeout> | undefined;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    function refreshRuns() {
      refresh = undefined;
      if (!changed.size) return;
      void client.invalidateQueries({ queryKey: queryKeys.backendAgentRuns() });
      void client.invalidateQueries({ queryKey: queryKeys.backendMainAgentMonitor() });
      // Run evidence is cached separately from the shared execution list.
      for (const id of changed) {
        for (const queryKey of [
          queryKeys.backendRunSession(id),
          queryKeys.backendRunTimeline(id),
          queryKeys.backendRunEvents(id),
          queryKeys.backendRunApprovals(id),
        ]) {
          void client.invalidateQueries({ queryKey });
        }
      }
      changed.clear();
    }

    function stop() {
      controller?.abort();
      timers.forEach(clearTimeout);
      timers.clear();
      clearTimeout(refresh);
      clearTimeout(publish);
      publish = undefined;
      // Navigation can unmount Workspace during the coalescing window.
      refreshRuns();
    }

    async function follow(id: string, stream: boolean, signal: AbortSignal) {
      function receive(event: ExecutionEventRecord) {
        if (signal.aborted) return;
        const previous = cursors.get(id);
        const next = advance(id, previous, event);
        if (!next || previous === next) return;
        cursors.set(id, next);
        // Coalesce token bursts and replayed history into one render and refresh.
        publish ??= setTimeout(() => {
          publish = undefined;
          setEvents(new Map(cursors));
        }, 80);
        if (
          next.terminal ||
          next.approval !== previous?.approval ||
          event.event_type.startsWith('execution.')
        ) {
          changed.add(id);
          refresh ??= setTimeout(refreshRuns, 300);
        }
      }
      const cursor = () => cursors.get(id)?.sequence ?? 0;
      const healthy = () => {
        if (!signal.aborted && failed.delete(id)) setDelayed(failed.size > 0);
      };
      const poll = async () => {
        const response = await executionsApi.listExecutionEvents(id, cursor());
        response.items.forEach(receive);
      };
      try {
        if (stream) {
          const response = await executionsApi.streamExecutionEvents(
            id,
            cursor(),
            undefined,
            undefined,
            signal
          );
          if (response.ok && response.headers.get('content-type')?.includes('text/event-stream'))
            healthy();
          await readExecutionFeed(response, receive);
          if (!signal.aborted && !cursors.get(id)?.terminal) throw new Error('Stream closed');
        } else {
          await poll();
          healthy();
        }
      } catch {
        if (signal.aborted) return;
        failed.add(id);
        setDelayed(true);
        if (stream) {
          // Some proxies disable streaming. Keep the last cursor for a normal HTTP retry.
          await poll().catch(() => undefined);
        }
      }
      if (!signal.aborted && !cursors.get(id)?.terminal) {
        timers.set(
          id,
          setTimeout(() => void follow(id, stream, signal), stream ? 6000 : 4000)
        );
      }
    }

    function resume() {
      stop();
      if (document.hidden) return;
      controller = new AbortController();
      // Leave HTTP/1 connections available for navigation and other widgets.
      runIds
        .filter((id) => !cursors.get(id)?.terminal)
        .forEach((id, index) => void follow(id, index < 2, controller.signal));
      publish = setTimeout(() => {
        publish = undefined;
        setEvents(new Map(cursors));
        setDelayed(failed.size > 0);
      }, 80);
    }
    resume();
    document.addEventListener('visibilitychange', resume);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      stop();
    };
  }, [client, ids]);
  return { events, delayed };
}
