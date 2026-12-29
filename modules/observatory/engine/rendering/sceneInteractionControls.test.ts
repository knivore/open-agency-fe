import { describe, expect, it } from 'vitest';

import { setupObservatorySceneInteractions } from '@/modules/observatory/engine/rendering/sceneInteractionControls';
import type { ObservatoryMap } from '@/modules/observatory/engine/world/layoutTypes';

type SceneEventName = 'gameout' | 'pointerdown' | 'pointermove' | 'pointerup' | 'wheel';

function createSceneHarness() {
  const handlers = new Map<SceneEventName, (pointer: FakePointer) => void>();
  const textUpdates: string[] = [];
  const camera = {
    height: 320,
    getBounds: () => ({
      height: 900,
      width: 900,
      x: -120,
      y: -80,
    }),
    scrollX: 100,
    scrollY: 100,
    setZoom(nextZoom: number) {
      this.zoom = nextZoom;
    },
    width: 320,
    zoom: 1,
  };
  const scene = {
    add: {
      graphics: () => ({
        clear: () => undefined,
        fillRect: () => undefined,
        fillRoundedRect: () => undefined,
        fillStyle: () => undefined,
        lineStyle: () => undefined,
        setDepth: () => ({
          clear: () => undefined,
          fillRect: () => undefined,
          fillRoundedRect: () => undefined,
          fillStyle: () => undefined,
          lineStyle: () => undefined,
          strokeRect: () => undefined,
          strokeRoundedRect: () => undefined,
        }),
        strokeRect: () => undefined,
        strokeRoundedRect: () => undefined,
      }),
      text: (_x: number, _y: number, text: string) => {
        textUpdates.push(text);
        return {
          setDepth: () => ({
            setText: (nextText: string) => textUpdates.push(nextText),
          }),
          setText: (nextText: string) => textUpdates.push(nextText),
        };
      },
      zone: () => ({
        destroy: () => undefined,
        on: () => ({
          setDepth: () => undefined,
        }),
        setDepth: () => ({
          on: () => undefined,
        }),
        setInteractive: () => ({
          setDepth: () => ({
            on: () => undefined,
          }),
        }),
        setOrigin: () => ({
          setInteractive: () => ({
            setDepth: () => ({
              on: () => undefined,
            }),
          }),
        }),
      }),
    },
    cameras: {
      main: camera,
    },
    events: {
      emit: () => undefined,
    },
    input: {
      on: (eventName: SceneEventName, handler: (pointer: FakePointer) => void) => {
        handlers.set(eventName, handler);
      },
    },
  };

  return {
    camera,
    handlers,
    scene,
    textUpdates,
  };
}

const map = {
  size: {
    height: 50,
    width: 50,
  },
} as ObservatoryMap;

const renderedMap = {
  getSelectedObjectId: () => null,
  getSelectedAgentId: () => null,
  getSelectedRoomId: () => null,
  moveSelectedAgentToGrid: () => undefined,
  selectAtWorldPoint: () => false,
  setWallEditHover: () => undefined,
};

interface FakePointer {
  deltaY: number;
  position: { x: number; y: number };
  prevPosition: { x: number; y: number };
  primaryDown: boolean;
  updateWorldPoint: () => void;
  upTime: number;
  worldX: number;
  worldY: number;
}

function createPointer(overrides: Partial<FakePointer> = {}): FakePointer {
  return {
    deltaY: -120,
    position: { x: 120, y: 120 },
    prevPosition: { x: 90, y: 90 },
    primaryDown: true,
    updateWorldPoint: () => undefined,
    upTime: 0,
    worldX: 120,
    worldY: 120,
    ...overrides,
  };
}

describe('setupObservatorySceneInteractions', () => {
  it('preserves a placement drag origin from preview through release and clears it after gameout', () => {
    const harness = createSceneHarness();
    const samples: unknown[] = [];
    setupObservatorySceneInteractions(harness.scene as never, {
      placementActive: true,
      grid: { tileSize: 16 },
      map,
      renderedMap: renderedMap as never,
      onGridHover: (p) => samples.push(p),
      onGridClick: (p) => samples.push(p),
    });
    const send = (name: SceneEventName, x: number) =>
      harness.handlers.get(name)?.(
        createPointer({ worldX: x * 16, worldY: 64, primaryDown: name !== 'pointerup' })
      );
    send('pointerdown', 2);
    send('pointermove', 8);
    send('pointerup', 8);
    const end = { x: 8, y: 4, drag: { from: { x: 2, y: 4 } } };
    expect(samples.slice(-2)).toEqual([end, end]);
    send('pointerdown', 7);
    send('gameout', 7);
    send('pointerdown', 5);
    send('pointerup', 5);
    expect(samples.at(-1)).toEqual({ x: 5, y: 4 });
  });

  it('gives an armed placement priority over existing room selection', () => {
    const harness = createSceneHarness();
    const placed: Array<{ x: number; y: number }> = [];
    setupObservatorySceneInteractions(harness.scene as never, {
      placementActive: true,
      grid: { tileSize: 16 },
      map,
      onGridClick: (point) => placed.push(point),
      renderedMap: {
        ...renderedMap,
        selectAtWorldPoint: () => {
          throw new Error('Placement must win over selection');
        },
      } as never,
      showDebugCoordinates: false,
    });
    harness.handlers.get('pointerup')?.(
      createPointer({ primaryDown: false, worldX: 48, worldY: 64 })
    );
    expect(placed).toEqual([{ x: 3, y: 4 }]);
  });
  it('previews a selected object drag and commits it once on release', () => {
    const harness = createSceneHarness();
    const movements: unknown[] = [];
    const objectMap = {
      ...map,
      rooms: [],
      objects: [
        { id: 'desk', assetId: 'desk', position: { x: 2, y: 2 }, size: { width: 2, height: 2 } },
      ],
    } as unknown as ObservatoryMap;
    setupObservatorySceneInteractions(harness.scene as never, {
      grid: { tileSize: 16 },
      map: objectMap,
      onSelectionDrag: (movement) => movements.push(movement),
      renderedMap: { ...renderedMap, getSelectedObjectId: () => 'desk' } as never,
      showDebugCoordinates: false,
    });
    harness.handlers.get('pointerdown')?.(createPointer({ worldX: 32, worldY: 32 }));
    harness.handlers.get('pointermove')?.(createPointer({ worldX: 48, worldY: 32 }));
    harness.handlers.get('pointermove')?.(createPointer({ worldX: 64, worldY: 32 }));
    expect(movements).toHaveLength(0);
    harness.handlers.get('pointerup')?.(
      createPointer({ primaryDown: false, worldX: 64, worldY: 32 })
    );
    expect(movements).toEqual([
      { from: { x: 2, y: 2 }, id: 'desk', kind: 'object', to: { x: 4, y: 2 } },
    ]);
  });
  it('drags the selection from a secondary setup and previews the delta relative to that grab point', () => {
    const harness = createSceneHarness();
    const moves: unknown[] = [];
    const hovers: unknown[] = [];
    setupObservatorySceneInteractions(harness.scene as never, {
      grid: { tileSize: 16 },
      map: {
        ...map,
        rooms: [],
        objects: [{ id: 'desk', assetId: 'desk', position: { x: 2, y: 2 } }],
      },
      renderedMap: { ...renderedMap, getSelectedObjectId: () => 'desk' } as never,
      selectedFootprints: () => [{ x: 8, y: 2, width: 2, height: 2 }],
      onGridHover: (p) => hovers.push(p),
      onSelectionDrag: (m) => moves.push(m),
    });
    harness.handlers.get('pointerdown')?.(createPointer({ worldX: 144, worldY: 32 }));
    harness.handlers.get('pointermove')?.(createPointer({ worldX: 160, worldY: 48 }));
    expect(hovers.at(-1)).toMatchObject({ drag: { objectId: 'desk', from: { x: 9, y: 2 } } });
    harness.handlers.get('pointerup')?.(
      createPointer({ worldX: 160, worldY: 48, primaryDown: false })
    );
    expect(moves).toEqual([
      { id: 'desk', kind: 'object', from: { x: 9, y: 2 }, to: { x: 10, y: 3 } },
    ]);
  });

  it('drags by visible art outside its footprint without stealing an existing pan', () => {
    const harness = createSceneHarness();
    const movements: unknown[] = [];
    setupObservatorySceneInteractions(harness.scene as never, {
      grid: { tileSize: 16 },
      map: {
        ...map,
        rooms: [],
        objects: [{ id: 'plant', assetId: 'plant', position: { x: 2, y: 2 } }],
      } as ObservatoryMap,
      onSelectionDrag: (movement) => movements.push(movement),
      renderedMap: {
        ...renderedMap,
        getSelectedObjectId: () => 'plant',
        getSelectedObjectBounds: () => ({ x: 32, y: 16, width: 16, height: 32 }),
      } as never,
    });
    for (const worldX of [0, 32]) {
      harness.handlers.get('pointerdown')?.(createPointer({ worldX, worldY: 16 }));
      harness.handlers.get('pointermove')?.(createPointer({ worldX: 32, worldY: 32 }));
      harness.handlers.get('pointerup')?.(
        createPointer({ primaryDown: false, worldX: 64, worldY: 32 })
      );
    }
    expect(movements).toEqual([
      { from: { x: 2, y: 1 }, id: 'plant', kind: 'object', to: { x: 4, y: 2 } },
    ]);
  });
  it('ignores drag panning and wheel zooming when camera controls are locked', () => {
    const harness = createSceneHarness();

    setupObservatorySceneInteractions(harness.scene as never, {
      allowPan: false,
      allowZoom: false,
      grid: { tileSize: 16 },
      map,
      renderedMap: renderedMap as never,
      showDebugCoordinates: false,
    });

    harness.handlers.get('pointermove')?.(createPointer());
    harness.handlers.get('wheel')?.(createPointer());

    expect(harness.camera.scrollX).toBe(100);
    expect(harness.camera.scrollY).toBe(100);
    expect(harness.camera.zoom).toBe(1);
    expect(harness.textUpdates).toHaveLength(0);
  });

  it('keeps drag panning and wheel zooming active when controls are enabled', () => {
    const harness = createSceneHarness();

    setupObservatorySceneInteractions(harness.scene as never, {
      allowPan: true,
      allowZoom: true,
      grid: { tileSize: 16 },
      map,
      renderedMap: renderedMap as never,
      showDebugCoordinates: true,
    });

    harness.handlers.get('pointermove')?.(createPointer());
    harness.handlers.get('wheel')?.(createPointer());

    expect(harness.camera.scrollX).toBe(70);
    expect(harness.camera.scrollY).toBe(70);
    expect(harness.camera.zoom).toBeCloseTo(1.045);
    expect(harness.textUpdates.at(-1)).toBe('grid: -, - | zoom: 1.04');
  });

  it('clamps panning against the active camera bounds instead of zero-based world bounds', () => {
    const harness = createSceneHarness();

    setupObservatorySceneInteractions(harness.scene as never, {
      allowPan: true,
      allowZoom: false,
      grid: { tileSize: 16 },
      map,
      renderedMap: renderedMap as never,
      showDebugCoordinates: false,
    });

    harness.camera.scrollX = -110;
    harness.camera.scrollY = -70;
    harness.handlers.get('pointermove')?.(
      createPointer({
        position: { x: 160, y: 160 },
        prevPosition: { x: 90, y: 90 },
      })
    );

    expect(harness.camera.scrollX).toBe(-120);
    expect(harness.camera.scrollY).toBe(-80);
  });

  it('selects inspectable rendered entities from pointer-up world coordinates', () => {
    const harness = createSceneHarness();
    const selectedPoints: Array<{ x: number; y: number }> = [];

    setupObservatorySceneInteractions(harness.scene as never, {
      allowPan: true,
      allowZoom: false,
      grid: { tileSize: 16 },
      map,
      onGridClick: () => {
        throw new Error('grid click should not run after selecting an inspectable entity');
      },
      renderedMap: {
        ...renderedMap,
        selectAtWorldPoint: (point: { x: number; y: number }) => {
          selectedPoints.push(point);
          return true;
        },
      } as never,
      showDebugCoordinates: false,
    });

    harness.handlers.get('pointerup')?.(
      createPointer({
        primaryDown: false,
        upTime: 10,
        worldX: 48,
        worldY: 64,
      })
    );

    expect(selectedPoints).toEqual([{ x: 48, y: 64 }]);
  });
});
