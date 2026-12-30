import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ObservatoryRuntimeSurface from './ObservatoryRuntimeSurface';
import publishedLayout from '../layouts/publishedLayout.json';
import type { ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import type { ObservatoryGameCanvasProps } from '../components/ObservatoryGameCanvas';
import {
  OBSERVATORY_AGENT_VISUAL_STATE_EVENT,
  type ObservatoryAgentVisualStateEventDetail,
} from '../engine/rendering/agentVisualState';

vi.mock('next/dynamic', () => ({ default: () => () => null }));
const renderCanvas = vi.hoisted(() =>
  vi.fn<(props: { layout: ObservatoryLayoutDocument }) => null>(() => null)
);
vi.mock('../components/ObservatoryGameCanvas', () => ({ default: renderCanvas }));

describe('Observatory builder background activity', () => {
  const frames: ObservatoryAgentVisualStateEventDetail[] = [];
  const recordFrame = (event: Event) => {
    frames.push((event as CustomEvent<ObservatoryAgentVisualStateEventDetail>).detail);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    frames.length = 0;
    renderCanvas.mockClear();
    window.localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ layout: publishedLayout }),
      })
    );
    window.addEventListener(OBSERVATORY_AGENT_VISUAL_STATE_EVENT, recordFrame);
  });

  afterEach(() => {
    cleanup();
    window.removeEventListener(OBSERVATORY_AGENT_VISUAL_STATE_EVENT, recordFrame);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shares existing desks across workflows without overlaying duplicate furniture', async () => {
    await act(async () => {
      render(
        <ObservatoryRuntimeSurface
          mode="embed"
          agents={Array.from({ length: 8 }, (_, index) => ({
            id: `agent-${index}`,
            name: `Agent ${index}`,
          }))}
          runs={[
            { id: 'run', status: 'running', workflowId: 'shared' },
            { id: 'run-other', status: 'running', workflowId: 'other' },
          ]}
        />
      );
    });
    const map = renderCanvas.mock.calls.at(-1)![0].layout.world.maps[0];
    expect(map.objects).toHaveLength(publishedLayout.world.maps[0].objects.length);
    expect(map.agents.every((agent) => agent.status === 'idle' && !agent.runtime?.runId)).toBe(
      true
    );
    const targets = map.agents.map((agent) => agent.runtime?.targetObjectId);
    expect(new Set(targets).size).toBe(8);
    for (const id of targets)
      expect(map.objects.find((object) => object.id === id)?.runtime?.role).toBe('workstation');
  });

  it('starts roaming on load without sample events claiming idle agents', async () => {
    await act(async () => {
      render(<ObservatoryRuntimeSurface mode="builder" />);
    });
    for (let tick = 0; tick < 20; tick += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_600);
      });
    }

    const movingAgents = new Set(
      frames.flatMap((frame) =>
        frame.agents
          .filter((agent) => agent.movementKey?.startsWith('ambient'))
          .map((agent) => agent.agentId)
      )
    );
    expect(movingAgents).toEqual(new Set(['agent:atlas', 'agent:byte', 'agent:clio']));
    const roomIds = new Set(publishedLayout.world.maps[0].rooms.map((room) => room.id));
    expect(
      frames
        .flatMap((frame) => frame.agents)
        .every((agent) => !agent.targetRoomId || roomIds.has(agent.targetRoomId))
    ).toBe(true);
  });

  it('Set blocking preserves the same aisle as the placement preview', async () => {
    const layout = structuredClone(publishedLayout) as unknown as ObservatoryLayoutDocument;
    const map = layout.world.maps[0];
    layout.world.maps = [map];
    map.size = { width: 9, height: 12 };
    layout.world.grid.size = map.size;
    map.rooms = [
      {
        id: 'studio',
        name: 'Studio',
        kind: 'workspace',
        bounds: { x: 0, y: 0, ...map.size },
        floorAssetId: map.defaultFloorAssetId,
      },
    ];
    map.agents = [];
    map.stairs = [];
    // Only the central plant on this row allows passage.
    map.objects = [1, 2, 3, 4, 5, 6, 7].map((x) => ({
      id: 'plant' + x,
      roomId: 'studio',
      assetId: 'furniture:1-modern-office-singles-48x48:modern-office-small-office-plant',
      position: { x, y: 5 },
      size: { width: 1, height: 1 },
      blocksMovement: x !== 4,
    }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ layout }) }));
    await act(async () => {
      render(<ObservatoryRuntimeSurface mode="builder" />);
    });

    const canvas = () => renderCanvas.mock.calls.at(-1)![0] as ObservatoryGameCanvasProps;
    const floor = () => canvas().layout!.world.maps[0];
    const plant = () => floor().objects.find((o) => o.id === 'plant4')!;
    expect(plant().blocksMovement).toBe(false);
    act(() => canvas().onSelectionChange!({ kind: 'object', label: 'Plant', id: 'plant4' }));
    act(() => canvas().onSelectedObjectToggleBlocksMovement!());
    expect(plant().blocksMovement).toBe(false);
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
    act(() => canvas().onSelectionChange!({ kind: 'object', label: 'Plant', id: 'plant3' }));
    act(() => canvas().onSelectedObjectCollisionSizeApply!({ width: 2, height: 1 }));
    expect(floor().objects.find((o) => o.id === 'plant3')?.size?.width).toBe(1);
    act(() => canvas().onSelectedObjectToggleBlocksMovement!());
    expect(floor().objects.find((o) => o.id === 'plant3')?.blocksMovement).toBe(false);
    act(() => canvas().onSelectionChange!({ kind: 'object', label: 'Plant', id: 'plant4' }));
    act(() => canvas().onSelectedObjectToggleBlocksMovement!());
    expect(plant().blocksMovement).toBe(true);
  });

  it('keeps a two-tap row in preview until the endpoint, then undoes every copy together', async () => {
    const layout = structuredClone(publishedLayout);
    layout.world.maps[0].objects = [];
    layout.world.maps[0].agents = [];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ layout }) }));
    await act(async () => {
      render(<ObservatoryRuntimeSurface mode="builder" />);
    });
    const canvas = () => renderCanvas.mock.calls.at(-1)![0] as ObservatoryGameCanvasProps;
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Quick tray');
    click('Place Visitor sign-in table');
    click('Repeat placement');
    act(() => canvas().onGridClick!({ x: 9, y: 4 }));
    act(() => canvas().onGridHover!({ x: 15, y: 4 }));
    expect(canvas().placementPreview?.objects).toHaveLength(16);
    expect(canvas().layout!.world.maps[0].objects).toHaveLength(0);
    act(() => canvas().onGridClick!({ x: 15, y: 4 }));
    expect(canvas().layout!.world.maps[0].objects).toHaveLength(16);
    expect(screen.getByText(/4 selected · 16 parts/)).toBeTruthy();
    click('Undo');
    expect(canvas().layout!.world.maps[0].objects).toHaveLength(0);
    click('Redo');
    expect(canvas().layout!.world.maps[0].objects).toHaveLength(16);
  });

  it('scopes tools to the builder and cancels quick placement on tool changes', async () => {
    await act(async () => {
      render(<ObservatoryRuntimeSurface mode="builder" />);
    });
    const canvas = () => renderCanvas.mock.calls.at(-1)![0] as ObservatoryGameCanvasProps;
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.getByRole('navigation', { name: 'Builder tools' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Quick-access furniture' })).toBeNull();
    const before = canvas().layout!.world.maps[0].objects;
    click('Quick tray');
    const tray = screen.getByRole('group', { name: 'Quick-access furniture' });
    fireEvent.click(tray.querySelector('button')!);
    expect(canvas().placementActive).toBe(true);
    expect(canvas().enableMovementTest).toBe(false);
    click('Test');
    expect(canvas().placementActive).toBe(false);
    expect(canvas().enableMovementTest).toBe(true);
    expect(canvas().layout!.world.maps[0].objects).toEqual(before);
    click('Furnish');
    click('Collapse panel');
    expect(screen.getByRole('button', { name: 'Expand panel' })).toBeTruthy();
    click('Build');
    expect(screen.getByRole('button', { name: 'Collapse panel' })).toBeTruthy();
  });

  it('switches canvas framing and locks both camera controls without editing', async () => {
    await act(async () => {
      render(<ObservatoryRuntimeSurface mode="builder" />);
    });
    const before = renderCanvas.mock.calls.at(-1)![0].layout;
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Compact' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lock camera' }));
    expect(renderCanvas.mock.calls.at(-1)![0]).toMatchObject({
      allowPan: false,
      allowZoom: false,
      initialZoom: 'fit',
      presentation: 'viewerCompact',
      layout: before,
    });
    expect(screen.getByRole('button', { name: 'Compact', pressed: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lock camera', pressed: true })).toBeTruthy();
  });

  it('rotates a multi-selection with one undo history entry', async () => {
    await act(async () => {
      render(<ObservatoryRuntimeSurface mode="builder" />);
    });
    const canvas = () => renderCanvas.mock.calls.at(-1)![0] as ObservatoryGameCanvasProps;
    const parts = () => canvas().layout!.world.maps[0].objects.slice(0, 2);
    fireEvent.click(screen.getByRole('button', { name: 'Multi-select' }));
    for (const part of parts()) {
      act(() => canvas().onSelectionChange?.({ kind: 'object', label: part.assetId, id: part.id }));
    }
    expect(screen.getByText(/2 selected/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rotate artwork' }));
    expect(parts().map((o) => o.render?.quarterTurns)).toEqual([1, 1]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(parts().every((o) => !o.render?.quarterTurns)).toBe(true);
    expect(canvas().batchObjects).toBeUndefined();
  });

  it('pauses new activity and resumes it without editing the layout', async () => {
    await act(async () => {
      render(<ObservatoryRuntimeSurface mode="builder" />);
    });
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause roaming' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    const pausedFrames = frames.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_400);
    });
    expect(frames).toHaveLength(pausedFrames);

    fireEvent.click(screen.getByRole('button', { name: 'Resume roaming' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    const resumedFrames = frames.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_600);
    });
    expect(frames.length).toBeGreaterThan(resumedFrames);
  });
});
