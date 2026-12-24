import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { AgentDetails } from './AgentDetails';
import { useAgentContext } from './useAgentContext';

afterEach(cleanup);

const agent = {
  id: 'sprite',
  name: 'Kai',
  assetId: 'character',
  status: 'idle' as const,
  position: { x: 0, y: 0 },
  runtime: { targetObjectId: 'desk' },
};
const floor: ObservatoryMap = {
  id: 'first',
  name: 'Level 1 - Office',
  size: { width: 10, height: 4 },
  defaultFloorAssetId: 'base',
  agents: [agent],
  rooms: ['Studio', 'Library'].map((name, index) => ({
    id: name,
    name,
    kind: 'workspace',
    bounds: { x: index * 5, y: 0, width: 5, height: 4 },
  })),
  objects: [{ id: 'desk', assetId: 'desk', position: { x: 1, y: 0 } }],
};

function fixture() {
  const points = new Map([[agent.id, { x: 6, y: 1 }]]);
  const task = {
    key: 'run:1',
    agentId: 'kai',
    runId: '1',
    title: 'Triage',
    approval: false,
    status: 'running',
    history: [{ sequence: 3, label: 'Task started' }],
  };
  return {
    camera: { markers: () => points },
    floor,
    ids: new Map([[agent.id, 'kai']]),
    personId: 'kai',
    now: 1000,
    selectedKey: task.key,
    work: [
      task,
      { ...task, key: 'run:2', title: 'Investigate', runId: '2' },
      { ...task, key: 'run:3', title: 'Other', agentId: 'other', runId: '3' },
    ],
    following: true,
    onPause: vi.fn(),
    onInspect: vi.fn(),
  };
}

it('records observed room entries before selection and never infers movement from assigned seats', () => {
  const options = fixture();
  const initialProps: Parameters<typeof useAgentContext>[0] = { ...options, personId: undefined };
  const { result, rerender } = renderHook(useAgentContext, { initialProps });
  expect(result.current).toBeUndefined();
  rerender({ ...options, now: 2000 });
  expect(result.current?.visits).toEqual([expect.objectContaining({ room: 'Library', at: 1000 })]);
  options.camera.markers().clear();
  rerender({ ...options, now: 3000 });
  expect(result.current?.visits).toHaveLength(1);
  options.camera.markers().set(agent.id, { x: 4.99, y: 1 });
  rerender({ ...options, now: 4000 });
  expect(result.current?.visits.map((visit) => visit.room)).toEqual(['Studio', 'Library']);
  rerender({ ...options, now: 5000, floor: { ...floor, id: 'next', name: 'Level 2' } });
  expect(result.current?.visits[0]).toMatchObject({ level: 'Level 2', room: 'Studio' });
  rerender({ ...options, personId: 'another' });
  expect(result.current?.visits).toEqual([]);
});

it('uses a settled sprite’s actual tile when its camera marker crosses a room boundary', () => {
  const options = fixture();
  const camera = { ...options.camera, settledTile: () => ({ x: 4, y: 1 }) };
  const { result } = renderHook(useAgentContext, { initialProps: { ...options, camera } });
  expect(result.current?.visits[0].room).toBe('Studio');
  expect(camera.markers().get(agent.id)).toEqual({ x: 6, y: 1 });
});

it('retains only eight recent visits and keeps them in newest-first order', () => {
  const options = fixture();
  const { result, rerender } = renderHook(useAgentContext, { initialProps: options });
  for (let i = 1; i <= 15; i++) {
    options.camera.markers().set(agent.id, { x: i % 2 ? 0 : 5, y: 1 });
    rerender({ ...options, now: i * 1000 + 1000 });
  }
  expect(result.current?.visits).toHaveLength(8);
  expect(result.current?.visits[0].at).toEqual(16000);
});

it('switches live tasks, preserves the selected run when following and can inspect the home desk', () => {
  const options = fixture();
  const { result, rerender } = renderHook(useAgentContext, { initialProps: options });
  const props = {
    floor,
    agent,
    item: options.work[0],
    person: { id: 'kai', name: 'Kai' },
    travelling: false,
    onObject: vi.fn(),
  };
  const panel = render(<AgentDetails {...props} context={result.current} />);
  expect(screen.getByText('Task started')).toBeVisible();
  expect(screen.getByRole('option', { name: /Investigate/ })).toBeVisible();
  expect(screen.queryByRole('option', { name: /Other/ })).toBeNull();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'run:2' } });
  expect(options.onInspect).toHaveBeenCalledWith('run:2', 'kai');
  fireEvent.click(screen.getByRole('button', { name: 'View station' }));
  expect(props.onObject).toHaveBeenCalledWith('desk');
  fireEvent.click(screen.getByRole('button', { name: 'Pause follow' }));
  expect(options.onPause).toHaveBeenCalledOnce();
  rerender({ ...options, following: false });
  panel.rerender(<AgentDetails {...props} context={result.current} />);
  fireEvent.click(screen.getByRole('button', { name: 'Follow agent' }));
  expect(options.onInspect).toHaveBeenLastCalledWith('run:1', 'kai');
  fireEvent.click(screen.getByText('Movement history (1)'));
  expect(screen.getByText('Library')).toBeVisible();
});
