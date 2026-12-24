import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { paletteDragType } from '../engine/world/placementPreview';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ObservatoryGameCanvas from '@/modules/observatory/components/ObservatoryGameCanvas';
import { createObservatoryGame } from '@/modules/observatory/engine/OfficeGame';
import sampleLayout from '@/modules/observatory/engine/world/sampleLayout.json';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';

vi.mock('@/modules/observatory/engine/OfficeGame', () => ({
  createObservatoryGame: vi.fn(),
}));

class ResizeObserverMock {
  disconnect = vi.fn();
  observe = vi.fn();
  unobserve = vi.fn();
}

describe('ObservatoryGameCanvas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  it('snaps palette drops from the zoomed camera origin, ignoring external drag data', async () => {
    const drop = vi.fn();
    vi.mocked(createObservatoryGame).mockResolvedValue({
      destroy: vi.fn(),
      resize: vi.fn(),
      update: vi.fn(),
      updateSelection: vi.fn(),
      getSelectionOverlayState: vi.fn(),
    } as never);
    const { unmount } = render(
      <ObservatoryGameCanvas
        layout={sampleLayout as ObservatoryLayoutDocument}
        onAssetDrop={drop}
      />
    );
    await waitFor(() => expect(createObservatoryGame).toHaveBeenCalledTimes(1));
    const options = vi.mocked(createObservatoryGame).mock.calls[0][0];
    const tile = sampleLayout.world.grid.tileSize;
    act(() =>
      options.onCameraStateChange?.({
        zoom: 0.5,
        scrollX: 0,
        scrollY: 0,
        viewX: 2 * tile,
        viewY: tile,
      })
    );
    const dataTransfer = { types: [paletteDragType], getData: () => 'decor:plant' };
    // jsdom has no DragEvent constructor. Use explicit mouse coordinates.
    const dispatch = (types: string[]) => {
      const event = new MouseEvent('drop', {
        bubbles: true,
        clientX: tile + 1,
        clientY: tile * 1.5 + 1,
      });
      Object.defineProperty(event, 'dataTransfer', { value: { ...dataTransfer, types } });
      fireEvent(options.parent, event);
    };
    dispatch(['text/plain']);
    expect(drop).not.toHaveBeenCalled();
    dispatch([paletteDragType]);
    expect(drop).toHaveBeenCalledWith('decor:plant', { x: 4, y: 4 });
    unmount();
  });

  it('updates canvas selection without rebuilding the Phaser scene', async () => {
    const gameHandle = {
      destroy: vi.fn(),
      game: {},
      getSelectionOverlayState: vi.fn(),
      resize: vi.fn(),
      update: vi.fn(),
      updateSelection: vi.fn(),
    };
    vi.mocked(createObservatoryGame).mockResolvedValue(gameHandle as never);

    const { rerender } = render(
      <ObservatoryGameCanvas
        layout={sampleLayout as ObservatoryLayoutDocument}
        selectedAgentId={null}
        selectedObjectId={null}
      />
    );

    await waitFor(() => expect(createObservatoryGame).toHaveBeenCalledTimes(1));

    rerender(
      <ObservatoryGameCanvas
        layout={sampleLayout as ObservatoryLayoutDocument}
        selectedAgentId="agent:atlas"
        selectedObjectId={null}
      />
    );

    await waitFor(() =>
      expect(gameHandle.updateSelection).toHaveBeenLastCalledWith({
        selectedAgentId: 'agent:atlas',
        selectedObjectId: null,
      })
    );
    expect(gameHandle.update).not.toHaveBeenCalled();

    rerender(
      <ObservatoryGameCanvas
        layout={sampleLayout as ObservatoryLayoutDocument}
        selectedAgentId={null}
        selectedObjectId="object:desk"
      />
    );

    await waitFor(() =>
      expect(gameHandle.updateSelection).toHaveBeenLastCalledWith({
        selectedAgentId: null,
        selectedObjectId: 'object:desk',
      })
    );
    expect(gameHandle.update).not.toHaveBeenCalled();

    rerender(
      <ObservatoryGameCanvas
        layout={sampleLayout as ObservatoryLayoutDocument}
        selectedAgentId={null}
        selectedObjectId={null}
      />
    );

    await waitFor(() =>
      expect(gameHandle.updateSelection).toHaveBeenLastCalledWith({
        selectedAgentId: null,
        selectedObjectId: null,
      })
    );
    expect(gameHandle.update).not.toHaveBeenCalled();
  });
});
