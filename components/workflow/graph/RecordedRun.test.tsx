import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { logsApi } from '@/lib/api/backend/logs';
import { assistantOpenEvent } from '@/lib/assistant/events';
import WorkflowInvestigation from './WorkflowInvestigation';
import { RunSequence } from './RunSequence';
import { projectRun } from './runProjection';

vi.mock('../WorkflowGraphCanvas', () => ({
  default: (props: {
    workflow: { name: string };
    replay?: unknown;
    runSequence?: React.ReactNode;
    onCloseRunSequence?: () => void;
  }) => (
    <div>
      {props.workflow.name} · {props.replay ? 'Overlay' : 'Current'}
      {props.runSequence && (
        <>
          <button onClick={props.onCloseRunSequence}>Back to graph</button>
          {props.runSequence}
        </>
      )}
    </div>
  ),
}));
import { graphEvents, ReplayStrip } from './RecordedRun';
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
  it('seeks a verified sequence in place and rejects missing or stale targets', () => {
    render(<Harness focus="e0" />);
    const strip = screen.getByRole('group', {name:'Run replay'});
    const seek = (runId:string, sequence:number) => fireEvent(strip,
      new CustomEvent('agency:voice:seek', {cancelable:true, detail:{runId, sequence}}));
    expect(seek('other', 2)).toBe(true);
    expect(seek('past', 51)).toBe(true);
    expect(seek('past', 2)).toBe(false);
    // The fixture starts at sequence 0, so sequence 2 is the third event.
    expect(screen.getByRole('slider', {name:'Seek recorded event'})).toHaveValue('3');
  });

  it('adds one participant at each end of a recorded pair without inventing deliveries', () => {
    const def = {
      id: 'report',
      name: 'Report',
      task_definitions: ['Brief', 'Write', 'Review', 'Send', 'Archive'].map((name, i) => ({
        id: String(i),
        name,
        description: name,
        depends_on_task_ids: i ? [String(i - 1)] : [],
      })),
    };
    const rows = [
      { ...events[0], task_id: '0' },
      {
        ...events[1],
        task_id: '2',
        event_type: 'task.input.received',
        payload: { source_task_id: '1', target_task_id: '2', input: 'report.md' },
      },
      { ...events[2], task_id: '3' },
      { ...events[3], task_id: '4' },
    ];
    const data = projectRun(def, rows, graphEvents(rows, def));
    const seek = vi.fn();
    render(
      <RunSequence
        data={data}
        focusId={data.nodes[1].id}
        peer={data.nodes[2].id}
        seek={seek}
        inspect={vi.fn()}
        position={2}
      />
    );
    expect(screen.getByText('Brief')).toBeVisible();
    expect(screen.getByText('Send')).toBeVisible();
    expect(screen.queryByText('Archive')).toBeNull();
    expect(screen.getAllByRole('button', { name: /→/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /^2 · Send/ }));
    expect(seek).toHaveBeenCalledWith(3);
  });
  it('shows only recorded payload previews, respects withholding and keeps the original seek target', () => {
    const def = {
      id: 'daily',
      name: 'Daily',
      task_definitions: [
        { id: 'write', name: 'Write', description: 'Write', expected_output: 'Unverified draft' },
        { id: 'check', name: 'Review', description: 'Check', depends_on_task_ids: ['write'] },
      ],
    };
    const receipt = {
      ...events[1],
      event_type: 'task.input.received',
      payload: {
        source_task_id: 'write',
        target_task_id: 'check',
        input: { file: 'lesson.md', count: 2, api_key: 'hidden-key' },
      },
    };
    const rows = [
      { ...events[0], task_id: 'other' },
      receipt,
      {
        ...receipt,
        id: 'r2',
        sequence: 2,
        redacted_fields: ['payload.input'],
        payload: { ...receipt.payload, input: 'private-text' },
      },
      {
        ...receipt,
        id: 'r3',
        sequence: 3,
        payload: { source_task_id: 'write', target_task_id: 'check' },
      },
    ];
    const data = projectRun(def, rows, graphEvents(rows, def));
    const seek = vi.fn();
    const { container } = render(
      <RunSequence
        data={data}
        focusId={data.nodes[1].id}
        inspect={vi.fn()}
        seek={seek}
        position={2}
      />
    );
    const preview = screen.getByText(/Input.*lesson.md.*2/);
    expect(container.innerHTML).not.toMatch(/hidden-key|private-text|Unverified draft/);
    expect(screen.getByText(/Payload redacted/)).toBeVisible();
    expect(screen.getByText(/No payload recorded/)).toBeVisible();
    fireEvent.click(preview);
    expect(seek).toHaveBeenCalledWith(2);
  });
  it('preserves absolute event positions when zoomed into one step of a recording', () => {
    const data = projectRun(
      {
        id: 'past',
        name: 'Publish',
        task_definitions: [{ id: 'check', name: 'Review', description: 'Check' }],
      },
      [{ ...events[0], task_id: 'elsewhere' }, events[1], events[2]],
      []
    );
    const seek = vi.fn();
    const focusId = data.nodes[0].id;
    render(
      <RunSequence data={data} focusId={focusId} inspect={vi.fn()} seek={seek} position={2} />
    );
    expect(screen.queryByRole('button', { name: /^0 ·/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^1 ·/ })).toHaveAttribute('aria-current', 'step');
    fireEvent.click(screen.getByRole('button', { name: /^2 ·/ }));
    expect(seek).toHaveBeenCalledWith(3);
  });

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
      expect(screen.queryByRole('button', { name: 'Workflow' })).toBeNull();
      expect(screen.queryByRole('group', { name: 'Recording display' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /^2 · .*task completed/ }));
      expect(screen.getByRole('link', { name: 'Run details' })).toHaveAttribute(
        'href',
        '/runs/past?evidence=timeline&event=e2'
      );
      fireEvent.click(screen.getByRole('button', { name: /^Back to (workflow )?graph$/ }));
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
    const received: unknown[] = [];
    window.addEventListener(assistantOpenEvent, (e) => received.push((e as CustomEvent).detail), {
      once: true,
    });
    expect(screen.getByRole('link', { name: 'Run details' })).toHaveAttribute(
      'href',
      '/runs/past?evidence=timeline&event=e1'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next event' }));
    expect(screen.getByRole('link', { name: 'Run details' })).toHaveAttribute(
      'href',
      '/runs/past?evidence=timeline&event=e2'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue in Chat' }));
    expect(received).toEqual([{ runId: 'past', eventId: 'e2' }]);
  });
  it('describes a missing event without selecting an unrelated step', () => {
    render(<Harness focus="missing" />);
    expect(screen.queryByRole('button', { name: 'Continue in Chat' })).toBeNull();
    expect(screen.getByText(/event is unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Run details' })).toHaveAttribute(
      'href',
      '/runs/past?evidence=timeline'
    );
  });
});
