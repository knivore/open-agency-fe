import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import { runsApi } from '@/lib/api/backend/runs';
import { useRunFocus } from './useRunFocus';
import { recentWork } from './history';
import type { AgentRun } from '@/types/runtime';

vi.mock('@/lib/api/backend/runs', () => ({ runsApi: { getRun: vi.fn() } }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const runs: AgentRun[] = Array.from({ length: 10 }, (_, i) => ({
  id: String(i),
  status: 'completed',
  completedAt: new Date(100000 * i).toISOString(),
}));
const recent = recentWork(runs, [], new Map());
function open(key: string, account = 'me') {
  const client = new QueryClient();
  return renderHook(
    (focus) =>
      useRunFocus(focus, account, {
        recent,
        runs,
        work: [],
        workflows: [],
        events: new Map(),
      }),
    {
      initialProps: key,
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    }
  );
}

it('finds a finished run outside the eight recent items without another request', () => {
  expect(recent).toHaveLength(8);
  expect(open('run:1').result.current.item).toMatchObject({ key: 'run:1', status: 'completed' });
  expect(runsApi.getRun).not.toHaveBeenCalled();
});

it('loads only a missing selected run, and never shows the previous result for a new selection', async () => {
  vi.mocked(runsApi.getRun)
    .mockResolvedValueOnce({ id: 'older', status: 'failed' })
    .mockResolvedValueOnce({ id: 'wrong', status: 'completed' });
  const { result, rerender } = open('run:older');
  await waitFor(() => expect(result.current.item?.status).toBe('failed'));
  rerender('run:missing');
  expect(result.current.item).toBeUndefined();
  await waitFor(() => expect(result.current.unavailable).toBe(true));
  expect(result.current.item).toBeUndefined();
  rerender('person:older');
  expect(result.current.unavailable).toBe(false);
  expect(runsApi.getRun).toHaveBeenCalledTimes(2);
});

it('lets a terminal event end a live follow even when history still says running', () => {
  const client = new QueryClient();
  const view = renderHook(
    () =>
      useRunFocus('run:ending', 'me', {
        recent,
        work: [],
        runs: [{ id: 'ending', status: 'running' }],
        workflows: [],
        events: new Map([['ending', { sequence: 4, terminal: 'cancelled' }]]),
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    }
  );
  expect(view.result.current.item?.status).toBe('cancelled');
  expect(runsApi.getRun).not.toHaveBeenCalled();
});
