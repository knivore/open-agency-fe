import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { WorkHistory } from './WorkHistory';
import { milestone } from './history';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(reduced = false, execution = 'test-execution') {
  const client = new QueryClient();
  const history = [
    { sequence: 3, label: 'Step completed' },
    milestone({
      id: 'handoff-event',
      execution_id: execution,
      event_type: 'handoff.completed',
      sequence: 2,
      payload: { source_agent_id: 'a', target_agent_id: 'b', message: 'private note' },
    })!,
    { sequence: 1, label: 'Run started' },
  ];
  const view = (accountId = 'one') => (
    <QueryClientProvider client={client}>
      <WorkHistory
        accountId={accountId}
        reduced={reduced}
        name={(id) => (id === 'a' ? 'Maya' : 'Leo')}
        item={{
          key: 'run:r',
          runId: 'r',
          status: 'running',
          approval: false,
          title: 'Plan',
          history,
        }}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(view());
  fireEvent.click(screen.getByRole('button', { name: 'Replay activity' }));
  return { history, refresh: (id?: string) => rerender(view(id)) };
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const replay = () => screen.getByRole('region', { name: 'Activity replay' });
it('links only recorded milestones in the inspected execution to the exact timeline event', () => {
  setup(true, 'r');
  expect(screen.queryByRole('link')).toBeNull();
  click('Next event');
  expect(screen.getByRole('link', { name: /Replay from here/ }).getAttribute('href')).toBe(
    '/runs/r?evidence=timeline&event=handoff-event'
  );
  click('Exit replay');
  expect(screen.getAllByRole('link')).toHaveLength(1);
});
it('steps through a frozen chronological selection and returns to the latest activity', () => {
  const { history, refresh } = setup(true);
  expect(replay().textContent).toContain('Run started');
  expect(within(replay()).queryByRole('button', { name: 'Play' })).toBeNull();
  history.unshift({ sequence: 4, label: 'Approved' });
  refresh();
  click('Next event');
  expect(replay().textContent).toContain('Maya → Leo');
  expect(screen.queryByRole('link')).toBeNull();
  expect(document.body.textContent).not.toContain('private note');
  click('Previous event');
  expect(replay().textContent).toContain('1 of 3');
  click('Exit replay');
  expect(screen.getByText('Approved')).toBeTruthy();
});
it('pauses on backgrounding, stops at the end and resets on account change', () => {
  vi.useFakeTimers();
  const { refresh } = setup();
  click('Play');
  const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  act(() => {
    vi.advanceTimersByTime(10000);
  });
  expect(replay().textContent).toContain('1 of 3');
  visibility.mockReturnValue(false);
  click('Play');
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  expect(replay().textContent).toContain('2 of 3');
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  expect(replay().textContent).toContain('3 of 3');
  expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
  refresh('two');
  expect(screen.queryByRole('region', { name: 'Activity replay' })).toBeNull();
});
