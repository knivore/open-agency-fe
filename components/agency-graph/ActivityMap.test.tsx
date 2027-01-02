import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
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
const projection = { schemaVersion: '1', nodes, edges: [] };
function Harness({
  graph = projection,
}: {
  graph?: React.ComponentProps<typeof ActivityMap>['graph'];
}) {
  const [state, set] = useState<MapState>({});
  return (
    <ActivityMap
      graph={graph}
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
    expect(screen.queryByRole('button', { name: /Tilted|Overhead/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pin report in r-2' }));
    expect(screen.getByText(/Incoming · draft/)).toBeVisible();
    expect(screen.getByText(/Outgoing · check/)).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Replay from here' }));
    expect(await screen.findByRole('slider', { name: 'Seek recorded event' })).toHaveValue('2');
    fireEvent.click(screen.getByRole('button', { name: 'Back to map' }));
    expect(screen.queryByRole('button', { name: /Tilted|Overhead/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Pin report in r-2' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  } finally {
    fetch.mockRestore();
  }
});

it('lets the diagram isolate one path and follow its endpoint without inventing extra records', () => {
  render(<Harness graph={joined} />);
  fireEvent.click(button('Pin p3 in r-2'));
  expect(screen.getByText(/1 run · 6 events/)).toBeVisible();
  fireEvent.click(button('Isolate Link report'));
  expect(button(/Incoming · p2/)).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(button('Focus Link report'));
  expect(button('Pin p2 in r-2')).toHaveAttribute('aria-pressed', 'true');
  expect(button(/Outgoing · p3/)).toHaveAttribute('aria-pressed', 'false');
});
it('offers run-only navigation when all we have is an aggregate', () => {
  render(
    <Harness
      graph={{
        ...projection,
        nodes: [{ id: 'run:solo', type: 'Run', label: 'Solo', data: { event_count: 88 } }],
      }}
    />
  );
  expect(screen.getByText(/1 run · 0 events shown/)).toBeVisible();
  expect(button(/solo · Status unknown/)).toHaveTextContent('Events not loaded');
  fireEvent.click(button(/solo · Status unknown/));
  expect(button('Replay run')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Pin / })).toBeNull();
});

const joined = {
  ...projection,
  nodes: [
    'Email draft',
    'Audience list',
    'Link report',
    'Final check',
    'Approval',
    'Assigned agent',
  ].map((label, i) => ({
    id: 'n' + i,
    label,
    type: 'ExecutionEvent',
    data: {
      execution_id: 'r-2',
      workflow_id: 'launch',
      event_id: 'p' + i,
      event_type: i === 4 ? 'approval.requested' : 'task.completed',
      sequence: i + 1,
    },
  })),
  edges: ['FEEDS', 'DEPENDS_ON', 'INPUT_TO', 'REQUIRES_APPROVAL', 'RELATED_TO'].map((type, i) => ({
    id: 'e' + i,
    type,
    source: i === 1 || i >= 3 ? 'n3' : 'n' + i,
    target: i === 1 ? 'n1' : i >= 3 ? 'n' + (i + 1) : 'n3',
  })),
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
it('distinguishes the cluster, run and event targets and drops hidden or cross-run edges', () => {
  const graph: React.ComponentProps<typeof ActivityMap>['graph'] = {
    ...joined,
    nodes: [
      ...joined.nodes,
      {
        id: 'other',
        label: 'Other run',
        type: 'Run',
        data: { execution_id: 'r-3', workflow_id: 'launch' },
      },
      {
        id: 'different',
        label: 'Outside',
        type: 'ExecutionEvent',
        data: { execution_id: 'r-3', event_id: 'p3' },
      },
    ],
    edges: [...joined.edges, { id: 'outside', source: 'different', target: 'n3', type: 'FEEDS' }],
  };
  const view = render(<Harness graph={graph} />);
  const target = (name: string) => view.container.querySelector(name)!;
  expect(view.container.querySelectorAll('[data-activity-link]')).toHaveLength(5);
  fireEvent.click(target('[data-activity-group="workflow:launch"]'));
  expect(button('All clusters')).toBeVisible();
  expect(screen.queryByText('Replay run')).toBeNull();
  fireEvent.click(target('[data-activity-run="r-3"]'));
  expect(button('Replay run')).toBeVisible();
  expect(button('Pin p3 in r-3')).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(target('[data-activity-run="r-2"]'));
  fireEvent.click(target('[data-activity-event="n3"]'));
  expect(button('Pin p3 in r-2')).toHaveAttribute('aria-pressed', 'true');
  expect(button('Replay from here')).toBeVisible();
  fireEvent.click(button('All clusters'));
  view.rerender(<Harness graph={{ ...graph, nodes: graph.nodes.filter((n) => n.id !== 'n3') }} />);
  expect(target('[data-activity-link]')).toBeNull();
  expect(target('[data-activity-event="n3"]')).toBeNull();
});

it('keeps the pin while isolating a reversed input and separates approval and association', () => {
  render(<Harness graph={joined} />);
  fireEvent.click(button('Pin p3 in r-2'));
  expect(screen.getByText('3 inputs')).toBeVisible();
  expect(button(/Incoming · p1/)).toHaveTextContent('Audience list');
  expect(button(/Related · p5/)).toHaveTextContent('Assigned agent');
  expect(button(/Outgoing · p4/)).toHaveTextContent('Approval');
  fireEvent.click(button(/Incoming · p1/));
  expect(button(/Incoming · p1/)).toHaveAttribute('aria-pressed', 'true');
  fireEvent.keyDown(button(/Incoming · p1/), { key: 'Escape' });
  expect(button(/Incoming · p1/)).toHaveAttribute('aria-pressed', 'false');
  expect(button('Pin p3 in r-2')).toHaveAttribute('aria-pressed', 'true');
});
it('drops an isolated link when filtering removes its source and never revives a revoked pin', () => {
  const view = render(<Harness graph={joined} />);
  fireEvent.click(button('Pin p3 in r-2'));
  fireEvent.click(button(/Incoming · p0/));
  view.rerender(<Harness graph={{ ...joined, nodes: joined.nodes.slice(1) }} />);
  expect(screen.queryByText(/Incoming · p0/)).not.toBeInTheDocument();
  view.rerender(<Harness graph={joined} />);
  expect(button(/Incoming · p0/)).toHaveAttribute('aria-pressed', 'false');
  view.rerender(<Harness graph={{ ...joined, nodes: [] }} />);
  expect(screen.queryByText('Replay from here')).not.toBeInTheDocument();
  expect(screen.getByText(/0 runs · 0 events/)).toBeVisible();
  view.rerender(<Harness graph={joined} />);
  expect(button('Pin p3 in r-2')).toHaveAttribute('aria-pressed', 'false');
});

it('uses the same paused receipt across the star map, neighbors and sequence', async () => {
  const definition = {
    id: 'launch',
    name: 'Launch',
    task_definitions: [
      { id: 'draft', name: 'Email draft', description: 'Prepare' },
      {
        id: 'report',
        name: 'Final check',
        description: 'Review',
        depends_on_task_ids: ['draft'],
        human_approval_required: true,
      },
    ],
  };
  const receipt = {
    ...events[1],
    event_type: 'task.input.received',
    payload: { source_task_id: 'draft', target_task_id: 'report' },
  };
  const fetch = vi.spyOn(logsApi, 'getRunTimeline').mockResolvedValue({
    execution: { id: 'r-2', workflow_id: 'launch', metadata: { workflow_snapshot: definition } },
    events: [
      events[0],
      receipt,
      receipt,
      { ...receipt, id: 'foreign', execution_id: 'other' },
      { ...receipt, id: 'gate', sequence: 2, event_type: 'approval.requested' },
    ],
  });
  const client = new QueryClient();
  try {
    render(
      <QueryClientProvider client={client}>
        <Harness graph={projection} />
      </QueryClientProvider>
    );
    fireEvent.click(button('Pin report in r-2'));
    fireEvent.click(button('Replay from here'));
    const seek = await screen.findByRole('slider', { name: 'Seek recorded event' });
    expect(screen.getByRole('group', { name: 'Run dependencies' })).toBeVisible();
    expect(button('Star map')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/^L\d+$/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Workflow' })).toBeNull();
    fireEvent.click(button('Inspect input Email draft'));
    expect(seek).toHaveValue('2');
    expect(button('Inspect Email draft')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByRole('combobox', { name: 'Replay speed' }), {
      target: { value: '2' },
    });
    fireEvent.click(button('Sequence'));
    expect(button(/Email draft → Final check/)).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByText('foreign')).toBeNull();
    fireEvent.click(button(/approval requested/i));
    expect(seek).toHaveValue('3');
    expect(screen.getByRole('combobox', { name: 'Replay speed' })).toHaveValue('2');
    expect(screen.getByText(/Waiting for a recorded decision/)).toBeVisible();
    fireEvent.click(button('Back to map'));
    expect(button('Replay from here')).toHaveFocus();
  } finally {
    client.clear();
    fetch.mockRestore();
  }
});

it('shows a single recorded arrival on play, never on seek, pause, stale data or a hold', async () => {
  const definition = {
    id: 'launch',
    name: 'Launch',
    task_definitions: [
      { id: 'draft', name: 'Email draft', description: 'Prepare' },
      { id: 'report', name: 'Final check', description: 'Check', depends_on_task_ids: ['draft'] },
    ],
  };
  const receipt = {
    ...events[1],
    event_type: 'task.input.received',
    payload: { source_task_id: 'draft', target_task_id: 'report' },
  };
  const fetch = vi.spyOn(logsApi, 'getRunTimeline').mockResolvedValue({
    execution: { id: 'r-2', workflow_id: 'launch', metadata: { workflow_snapshot: definition } },
    events: [
      events[0],
      receipt,
      receipt,
      { ...receipt, id: 'skip', sequence: 2, status: 'skipped' },
      { ...receipt, id: 'waiting', sequence: 3, event_type: 'approval.requested' },
    ],
  });
  const client = new QueryClient();
  const view = (graph: React.ComponentProps<typeof ActivityMap>['graph']) => (
    <QueryClientProvider client={client}>
      <Harness graph={graph} />
    </QueryClientProvider>
  );
  try {
    const page = render(view(projection));
    fireEvent.click(button('Pin draft in r-2'));
    fireEvent.click(button('Replay from here'));
    const seek = await screen.findByRole('slider', { name: 'Seek recorded event' });
    const pulses = () => page.container.querySelectorAll('[data-transfer-arrival]');
    vi.useFakeTimers();
    const tick = () => act(() => vi.advanceTimersByTime(1000));
    fireEvent.click(button('Next event'));
    expect(
      screen.getByLabelText('Recorded transfer from Email draft to Final check')
    ).toBeVisible();
    expect(pulses()).toHaveLength(0);
    fireEvent.click(button('Previous event'));
    fireEvent.click(button('Play replay'));
    tick();
    expect(seek).toHaveValue('2');
    expect(pulses()).toHaveLength(1);
    const first = pulses()[0];
    page.rerender(view({ ...projection }));
    expect(pulses()[0]).toBe(first);
    fireEvent.click(button('Pause replay'));
    expect(pulses()).toHaveLength(0);
    fireEvent.click(button('Previous event'));
    fireEvent.click(button('Play replay'));
    tick();
    expect(pulses()).toHaveLength(1);
    expect(pulses()[0]).not.toBe(first);
    tick();
    expect(pulses()).toHaveLength(0);
    tick();
    expect(seek).toHaveValue('4');
    expect(pulses()).toHaveLength(0);
    expect(screen.getByText(/Waiting for a recorded decision/)).toBeVisible();
    page.rerender(view({ ...projection, nodes: [] }));
    expect(screen.queryByText('Event evidence')).toBeNull();
  } finally {
    vi.useRealTimers();
    client.clear();
    fetch.mockRestore();
  }
});
