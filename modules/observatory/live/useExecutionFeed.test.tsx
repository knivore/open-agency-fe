import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import type { AgentRun } from '@/types/runtime';
import { useExecutionFeed } from './useExecutionFeed';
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
