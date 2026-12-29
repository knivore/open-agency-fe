import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { officeActivity, type Progress } from './activity';
import { WorkFlow } from './WorkFlow';

afterEach(cleanup);
const people = [
  { id: 'a', name: 'Ada' },
  { id: 'b', name: 'Bea' },
];
const workflow = {
  id: 'brief',
  name: 'Brief',
  nodes: [
    { id: 'start', node_type: 'task', name: 'Research', agent_id: 'a' },
    { id: 'now', node_type: 'task', name: 'Draft', agent_id: 'b' },
    { id: 'end', node_type: 'task', name: 'Release', agent_id: 'a' },
    { id: 'other', node_type: 'task', name: 'Private unrelated node' },
  ],
  edges: [
    { id: '1', source_node_id: 'start', target_node_id: 'now' },
    { id: '2', source_node_id: 'now', target_node_id: 'end', condition: 'private branch logic' },
    { id: '3', source_node_id: 'now', target_node_id: 'end' },
    { id: '4', source_node_id: 'now', target_node_id: 'now' },
    { id: '5', source_node_id: 'now', target_node_id: 'deleted' },
  ],
};
function current(progress?: Progress) {
  const events = progress ? new Map([['run', progress]]) : new Map();
  return officeActivity(
    people,
    [workflow],
    [{ id: 'run', workflowId: 'brief', currentNodeId: 'now', status: 'running' }],
    [],
    events
  ).work[0];
}
const view = {
  find: (id: string) => people.find((p) => p.id === id)?.name,
  location: (id: string) => (id === 'a' ? 'Level 2' : undefined),
  onFollow: vi.fn(),
};

it('shows only direct configured neighbours and labels optional routes without claiming they ran', () => {
  const item = current();
  const { container } = render(<WorkFlow item={item} {...view} />);
  expect(screen.getByText('Research')).toBeVisible();
  expect(screen.getAllByText('Release')).toHaveLength(1);
  expect(screen.getByText('Possible next')).toBeVisible();
  expect(container.textContent).not.toMatch(/private|complete|handoff/i);
  expect(JSON.stringify(item)).not.toMatch(/private/i);
  fireEvent.click(screen.getAllByRole('button', { name: /Ada.*Level 2/ })[0]);
  expect(view.onFollow).toHaveBeenCalledWith('a');
  expect(screen.queryByRole('button', { name: /Bea/ })).toBeNull();
});
it('keeps an explicit transfer visible without stale dependencies after the owner changes', () => {
  const edge = {
    sequence: 3,
    from: 'b',
    to: 'a',
    completed: true,
    timestamp: '2026-01-01T00:00:00Z',
  };
  const item = current({ sequence: 3, agentId: 'a', handoff: edge, timestamp: edge.timestamp });
  const { container, rerender } = render(<WorkFlow item={item} {...view} />);
  expect(screen.getByText('Handoff complete')).toBeVisible();
  expect(container.textContent).toContain('Ada');
  expect(container.textContent).toContain('Bea');
  expect(container.textContent).not.toContain('Research');
  rerender(<WorkFlow item={{ ...item, handoff: undefined }} {...view} />);
  expect(container).toBeEmptyDOMElement();
});
