import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FloorDirectory } from './FloorDirectory';

afterEach(cleanup);

it('finds an item by room and sends the exact selection when two items have the same name', () => {
  const select = vi.fn();
  const groups = {
    Agents: () => [],
    Work: () => [],
    Items: vi.fn(() =>
      ['Reception', 'Lounge'].map((room) => ({
        id: room,
        title: 'Sofa',
        detail: room,
        selected: room === 'Reception',
        select: () => select(room),
      }))
    ),
  };
  render(<FloorDirectory groups={groups} />);
  expect(groups.Items).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Items' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'lounge' } });
  expect(screen.queryByText('Reception')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Sofa Lounge/ }));
  expect(select).toHaveBeenCalledWith('Lounge');
  fireEvent.click(screen.getByRole('button', { name: 'Work' }));
  expect(screen.getByRole('searchbox')).toHaveValue('');
  expect(screen.getByRole('status')).toHaveTextContent('No active work.');
});
