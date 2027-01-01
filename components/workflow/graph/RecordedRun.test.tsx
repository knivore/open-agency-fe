import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { logsApi } from '@/lib/api/backend/logs';
import WorkflowInvestigation from './WorkflowInvestigation';

vi.mock('../WorkflowGraphCanvas', () => ({
  default: (props: { workflow: { name: string }; replay?: unknown }) => (
    <div>
      {props.workflow.name} · {props.replay ? 'Overlay' : 'Current'}
    </div>
  ),
}));
import { ReplayStrip } from './RecordedRun';
import { useReplayCursor } from '@/modules/react-flow-graph/useReplayCursor';
const events = Array.from({ length: 25 }, (_, i) => ({
  execution_id: 'past',
  id: 'e' + i,
  task_id: 'check',
  sequence: i,
  event_type: i === 1 ? 'approval.requested' : 'task.completed',
}));
function Harness({ focus }: { focus: string }) {
  const player = useReplayCursor(events, 'past', focus);
  return <ReplayStrip events={events} player={player} run={{ id: 'past' }} />;
}
describe('recorded evidence', () => {
  it('keeps a linked older run paused across design and rejects a different workflow', async () => {
    const workflow = { id: 'launch', name: 'Launch email' };
    const fetch = vi.spyOn(logsApi, 'getRunTimeline').mockImplementation(async (id) => ({
      execution: {
        id,
        workflow_id: id === 'past' ? 'launch' : 'other',
        metadata: { workflow_snapshot: workflow },
      },
      events,
    }));
    const client = new QueryClient();
    const view = (run: string) => (
      <QueryClientProvider client={client}>
        <WorkflowInvestigation
          readOnly
          workflow={workflow}
          runs={[]}
          parameters={new URLSearchParams({ run, event: 'e1' })}
        />
      </QueryClientProvider>
    );
    try {
      const page = render(view('past'));
      expect(await screen.findByText('Launch email · Overlay')).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Sequence' }));
      expect(screen.getByRole('group', { name: 'Recorded sequence' })).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: /^2 · .*task completed/ }));
      expect(screen.getByRole('link', { name: 'Run details' })).toHaveAttribute(
        'href',
        '/runs/past?evidence=timeline&event=e2'
      );
      fireEvent.click(screen.getByRole('button', { name: 'Back to workflow graph' }));
      expect(screen.getByText('Launch email · Overlay')).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Previous event' }));
      fireEvent.click(screen.getByRole('button', { name: 'Next event' }));
      fireEvent.click(screen.getByRole('button', { name: 'Design' }));
      fireEvent.click(screen.getByRole('button', { name: 'Run' }));
      expect(screen.getByRole('slider', { name: 'Seek recorded event' })).toHaveValue('3');
      page.rerender(view('wrong'));
      expect(await screen.findByText(/belongs to another workflow/)).toBeVisible();
      expect(screen.queryByText('Launch email · Overlay')).toBeNull();
      expect(screen.queryByRole('slider')).toBeNull();
    } finally {
      fetch.mockRestore();
      client.clear();
    }
  });
  it('opens an older hold, scrubs to another event and updates the evidence link', () => {
    render(<Harness focus="e1" />);
    expect(screen.getByRole('link', { name: 'Run details' })).toHaveAttribute(
      'href',
      '/runs/past?evidence=timeline&event=e1'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next event' }));
    expect(screen.getByRole('link', { name: 'Run details' })).toHaveAttribute(
      'href',
      '/runs/past?evidence=timeline&event=e2'
    );
  });
  it('describes a missing event without selecting an unrelated step', () => {
    render(<Harness focus="missing" />);
    expect(screen.getByText(/event is unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Run details' })).toHaveAttribute(
      'href',
      '/runs/past?evidence=timeline'
    );
  });
});
