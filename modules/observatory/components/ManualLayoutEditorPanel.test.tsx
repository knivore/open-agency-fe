import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ManualLayoutEditorPanel from './ManualLayoutEditorPanel';
import published from '../layouts/publishedLayout.json';
import { cloneObservatoryLayout } from '../engine/world/layoutEditing';
import type { ObservatoryLayoutDocument } from '../engine/world/layoutTypes';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ entries: [], layout: published }) })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('selects a room without adding furniture and auto-places the complete desk only on request', async () => {
  const layout = cloneObservatoryLayout(published as ObservatoryLayoutDocument);
  layout.world.maps[0].objects = [];
  layout.world.maps[0].agents = [];
  const onLayoutChange = vi.fn();
  await act(async () => {
    render(<ManualLayoutEditorPanel layout={layout} onLayoutChange={onLayoutChange} />);
  });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search manifest assets' }), {
    target: { value: 'wide white desk front' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Add to' }), {
    target: { value: 'room:level-1-common-work' },
  });
  expect(onLayoutChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Auto-place in room' }));
  expect(onLayoutChange).toHaveBeenCalledTimes(1);
  const objects = (onLayoutChange.mock.calls[0][0] as ObservatoryLayoutDocument).world.maps[0]
    .objects;
  expect(objects).toHaveLength(2);
  expect(objects[1].runtime).toEqual({ role: 'surface-trim', targetObjectId: objects[0].id });
  expect(objects.every((object) => object.roomId === 'room:level-1-common-work')).toBe(true);
});

it('retains a picked surface across filters and applies it only to the chosen room', async () => {
  const layout = cloneObservatoryLayout(published as ObservatoryLayoutDocument);
  const onLayoutChange = vi.fn();
  const onPaletteSelectionChange = vi.fn();
  await act(async () => {
    render(
      <ManualLayoutEditorPanel
        layout={layout}
        onLayoutChange={onLayoutChange}
        onPaletteSelectionChange={onPaletteSelectionChange}
      />
    );
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Theme' }), { target: { value: 'all' } });
  fireEvent.click(document.querySelector<HTMLButtonElement>('[data-group-id^="floors:"] button')!);
  const floor = onPaletteSelectionChange.mock.calls.at(-1)![0];
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nonexistent-item-name' } });
  expect(screen.getByRole('button', { name: 'Clear selection' })).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: 'Add to' }), {
    target: { value: layout.world.maps[0].rooms[1].id },
  });
  expect(onLayoutChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Apply floor to room' }));
  const rooms = onLayoutChange.mock.calls[0][0].world.maps[0].rooms;
  expect(rooms[1].floorAssetId).toBe(floor.assetId);
  expect(rooms[0]).toEqual(layout.world.maps[0].rooms[0]);
});

it('keeps filters across tools and makes an empty search recoverable without editing', async () => {
  const onLayoutChange = vi.fn();
  await act(async () => {
    render(
      <ManualLayoutEditorPanel
        layout={published as ObservatoryLayoutDocument}
        onLayoutChange={onLayoutChange}
      />
    );
  });
  const search = () => screen.getByRole('searchbox', { name: 'Search manifest assets' });
  fireEvent.change(search(), { target: { value: 'nonexistent-item-name' } });
  expect(screen.getByText('No matching assets')).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Layout' }), { button: 0 });
  expect(screen.getByRole('button', { name: 'Deploy' })).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Assets' }), { button: 0 });
  expect((search() as HTMLInputElement).value).toBe('nonexistent-item-name');
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect((search() as HTMLInputElement).value).toBe('');
  expect(onLayoutChange).not.toHaveBeenCalled();
});
