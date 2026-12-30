import { useEffect, useState } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { agentsApi, type AgentChatPage } from '@/lib/api/backend/agents';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { isTerminalRunStatus } from '@/lib/runs/runLifecycle';
import { isApiError } from '@/lib/api/errors';
import type { Work } from './activity';

type Thread = {
  draft: string;
  task?: boolean;
  requestId?: string;
  pending?: string;
  error?: string;
};

const summary = (items: Work[]) =>
  items
    .slice(0, 3)
    .map((item) =>
      [item.title, item.step, item.status]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 320)
    );

type Desk = {
  accountId?: string;
  id?: string;
  workflowId?: string;
  resident: boolean;
  current: Work[];
  recent: Work[];
  runStatus: (id: string) => string | undefined;
};

export function useAgentChat({
  accountId,
  id,
  workflowId,
  resident,
  current,
  recent,
  runStatus,
}: Desk) {
  // Drafts and in-flight messages follow their desk even when the user switches
  // floors. The server is the source of truth for completed exchanges.
  const client = useQueryClient();
  const [threads, setThreads] = useState<Record<string, Thread>>({});
  const key = JSON.stringify([accountId, id, workflowId]);
  const thread = threads[key] ?? { draft: '' };
  const identified = !!id && (resident || !!workflowId);
  const queryKey = [
    'observatory',
    'desk-chat',
    accountId,
    id,
    workflowId,
  ] as const;
  const availabilityKey = [...queryKey, 'availability'] as const;
  const history = useInfiniteQuery({
    queryKey,
    enabled: identified,
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const page = await agentsApi.chatHistory(
        id!,
        workflowId,
        pageParam,
        signal
      );
      // Seed the independent status refresh without copying conversation content
      // or losing the user's position when earlier messages have been loaded.
      if (
        pageParam === undefined &&
        !signal.aborted &&
        page.model_availability
      ) {
        client.setQueryData(availabilityKey, {
          ...page,
          turns: [],
          has_more: false,
        });
      }
      return page;
    },
    getNextPageParam: (last) => (last.has_more ? last.turns[0]?.id : undefined),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const first = history.data?.pages[0];
  const availability = useQuery({
    queryKey: availabilityKey,
    queryFn: ({ signal }) =>
      agentsApi.chatHistory(id!, workflowId, undefined, signal, true),
    enabled: identified && !!first?.model_availability,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
    gcTime: 0,
  });
  const latest = first && (availability.data ?? first);
  const modelStatus = latest?.model_availability;
  const canAssign =
    resident &&
    !!latest &&
    !latest.unavailable_reason &&
    latest.task_unavailable_reason === null &&
    Array.isArray(latest.task_tools);
  const task = !!thread.task && canAssign;
  const turns =
    history.data?.pages
      .slice()
      .reverse()
      .flatMap((page) => page.turns) ?? [];

  // A terminal event updates the run link immediately. Fetch the saved answer
  // once per set of finished receipts, even if polling supplied the status.
  const finished = turns
    .filter((turn) => {
      if (!turn.execution_id || turn.execution_status) return false;
      return isTerminalRunStatus(runStatus(turn.execution_id));
    })
    .map((turn) => turn.execution_id)
    .join(',');
  const { refetch } = history;
  useEffect(() => {
    if (finished) void refetch();
  }, [finished, refetch]);
  const update = (patch: Partial<Thread>) =>
    setThreads((all) => ({
      ...all,
      [key]: { ...thread, ...all[key], ...patch },
    }));
  const send = async () => {
    const message = thread.draft.trim();
    if (
      !id ||
      !message ||
      thread.pending ||
      !latest ||
      latest.unavailable_reason
    )
      return;
    // Keep the ID on retry. getRandomValues also works on phones using a
    // local HTTP development server where randomUUID is unavailable.
    const requestId = task
      ? (thread.requestId ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, '0')
        ).join(''))
      : undefined;
    update({ pending: message, draft: '', error: undefined, requestId });
    try {
      const result = requestId
        ? await agentsApi.assignTask(id, message, requestId)
        : await agentsApi.chat(id, {
            message,
            workflow_id: workflowId,
            current: summary(current),
            recent: summary(recent),
          });
      if (result.agent_id !== id || !result.reply?.trim())
        throw Error('Missing agent reply');
      const executionId =
        'execution_id' in result && typeof result.execution_id === 'string'
          ? result.execution_id
          : undefined;
      if (requestId) {
        if (!executionId) throw Error('Missing run ID');
        // Refresh the shared active and historical run queries immediately. The
        // canvas then follows normal execution events, including approval waits.
        void client.invalidateQueries({
          queryKey: queryKeys.backendAgentRuns(),
        });
      }
      // A response may arrive after another desk opens. Only update the original
      // query and let a newly opened window fetch the saved turn if it was evicted.
      await client.cancelQueries({ queryKey, exact: true });
      const saved = client.setQueryData<InfiniteData<AgentChatPage>>(
        queryKey,
        (data) => {
          if (!data || data.pages[0].turns.some((t) => t.id === result.id))
            return data;
          const [head, ...older] = data.pages;
          return {
            ...data,
            pages: [
              {
                ...head,
                turns: [
                  ...head.turns,
                  {
                    id: result.id,
                    message,
                    reply: result.reply,
                    execution_id: executionId,
                  },
                ],
              },
              ...older,
            ],
          };
        }
      );
      if (!saved) void client.invalidateQueries({ queryKey, exact: true });
      update({ pending: undefined, task: false, requestId: undefined });
    } catch (error) {
      const reason = task
        ? isApiError(error) && error.status === 403
          ? 'You don’t have access to assign tasks.'
          : isApiError(error) && [404, 409, 422].includes(error.status)
            ? error.message
            : 'Couldn’t confirm this run. Retry the same assignment to check it without creating a duplicate.'
        : isApiError(error) && error.status === 403
          ? 'You don’t have access to this chat.'
          : isApiError(error) && error.status === 404
            ? 'Chat is unavailable for this agent.'
            : isApiError(error) && error.status === 503
              ? error.message
              : 'Couldn’t get a reply. Try sending your message again.';
      update({ draft: message, pending: undefined, error: reason });
      // The provider may have changed since the desk opened. Keep the draft
      // and refresh metadata only, never retry a message or a run automatically.
      if (
        modelStatus &&
        isApiError(error) &&
        [422, 503].includes(error.status)
      ) {
        void availability.refetch();
      }
    }
  };

  return {
    key,
    thread,
    update,
    identified,
    history,
    availability,
    latest,
    modelStatus,
    canAssign,
    task,
    turns,
    send,
  };
}
