import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useState } from 'react';
import { ActivityMap, type MapState } from './ActivityMap';
import { logsApi } from '@/lib/api/backend/logs';
const events = ['draft', 'report', 'check'].map((id, sequence) => ({
  id,
  execution_id: 'r-2',
  sequence,
  event_type: 'task.started',
  task_id: id,
  parent_event_id: sequence === 1 ? 'draft' : sequence === 2 ? 'report' : null,
}));
const nodes = events.map((e) => ({
  id: e.id,
  label: e.id,
  type: 'ExecutionEvent',
  data: { ...e, event_id: e.id, workflow_id: 'launch' },
}));
function Harness() {
  const [state, set] = useState<MapState>({});
  return (
    <ActivityMap
      graph={{ schemaVersion: '1', nodes, edges: [] }}
      names={new Map([['launch', { name: 'Launch email' }]])}
      state={state}
      set={set}
      coverage="Sampled"
    />
  );
}
it('pins the correct run, reveals parent and child, and returns to the same map perspective', async () => {
  const fetch = vi
    .spyOn(logsApi, 'getRunTimeline')
    .mockResolvedValue({ execution: { id: 'r-2', workflow_id: 'launch' }, events });
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Harness />
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Overhead' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pin report in r-2' }));
    expect(screen.getByText(/Incoming · draft/)).toBeVisible();
    expect(screen.getByText(/Outgoing · check/)).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Replay from here' }));
    expect(await screen.findByRole('slider', { name: 'Seek recorded event' })).toHaveValue('2');
    fireEvent.click(screen.getByRole('button', { name: 'Back to map' }));
    expect(screen.getByRole('button', { name: 'Overhead' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Pin report in r-2' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  } finally {
    fetch.mockRestore();
  }
});
