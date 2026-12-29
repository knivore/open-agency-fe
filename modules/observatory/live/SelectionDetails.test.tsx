import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { SelectionDetails } from './SelectionDetails';

afterEach(cleanup);

it('flips a staff pass without losing the live task and starts the next agent on the front', () => {
  const person = { id: 'kai', name: 'Kai', role: 'Editor', objective: 'Review drafts' };
  const item = { key: 'run:1', title: 'Proofread', status: 'running', approval: false };
  const agentContext = {
    tasks: [item],
    following: true,
    visits: [{ at: 1000, level: 'Level 1', room: 'Studio', floorId: 'one', roomId: 'studio' }],
    onPause: vi.fn(),
    onFollow: vi.fn(),
    onTask: vi.fn(),
  };
  const props = { ...controls(), agent: floor.agents[0], person, item, agentContext };
  const { rerender } = render(<SelectionDetails {...props} />);
  const flip = () => screen.getByRole('button', { name: 'Show staff record for Kai' });
  expect(screen.getByText('Staff ID')).toBeVisible();
  expect(screen.getByText('Proofread')).toBeVisible();
  fireEvent.click(flip());
  expect(screen.getByText('Review drafts')).toBeVisible();
  expect(screen.getByText('Studio')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Pause follow' })).toBeNull();
  rerender(<SelectionDetails {...props} item={{ ...item, title: 'Publish' }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Back to activity' }));
  expect(flip()).toHaveFocus();
  expect(screen.getByText('Publish')).toBeVisible();
  fireEvent.click(flip());
  rerender(<SelectionDetails {...props} person={{ id: 'megan', name: 'Megan' }} />);
  expect(screen.getByRole('button', { name: 'Show staff record for Megan' })).toBeVisible();
});

it('opens the whole workstation first when inspecting the parent desk', () => {
  const props = controls();
  for (const id of ['desk', 'screen']) {
    props.assets.set(id, { id, label: id, source: { kind: 'image', uri: '/' + id + '.png' } });
  }
  render(<SelectionDetails {...props} object={floor.objects[0]} />);
  expect(screen.getByText('Office inventory')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Linked', pressed: true })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Item' }));
  expect(screen.getByRole('button', { name: 'Item', pressed: true })).toBeVisible();
});

const floor: ObservatoryMap = {
  id: 'one',
  name: 'Level 1 - Studio',
  size: { width: 7, height: 7 },
  defaultFloorAssetId: 'base',
  rooms: [
    {
      id: 'studio',
      name: 'Studio',
      kind: 'workspace',
      bounds: { x: 0, y: 0, width: 7, height: 7 },
    },
  ],
  objects: [
    { id: 'desk', roomId: 'studio', assetId: 'desk', position: { x: 1, y: 2 } },
    {
      id: 'monitor',
      roomId: 'studio',
      assetId: 'screen',
      position: { x: 1, y: 2 },
      runtime: { targetObjectId: 'desk' },
    },
    { id: 'plant', assetId: 'fern', position: { x: 4, y: 6 } },
  ],
  agents: [
    {
      id: 'sprite',
      name: 'Kai',
      assetId: 'avatar',
      status: 'idle',
      position: { x: 1, y: 3 },
      runtime: { targetObjectId: 'desk' },
    },
  ],
};

function controls() {
  return {
    floor,
    assets: new Map(),
    travelling: false,
    onObject: vi.fn(),
    onRoom: vi.fn(),
    onAgent: vi.fn(),
    onClose: vi.fn(),
  };
}

it('lets a keyboard user inspect overlapping items, their assigned agent and the containing room', () => {
  const props = controls();
  const { rerender } = render(<SelectionDetails {...props} room={floor.rooms[0]} />);
  expect(screen.queryByText(/fern/)).toBeNull();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'monitor' } });
  expect(props.onObject).toHaveBeenCalledWith('monitor');
  rerender(<SelectionDetails {...props} object={floor.objects[1]} />);
  expect(screen.getByRole('combobox')).toHaveProperty('value', 'monitor');
  fireEvent.click(screen.getByRole('button', { name: 'Follow Kai' }));
  expect(props.onAgent).toHaveBeenCalledWith('sprite');
  fireEvent.click(screen.getByRole('button', { name: 'View room' }));
  expect(props.onRoom).toHaveBeenCalledWith('studio');
  fireEvent.keyDown(screen.getByRole('button', { name: 'Close selection' }), { key: 'Escape' });
  expect(props.onClose).toHaveBeenCalledOnce();
});

it('shows the current break activity until a work status takes priority', () => {
  const props = { ...controls(), person: { name: 'Kai', id: 'kai' }, travelling: true };
  const { rerender } = render(<SelectionDetails {...props} breakStatus="Lunch" />);
  expect(screen.getByText('Lunch')).toBeTruthy();
  const item = { key: 'run:id', title: 'Audit', approval: false, status: 'running' };
  rerender(<SelectionDetails {...props} breakStatus="Lunch" item={item} />);
  expect(screen.queryByText('Lunch')).toBeNull();
  expect(screen.getByText('running')).toBeTruthy();
});

it('preserves review routing and hides home station actions during travel', () => {
  const props = { ...controls(), person: { name: 'Kai', id: 'kai' }, agent: floor.agents[0] };
  const item = {
    key: 'run:id',
    runId: 'a/b',
    reviewId: 'review /1',
    title: 'Audit',
    approval: false,
    status: 'running',
  };
  const { rerender } = render(<SelectionDetails {...props} item={item} />);
  expect(screen.getByRole('link', { name: 'Review request' }).getAttribute('href')).toContain(
    '?approval=review%20%2F1#approval-inbox'
  );
  fireEvent.click(screen.getByRole('button', { name: 'View station' }));
  expect(props.onObject).toHaveBeenCalledWith('desk');
  rerender(<SelectionDetails {...props} travelling item={{ ...item, reviewId: undefined }} />);
  expect(screen.queryByRole('button', { name: 'View station' })).toBeNull();
  expect(screen.getByRole('link', { name: 'View run' }).getAttribute('href')).toBe('/runs/a%2Fb');
});

it('does not render a panel for an empty selection or expose bad links for incomplete work', () => {
  const props = controls();
  const { rerender } = render(<SelectionDetails {...props} />);
  expect(screen.queryByRole('region')).toBeNull();
  rerender(
    <SelectionDetails
      {...props}
      item={{ key: 'run', title: 'Audit', status: 'running', approval: false }}
    />
  );
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Close selection' }));
  expect(props.onClose).toHaveBeenCalledOnce();
});

it('shows the linked workstation preview and steps between overlapping parts by id', () => {
  const props = controls();
  for (const id of ['desk', 'screen']) {
    props.assets.set(id, { id, label: id, source: { kind: 'image', uri: `/${id}.png` } });
  }
  const { container } = render(<SelectionDetails {...props} object={floor.objects[1]} />);
  expect(container.querySelectorAll('image')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Linked' }));
  expect(container.querySelectorAll('image')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Linked', pressed: true })).toBeTruthy();
  expect(container.querySelector('svg rect')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Next item' }));
  expect(props.onObject).toHaveBeenCalledWith('desk');
  fireEvent.click(screen.getByRole('button', { name: 'Room' }));
  expect(screen.getByRole('button', { name: 'Room', pressed: true })).toBeTruthy();
});

it('distinguishes a visitor approaching a particular chair from someone at an adjacent seat', () => {
  const props = controls();
  const chair = { ...floor.objects[1], id: 'chair' };
  const visitor = { ...floor.agents[0], id: 'guest', name: 'Sam' };
  const point = { x: 2, y: 4 };
  const interaction = {
    point,
    objectId: 'desk',
    seatId: 'chair',
    direction: 'up' as const,
    action: 'idle' as const,
    offsetPx: { x: 0, y: 0 },
  };
  const visit = { purpose: 'break' as const, reducedMotion: false, interaction };
  const states = [
    { agentId: visitor.id, entry: visitor, visit },
    {
      agentId: 'sprite',
      visit: { ...visit, interaction: { ...interaction, seatId: 'next-chair' } },
    },
  ];
  const details = {
    ...props,
    floor: { ...floor, objects: [...floor.objects, chair] },
    states,
    object: chair,
  };
  const { rerender } = render(<SelectionDetails {...details} settledTile={() => undefined} />);
  expect(screen.getByRole('status')).toHaveTextContent('On the way');
  rerender(<SelectionDetails {...details} settledTile={() => point} />);
  expect(screen.getByRole('status')).toHaveTextContent('In use');
  fireEvent.click(screen.getByRole('button', { name: 'Follow Sam' }));
  expect(props.onAgent).toHaveBeenCalledWith('guest');
  expect(screen.getByText('Assigned to Kai')).toBeTruthy();
  rerender(<SelectionDetails {...details} states={[]} />);
  expect(screen.queryByText(/Sam/)).toBeNull();
});

it('shows declared responsibilities and the reason for the selected task without leaking prompt fields', () => {
  const person = {
    id: 'kai',
    name: 'Kai',
    role: 'Editor',
    config: {
      toolIds: [],
      handoffAgentIds: [],
      instructions: 'private instructions',
      systemPrompt: 'private system',
      metadata: {
        responsibilities: [
          'Review drafts',
          'Check references',
          'Review drafts',
          { raw: 'private note' },
        ],
      },
    },
  };
  const item = {
    key: 'run:r',
    agentId: 'kai',
    title: 'Morning brief',
    step: 'Check citations',
    origin: 'Scheduled run',
    status: 'running',
    approval: false,
  };
  const props = { ...controls(), person, agent: floor.agents[0], item };
  const { rerender, container } = render(<SelectionDetails {...props} />);
  expect(screen.getByText('Editor')).toBeVisible();
  expect(screen.getByText('Check citations')).toBeVisible();
  expect(screen.getByText('Scheduled run')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Show staff record for Kai' }));
  expect(screen.getByText('Review drafts')).toBeVisible();
  expect(screen.getByText('Check references')).toBeVisible();
  expect(container.textContent).not.toContain('private');
  fireEvent.click(screen.getByRole('button', { name: 'Back to activity' }));
  rerender(
    <SelectionDetails {...props} item={{ ...item, approval: true, status: 'Awaiting approval' }} />
  );
  expect(screen.getByText(/decision is needed/i)).toBeVisible();
  expect(screen.queryByText('Scheduled run')).toBeNull();
  rerender(
    <SelectionDetails
      {...props}
      person={{ id: 'next', name: 'New agent' }}
      item={undefined}
      stale
    />
  );
  expect(screen.queryByText('Review drafts')).toBeNull();
  expect(screen.queryByText('Idle')).toBeNull();
  expect(screen.getByText('Updates delayed')).toBeVisible();
});

it('separates observed position and intended destination until the selected agent settles', () => {
  const props = { ...controls(), person: { name: 'Kai', id: 'kai' }, agent: floor.agents[0] };
  const map = {
    ...floor,
    rooms: [
      { ...floor.rooms[0], bounds: { x: 0, y: 0, width: 4, height: 7 } },
      {
        ...floor.rooms[0],
        id: 'lobby',
        name: 'Lobby',
        bounds: { x: 4, y: 0, width: 3, height: 7 },
      },
    ],
  };
  const target = { x: 1, y: 3 };
  const state = {
    agentId: 'sprite',
    visit: { purpose: 'desk' as const, reducedMotion: false },
    targetPoint: target,
    targetObjectId: 'desk',
  };
  const inputs = { ...props, floor: map, states: [state], marker: { x: 6, y: 1 } };
  const { rerender } = render(<SelectionDetails {...inputs} settledTile={() => undefined} />);
  expect(screen.getByText('Level 1 · Lobby')).toBeVisible();
  expect(screen.getByText('Heading to')).toBeVisible();
  expect(screen.getByText('Studio · Workstation')).toBeVisible();
  rerender(<SelectionDetails {...inputs} settledTile={() => target} />);
  expect(screen.queryByText('Heading to')).toBeNull();
  expect(screen.queryByText(/Lobby/)).toBeNull();
  expect(screen.getByText('Level 1 · Studio')).toBeVisible();
  expect(screen.getByText('At workstation')).toBeVisible();
  rerender(
    <SelectionDetails {...props} states={[]} travelling location="Crossing campus to Level 2" />
  );
  expect(screen.queryByText('At workstation')).toBeNull();
  expect(screen.getByText('Crossing campus to Level 2')).toBeVisible();
});

it('shows a furniture activity only after arrival and clears it for incoming work', () => {
  const state = {
    agentId: 'sprite',
    targetPoint: { x: 2, y: 2 },
    visit: {
      purpose: 'break' as const,
      reducedMotion: false,
      interaction: {
        objectId: 'desk',
        point: { x: 2, y: 2 },
        direction: 'up' as const,
        action: 'idle' as const,
        offsetPx: { x: 0, y: 0 },
        furniture: {
          id: 'coffee',
          group: 'pantry' as const,
          label: 'Make coffee',
          message: 'Break',
          contact: 'front' as const,
          animation: 'idle' as const,
        },
      },
    },
  };
  const props = {
    ...controls(),
    person: { id: 'kai', name: 'Kai', objective: 'Lead research' },
    agent: floor.agents[0],
    states: [state],
    settledTile: () => state.targetPoint,
  };
  const { rerender } = render(<SelectionDetails {...props} />);
  expect(screen.getByText('Make coffee')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Show staff record for Kai' }));
  expect(screen.getByText('Lead research')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Back to activity' }));
  rerender(<SelectionDetails {...props} travelling />);
  expect(screen.getByText('On break')).toBeVisible();
  rerender(
    <SelectionDetails
      {...props}
      settledTile={() => undefined}
      item={{
        key: 'run:now',
        agentId: 'kai',
        title: 'New work',
        status: 'running',
        approval: false,
      }}
    />
  );
  expect(screen.queryByText(/Make coffee/)).toBeNull();
  expect(screen.getByText('running')).toBeVisible();
});
