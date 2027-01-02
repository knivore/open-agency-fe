import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { VoiceConsole } from './VoiceConsole';
import { identifySpeaker } from './voiceSpeaker';
import {
  recordedActivity,
  VoiceConstellation,
  teamDestinations,
} from './VoiceTeams';

afterEach(cleanup);

it('attributes only the exact spoken assistant message, never a progress cue or inferred agent', () => {
  const reply = {
    id: 'saved',
    conversation_id: 'c',
    role: 'assistant' as const,
    message_type: 'assistant_text' as const,
    created_at: '',
    metadata: { agent_id: 'b', persona_slug: 'leo' },
  };
  const playing = { conversationId: 'c', messageId: 'saved' };
  const messages = [
    reply,
    { ...reply, id: 'new', metadata: { agent_id: 'a' } },
  ];
  expect(
    identifySpeaker(playing, messages, 'c', 'main')?.speaker
  ).toMatchObject({ id: 'b', name: 'leo' });
  expect(identifySpeaker(playing, messages, 'other', 'main')).toBeUndefined();
  expect(identifySpeaker(playing, messages, 'c', 'b')?.speaker).toBeUndefined();
  expect(
    identifySpeaker(
      { ...playing, mode: { workflowApprovalId: 'x' } },
      messages,
      'c',
      'main'
    )
  ).toBeUndefined();
  for (const metadata of [
    {},
    { agent_id: 'a', speaker_agent_id: 'b' },
    { agent_id: '../a' },
  ]) {
    expect(
      identifySpeaker(playing, [{ ...reply, metadata }], 'c', 'main')?.speaker
    ).toBeUndefined();
  }
});

it('pins only the speaking member, with independent signals even in a crowded team', () => {
  const [group] = teamDestinations([
    {
      id: 'team',
      name: 'Team',
      agent_definitions: Array.from({ length: 9 }, (_, i) => ({
        id: String(i),
        name: 'Member ' + i,
      })),
    },
  ]);
  const page = render(<VoiceConstellation group={group} speaking={8} />);
  expect(
    screen.getByRole('button', { name: /Member 8.*Speaking/ })
  ).toBeVisible();
  expect(page.container.querySelectorAll('canvas')).toHaveLength(6);
  page.rerender(<VoiceConstellation group={group} />);
  expect(screen.queryByRole('button', { name: /Speaking/ })).toBeNull();
});

it('keeps the current participants in a crowded team and discloses the rest', () => {
  const [group] = teamDestinations([
    {
      id: 'daily',
      name: 'Daily check',
      agent_definitions: Array.from({ length: 9 }, (_, i) => ({
        id: String(i),
        name: 'Agent ' + i,
        role: 'Editor ' + i,
      })),
    },
  ]);
  const page = render(
    <VoiceConstellation
      group={group}
      handoff={{ key: 'sent', from: 7, to: 8 }}
    />
  );
  expect(screen.getByRole('button', { name: /Agent 7.*Sent/ })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Agent 8.*Received/ }));
  expect(screen.getByText(/Editor 8/)).toBeVisible();
  fireEvent.click(screen.getByText(/3 more agents/));
  expect(screen.getByText('Agent 6')).toBeVisible();
  page.rerender(<VoiceConstellation group={group} />);
  expect(screen.queryByText(/Received/)).toBeNull();
});

it('keeps the voice session and separates recorded work from playback and name lookups', () => {
  const client = new QueryClient();
  const roster = {
    id: 'first',
    name: 'First',
    agent_definitions: [
      { id: 'a', name: 'Ari' },
      { id: 'b', name: 'Leo' },
    ],
  };
  client.setQueryData(queryKeys.backendWorkflowList(), {
    items: [roster, { ...roster, id: 'second', name: 'Second' }],
  });
  client.setQueryData(
    [...queryKeys.backendAgentRuns(), 'voice-active'],
    [{ id: 'run', workflowId: 'first', status: 'running' }]
  );
  client.setQueryData(queryKeys.backendRunTimeline('run'), {
    execution: { id: 'run', workflow_id: 'first', status: 'running' },
    events: [
      {
        execution_id: 'run',
        id: 'e1',
        sequence: 1,
        event_type: 'handoff.completed',
        payload: {
          edge_id: 'edit',
          source_agent_id: 'a',
          target_agent_id: 'b',
        },
      },
      {
        execution_id: 'run',
        id: 'e2',
        sequence: 2,
        event_type: 'task.started',
        agent_id: 'b',
      },
    ],
  });
  const routes = ['/runs', '/workflows'].map((path) => ({
    path,
    name: path,
    description: '',
  }));
  const close = vi.fn();
  const view = (
    panel: import('./VoiceConsole').VoicePanel,
    allowed = routes
  ) => (
    <QueryClientProvider client={client}>
      <VoiceConsole
        routes={allowed}
        panel={panel}
        links={[]}
        phase="speaking"
        speaker={{ id: 'a', runId: 'run' }}
        ring={<button>Microphone</button>}
        onClosePanel={close}
        approvals={0}
      >
        {(name) => <span>Reply by {name}</span>}
      </VoiceConsole>
    </QueryClientProvider>
  );
  const page = render(view('activity'));
  const mic = screen.getByText('Microphone');
  expect(screen.getByRole('button', { name: /Ari.*Speaking/ })).toBeVisible();
  expect(screen.getByRole('button', { name: /Leo.*Working/ })).toBeVisible();
  expect(screen.getByText('Reply by Ari')).toBeVisible();
  page.rerender(view({ kind: 'handoff' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('edit');
  fireEvent.click(screen.getByRole('button', { name: 'Close window' }));
  expect(close).toHaveBeenCalledOnce();
  page.rerender(view({ kind: 'agent', name: 'leo' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Choose a workflow');
  fireEvent.click(screen.getByRole('button', { name: 'First' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Working');
  page.rerender(view({ kind: 'handoff' }, []));
  expect(screen.getByRole('dialog')).not.toHaveTextContent('edit');
  expect(screen.getByText('Microphone')).toBe(mic);
  client.clear();
});

it('lights a transfer only for the latest verified handoff within that run and roster', () => {
  const event = {
    id: 'sent',
    execution_id: 'daily-1',
    workflow_id: 'daily',
    sequence: 7,
    event_type: 'handoff.completed',
    payload: { source_agent_id: 'a', target_agent_id: 'b', edge_id: 'edge' },
  };
  const group = { id: 'daily', ids: ['a', 'b'] };
  const extract = (overrides = {}) =>
    recordedActivity(group, { id: 'daily-1', status: 'running' }, [
      { ...event, ...overrides },
    ]).handoff;
  expect(extract()).toEqual({ key: 'daily-1:sent', from: 0, to: 1 });
  expect(extract({ status: 'waiting_for_approval' })).toBeUndefined();
  expect(extract({ execution_id: 'other' })).toBeUndefined();
  expect(extract({ workflow_id: 'other' })).toBeUndefined();
  expect(extract({ event_type: 'handoff.requested' })).toBeUndefined();
  expect(
    extract({ payload: { ...event.payload, target_agent_id: 'absent' } })
  ).toBeUndefined();
});

it('clears an agent highlight on completion, ambiguous identity or a paused run', () => {
  const start = {
    id: 'start',
    execution_id: 'run',
    workflow_id: 'daily',
    event_type: 'task.started',
    sequence: 1,
    agent_id: 'june',
  };
  const done = {
    ...start,
    id: 'done',
    event_type: 'task.completed',
    sequence: 2,
  };
  const group = { id: 'daily', ids: ['june'] };
  const run = { id: 'run', status: 'running' as const };
  expect(recordedActivity(group, run, [done, start])).toEqual({});
  expect(
    recordedActivity({ ...group, ids: ['june', 'june'] }, run, [start])
  ).toEqual({});
  expect(
    recordedActivity(group, { ...run, status: 'paused' }, [start])
  ).toEqual({});
  expect(
    recordedActivity(group, run, [{ ...start, workflow_id: 'other' }])
  ).toEqual({});
});

it('keeps one ring and opens only an accessible team run without changing home', () => {
  const client = new QueryClient();
  client.setQueryData(queryKeys.backendRunTimeline('r&2'), {
    execution: { id: 'r&2', workflow_id: 'daily', status: 'running' },
    events: [
      {
        id: 'task',
        execution_id: 'r&2',
        workflow_id: 'daily',
        sequence: 1,
        event_type: 'task.started',
        agent_id: 'a',
      },
    ],
  });
  const open = vi.fn();
  const routes = ['/runs', '/workflows'].map((path) => ({
    path,
    name: path,
    description: '',
  }));
  client.setQueryData(
    [...queryKeys.backendAgentRuns(), 'voice-active'],
    [
      { id: 'r&2', status: 'running', workflowId: 'daily', currentNodeId: 'n' },
      { id: 'r3', status: 'running', workflowId: 'other', currentNodeId: 'n' },
    ]
  );
  client.setQueryData(queryKeys.backendWorkflowList(), {
    items: [
      {
        id: 'daily',
        name: 'Daily check',
        agent_definitions: [
          { id: 'a', name: 'June', role: 'Researcher' },
          { id: 'b', name: 'Leo', role: 'Writer' },
        ],
        nodes: [{ id: 'n', agent_id: 'a' }],
      },
    ],
  });
  const view = (allowed = routes, linked = false, panel = false) => (
    <QueryClientProvider client={client}>
      <VoiceConsole
        routes={allowed}
        ring={<button>Live microphone</button>}
        links={
          linked
            ? [
                {
                  href: '/workflows/daily',
                  title: 'Daily check',
                  label: 'Workflow',
                },
                { href: '/runs/r%262', title: 'View run', label: 'Activity' },
              ]
            : []
        }
        panel={panel ? 'activity' : undefined}
        onClosePanel={vi.fn()}
        phase="speaking"
        approvals={0}
        onOpenPage={open}
      >
        Caption
      </VoiceConsole>
    </QueryClientProvider>
  );
  const page = render(view());
  const mic = screen.getByText('Live microphone');
  expect(screen.queryByRole('button', { name: /^(Solo|Teams)$/ })).toBeNull();
  expect(
    screen.queryByRole('heading', { name: 'Current activity' })
  ).toBeNull();
  expect(screen.queryByText(/June/)).toBeNull();
  page.rerender(view(routes, true));
  fireEvent.click(screen.getByRole('button', { name: /June.*Working/ }));
  expect(screen.getByText(/Researcher.*Working/)).toBeVisible();
  expect(screen.getByRole('button', { name: /Leo.*Assigned/ })).toBeVisible();
  expect(screen.getByRole('link', { name: /June/ })).toBeVisible();
  expect(screen.queryByText('r3')).toBeNull();
  expect(screen.getByText('Live microphone')).toBe(mic);
  fireEvent.click(screen.getByRole('link', { name: /June/ }));
  expect(open).toHaveBeenCalledWith(
    expect.objectContaining({ path: '/runs/r%262' })
  );
  page.rerender(view(routes, false, true));
  expect(screen.getByRole('button', { name: /June.*Working/ })).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Current activity' })
  ).toBeVisible();
  page.rerender(view([routes[0]], true));
  expect(screen.queryByRole('link', { name: 'Daily check' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Teams' })).toBeNull();
  expect(screen.queryByText('June')).toBeNull();
  expect(screen.getByText('Live microphone')).toBe(mic);
  client.clear();
});
