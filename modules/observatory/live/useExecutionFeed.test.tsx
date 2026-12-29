import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import type { AgentRun } from '@/types/runtime';
import { useExecutionFeed } from './useExecutionFeed';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { executionsApi } from '@/lib/api/backend/executions';

vi.mock('@/lib/api/backend/executions', () => ({
  executionsApi: { streamExecutionEvents: vi.fn(), listExecutionEvents: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it('refreshes the Runs list, selected execution and reviews together on a lifecycle change', async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  const keys = [
    queryKeys.backendActiveRunSessions(),
    queryKeys.backendRunSession('a'),
    queryKeys.backendRunApprovals('a'),
    queryKeys.backendRunTimeline('a'),
    queryKeys.backendRunEvents('a'),
    queryKeys.backendMainAgentMonitor(),
  ];
  const other = queryKeys.backendRunSession('b');
  for (const key of [...keys, other]) client.setQueryData(key, {});
  vi.mocked(executionsApi.streamExecutionEvents).mockRejectedValue(new Error('offline'));
  vi.mocked(executionsApi.listExecutionEvents).mockResolvedValue({
    items: [{ id: 'e', execution_id: 'a', event_type: 'approval.requested', sequence: 1 }],
  });
  renderHook(() => useExecutionFeed([{ id: 'a', status: 'running' }]), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(() => vi.advanceTimersByTimeAsync(500));
  for (const key of keys) expect(client.getQueryState(key)?.isInvalidated, key[0]).toBe(true);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
});

it('does not lose the final invalidation on a quick jump back to Runs', async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  const key = queryKeys.backendRunSession('a');
  client.setQueryData(key, {});
  vi.mocked(executionsApi.streamExecutionEvents).mockRejectedValue(new Error('offline'));
  vi.mocked(executionsApi.listExecutionEvents).mockResolvedValue({
    items: [{ id: 'e', execution_id: 'a', event_type: 'execution.completed', sequence: 1 }],
  });
  const view = renderHook(() => useExecutionFeed([{ id: 'a', status: 'running' }]), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(() => vi.advanceTimersByTimeAsync(100));
  view.unmount();
  expect(client.getQueryState(key)?.isInvalidated).toBe(true);
});

it('bounds open streams, resumes after a disconnect, and releases readers when hidden or removed', async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  const stream = vi.mocked(executionsApi.streamExecutionEvents);
  const poll = vi.mocked(executionsApi.listExecutionEvents);
  stream.mockImplementation(() => new Promise(() => {}));
  stream.mockRejectedValueOnce(new Error('disconnected'));
  poll.mockImplementation(async (id) => ({
    items: [
      {
        id: 'e',
        execution_id: id,
        event_type: 'agent.step.started',
        agent_id: 'agent-1',
        sequence: 7,
      },
    ],
  }));
  const runs: AgentRun[] = ['a', 'b', 'c'].map((id) => ({ id, status: 'running' }));
  const { result, rerender, unmount } = renderHook((items: AgentRun[]) => useExecutionFeed(items), {
    initialProps: runs,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(stream).toHaveBeenCalledTimes(2);
  expect(poll).toHaveBeenCalledWith('c', 0);
  expect(result.current.events.get('a')?.agentId).toBe('agent-1');
  expect(result.current.delayed).toBe(true);
  rerender([...runs].reverse());
  expect(stream).toHaveBeenCalledTimes(2);
  await act(() => vi.advanceTimersByTimeAsync(6000));
  expect(stream.mock.calls.at(-1)?.slice(0, 2)).toEqual(['a', 7]);
  const signal = stream.mock.calls.at(-1)?.[4];
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(signal?.aborted).toBe(true);
  const calls = poll.mock.calls.length;
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(poll).toHaveBeenCalledTimes(calls);
  hidden.mockReturnValue(false);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  rerender(runs.slice(0, 1));
  const last = stream.mock.calls.at(-1);
  expect(last?.slice(0, 2)).toEqual(['a', 7]);
  unmount();
  expect(last?.[4]?.aborted).toBe(true);
  client.clear();
});
