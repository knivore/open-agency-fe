import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { SelectionDetails } from './SelectionDetails';

afterEach(cleanup);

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
