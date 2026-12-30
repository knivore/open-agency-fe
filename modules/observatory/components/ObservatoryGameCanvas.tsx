'use client';

import { type Actions } from '../builder/ArrangementControls';
import type { CanvasPreview } from '../builder/arrange';
import { Minus, Plus, Scan, ScanSearch } from 'lucide-react';
import type { DoorwayPlan } from '../engine/world/doorGuide';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ObservatoryGridHandlers,
  ObservatoryCanvasGridClick,
  ObservatoryCanvasSelection,
} from '@/modules/observatory/engine/selection';
import type {
  ObservatoryGameHandle,
  ObservatoryGameOptions,
} from '@/modules/observatory/engine/OfficeGame';
import { createObservatoryGame } from '@/modules/observatory/engine/OfficeGame';
import type { ObservatoryCameraState } from '@/modules/observatory/engine/scenes/OfficeScene';
import type { ObservatoryOfficeMapViewFilter } from '@/modules/observatory/engine/rendering/officeMapRenderer';
import { getObservatoryLayoutFootprint } from '@/modules/observatory/engine/world/layoutFootprint';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';
import styles from './ObservatoryGameCanvas.module.css';
import { cameraProjection } from '../engine/rendering/cameraProjection';
import type { ObservatoryObject } from '../engine/world/layoutTypes';
import { paletteDragType } from '../engine/world/placementPreview';
import type { OfficeWalkthroughProgress } from '../engine/rendering/officeWalkthrough';
import { createGameUpdateKey } from './gameUpdateKey';
import { InspectorPortal, CanvasInspector } from './CanvasInspector';
import { PlacementOverlay } from './PlacementOverlay';

export interface ObservatoryGameCanvasProps extends ObservatoryGridHandlers {
  liveCamera?: import('../engine/rendering/liveCamera').LiveCamera;
  liveStates?: import('../engine/rendering/agentVisualState').ObservatoryAgentVisualState[];
  viewportHeight?: string;
  enableMovementTest?: boolean;
  movementTarget?: HTMLElement | null;
  doorwayPreview?: DoorwayPlan | null;
  walkabilityCells?: Array<{ x: number; y: number }>;
  inspectorTarget?: HTMLElement | null;
  arrangementActions?: Actions;
  placementPreview?: CanvasPreview | null;
  previewPaletteDrop?: (
    point: ObservatoryCanvasGridClick
  ) => (CanvasPreview & { issue: string | null }) | null;
  onPreviewExit?: () => void;
  selectedSetupSize?: number;
  editWholeSetup?: boolean;
  onEditWholeSetupChange?: (value: boolean) => void;
  activeWallEditRoomId?: string | null;
  activeWallEditRoomLabel?: string | null;
  activeWallEditTool?: 'door' | 'floor' | 'opening' | 'paint' | 'tile';
  activeWallEditWallAssetId?: string | null;
  activeWallEditDoorCount?: number;
  activeWallEditOpeningCount?: number;
  placementActive?: boolean;
  allowPan?: boolean;
  allowZoom?: boolean;
  enableAmbientAutoplay?: boolean;
  initialZoom?: number | 'fit' | null;
  layout?: ObservatoryLayoutDocument;
  onActiveWallEditClose?: () => void;
  onActiveWallEditToolChange?: (tool: 'door' | 'floor' | 'opening' | 'paint' | 'tile') => void;
  onAssetDrop?: (assetId: string, point: ObservatoryCanvasGridClick) => void;
  batchObjects?: ObservatoryObject[];
  onSelectedObjectClose?: () => void;
  onSelectedObjectDuplicate?: () => void;
  onSelectedObjectDelete?: () => void;
  onSelectedObjectMove?: (direction: 'up' | 'down' | 'left' | 'right') => void;
  onSelectedObjectCollisionSizeApply?: (size: { width: number; height: number }) => void;
  onSelectedObjectCollisionSizeReset?: () => void;
  onSelectedObjectOffsetApply?: (offset: { x: number; y: number }) => void;
  onSelectedObjectOffsetReset?: () => void;
  onSelectedObjectRenderSizeApply?: (size: { width: number; height: number }) => void;
  onSelectedObjectRenderSizeReset?: () => void;
  onSelectedObjectScaleApply?: (scale: number) => void;
  onSelectedObjectToggleBlocksMovement?: () => void;
  onSelectedRoomBoundsApply?: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => void;
  onSelectedRoomClose?: () => void;
  onSelectedRoomDelete?: () => void;
  onSelectedRoomFloorApply?: () => void;
  onSelectedRoomFloorSelect?: (assetId: string) => void;
  onSelectedRoomWallApply?: () => void;
  onSelectedRoomWallBrushSelect?: (assetId: string) => void;
  onSelectedRoomWallEditToggle?: () => void;
  onSelectionChange?: (selection: ObservatoryCanvasSelection) => void;
  presentation?: 'builder' | 'viewer' | 'viewerCompact' | 'viewerFull';
  selectedAgentId?: string | null;
  selectedObjectId?: string | null;
  selectedObjectBaseHeightPx?: number | null;
  selectedObjectBaseWidthPx?: number | null;
  selectedObjectBlocksMovement?: boolean;
  selectedObjectCollisionHeight?: number | null;
  selectedObjectCollisionWidth?: number | null;
  selectedObjectLabel?: string | null;
  selectedObjectOffsetX?: number | null;
  selectedObjectOffsetY?: number | null;
  selectedObjectPositionLabel?: string | null;
  selectedObjectRenderHeightPx?: number | null;
  selectedObjectRenderWidthPx?: number | null;
  selectedRoomDoorCount?: number;
  selectedRoomFloorLabel?: string | null;
  selectedRoomFloorOptions?: Array<{ label: string; value: string }>;
  selectedRoomFloorValue?: string | null;
  selectedRoomId?: string | null;
  selectedRoomLabel?: string | null;
  selectedRoomOpeningCount?: number;
  selectedRoomPositionLabel?: string | null;
  selectedRoomRows?: number | null;
  selectedRoomSizeLabel?: string | null;
  selectedRoomWallLabel?: string | null;
  selectedRoomWallBrushOptions?: Array<{ label: string; value: string }>;
  selectedRoomWallBrushValue?: string | null;
  selectedRoomCols?: number | null;
  selectedRoomX?: number | null;
  selectedRoomY?: number | null;
  showWallEditOverlay?: boolean;
  showDebugCoordinates?: boolean;
  viewFilter?: ObservatoryOfficeMapViewFilter;
}

export default function ObservatoryGameCanvas(props: ObservatoryGameCanvasProps) {
  const {
    liveCamera,
    liveStates,
    viewportHeight,
    enableMovementTest = false,
    movementTarget = null,
    doorwayPreview,
    walkabilityCells,
    arrangementActions,
    onPreviewExit,
    placementPreview: clickPreview = null,
    previewPaletteDrop,
    activeWallEditRoomId = null,
    activeWallEditTool = 'opening',
    activeWallEditWallAssetId = null,
    placementActive = false,
    allowPan = true,
    allowZoom = true,
    enableAmbientAutoplay = false,
    initialZoom = null,
    layout,
    onGridClick,
    onAssetDrop,
    batchObjects,
    onGridHover,
    onRoomResizeCommit,
    onSelectionDrag,
    onSelectionChange,
    presentation = 'builder',
    selectedAgentId = null,
    selectedObjectId = null,
    selectedRoomId = null,
    showWallEditOverlay = false,
    showDebugCoordinates = true,
    viewFilter,
  } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<ObservatoryGameHandle | null>(null);
  const liveStatesRef = useRef(liveStates);
  useEffect(() => {
    liveStatesRef.current = liveStates;
    if (liveStates) gameRef.current?.updateLiveStates(liveStates);
  }, [liveStates]);
  const cameraStateRef = useRef<ObservatoryCameraState | null>(null);
  const [cameraView, setCameraView] = useState<ObservatoryCameraState | null>(null);
  const [dropTile, setDropTile] = useState<ObservatoryCanvasGridClick | null>(null);
  const tile = layout?.world.grid.tileSize ?? 48;
  // Account for camera scroll and zoom before snapping, just like Phaser's pointer events.
  const dropPreview = dropTile && previewPaletteDrop ? previewPaletteDrop(dropTile) : null;
  const dropHint = dropPreview?.hint ?? dropPreview?.issue;
  const placementPreview = dropPreview ?? clickPreview;
  const dropPoint = (event: React.DragEvent<HTMLDivElement>) => {
    if (!onAssetDrop || !cameraView || !event.dataTransfer.types.includes(paletteDragType)) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    return cameraProjection(cameraView, tile).toGrid(
      event.clientX - bounds.left - event.currentTarget.clientLeft,
      event.clientY - bounds.top - event.currentTarget.clientTop
    );
  };
  const [walkthroughAgentId, setWalkthroughAgentId] = useState('');
  const [walkthroughProgress, setWalkthroughProgress] = useState<OfficeWalkthroughProgress | null>(
    null
  );
  const [walkthroughVisits, setWalkthroughVisits] = useState<string[]>([]);
  const testAgents = layout?.world.maps[0]?.agents ?? [];
  const activeTestAgentId = testAgents.some((agent) => agent.id === walkthroughAgentId)
    ? walkthroughAgentId
    : (testAgents[0]?.id ?? '');
  const walkthroughActive =
    walkthroughProgress?.status === 'walking' || walkthroughProgress?.status === 'interacting';
  const lastCanvasSizeRef = useRef<{ height: number; width: number } | null>(null);
  const onGridClickRef = useRef(onGridClick);
  const onRoomResizeCommitRef = useRef(onRoomResizeCommit);
  const onSelectionDragRef = useRef(onSelectionDrag);
  // Phaser keeps the scene between picks. Read the current group at pointer-down.
  const footprints = useRef<Actions['boxes']>([]);
  useEffect(() => {
    footprints.current = arrangementActions?.boxes ?? [];
  }, [arrangementActions]);
  const onGridHoverRef = useRef(onGridHover);
  useEffect(() => {
    onGridHoverRef.current = onGridHover;
  }, [onGridHover]);
  const onSelectionChangeRef = useRef(onSelectionChange);
  const lastGameUpdateKeyRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cameraZoom, setCameraZoom] = useState<number | null>(null);
  const map = layout?.world.maps[0];
  const footprint = getObservatoryLayoutFootprint(layout);
  const fillsAvailableViewport =
    (presentation === 'builder' && !!viewportHeight) ||
    presentation === 'viewer' ||
    presentation === 'viewerCompact';
  const showStatus =
    !(presentation === 'builder' && viewportHeight) &&
    presentation !== 'viewer' &&
    presentation !== 'viewerCompact';
  const isBuilderPresentation = presentation === 'builder';
  const baseTileDisplayPx =
    presentation === 'viewerFull'
      ? 32
      : presentation === 'viewerCompact'
        ? 26
        : isBuilderPresentation
          ? 36
          : 28;
  const compactViewportHeight = footprint
    ? Math.min(760, Math.max(620, footprint.height * 36 + 80))
    : 640;
  const viewportStyle =
    map && footprint
      ? fillsAvailableViewport
        ? {
            '--canvas-aspect': `${Math.max(1, footprint.width)} / ${Math.max(1, footprint.height)}`,
            height:
              viewportHeight ??
              (presentation === 'viewerCompact' ? `${compactViewportHeight}px` : undefined),
            maxHeight: 'none',
            maxWidth: 'none',
          }
        : ({
            '--canvas-aspect': `${Math.max(1, footprint.width)} / ${Math.max(1, footprint.height)}`,
            maxHeight: `${Math.min(isBuilderPresentation ? 920 : 760, Math.max(isBuilderPresentation ? 420 : 320, footprint.height * baseTileDisplayPx))}px`,
            maxWidth: `${Math.min(
              presentation === 'viewerFull' ? 1280 : isBuilderPresentation ? 1460 : 1160,
              Math.max(isBuilderPresentation ? 720 : 520, footprint.width * baseTileDisplayPx)
            )}px`,
          } as CSSProperties)
      : undefined;
  const handleCameraStateChange = (state: ObservatoryCameraState) => {
    cameraStateRef.current = state;
    setCameraView(state);
    setCameraZoom((currentZoom) =>
      currentZoom !== null && Math.abs(currentZoom - state.zoom) < 0.005 ? currentZoom : state.zoom
    );
  };
  // The scene lives across selections. Forward each gesture to the latest React handler.
  const handlers = useMemo(
    () =>
      ({
        onCameraStateChange: handleCameraStateChange,
        onGridClick: (point) => onGridClickRef.current?.(point),
        selectedFootprints: () => footprints.current,
        onGridHover: (point) => onGridHoverRef.current?.(point),
        onRoomResizeCommit: (...args) => onRoomResizeCommitRef.current?.(...args),
        onSelectionDrag: (payload) => onSelectionDragRef.current?.(payload),
        onSelectionChange: (selection) => onSelectionChangeRef.current?.(selection),
      }) satisfies Partial<ObservatoryGameOptions>,
    []
  );
  const initialGameOptionsRef = useRef({
    liveCamera,
    activeWallEditRoomId,
    activeWallEditTool,
    activeWallEditWallAssetId,
    placementActive,
    allowPan,
    allowZoom,
    enableAmbientAutoplay,
    initialZoom,
    layout,
    selectedAgentId,
    selectedObjectId,
    showDebugCoordinates,
    showWallEditOverlay,
    viewFilter,
  });

  useEffect(() => {
    onGridClickRef.current = onGridClick;
  }, [onGridClick]);

  useEffect(() => {
    onSelectionChangeRef.current = (selection) => {
      if (batchObjects) {
        // Phaser selects on pointer-up before it calls React. Restore the
        // primary outline when a toggle leaves the primary item unchanged.
        gameRef.current?.updateSelection({ selectedObjectId });
        if (selection.kind !== 'object') return;
      }
      onSelectionChange?.(selection);
    };
  }, [onSelectionChange, batchObjects, selectedObjectId]);

  useEffect(() => {
    onRoomResizeCommitRef.current = onRoomResizeCommit;
  }, [onRoomResizeCommit]);

  useEffect(() => {
    onSelectionDragRef.current = onSelectionDrag;
  }, [onSelectionDrag]);

  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | undefined;

    const readContainerSize = (bounds: Pick<DOMRect, 'width' | 'height'>) => {
      return {
        width: Math.max(liveStatesRef.current ? 1 : 320, Math.floor(bounds.width)),
        height: Math.max(liveStatesRef.current ? 1 : 360, Math.floor(bounds.height)),
      };
    };

    async function mountGame() {
      if (!containerRef.current || gameRef.current) {
        return;
      }

      try {
        const initialSize = readContainerSize(containerRef.current.getBoundingClientRect());
        const initialOptions = initialGameOptionsRef.current;
        lastCanvasSizeRef.current = initialSize;
        const gameHandle = await createObservatoryGame({
          ...initialOptions,
          ...handlers,
          initialCameraState: cameraStateRef.current,
          parent: containerRef.current,
          width: initialSize.width,
          height: initialSize.height,
        });

        if (cancelled) {
          gameHandle.destroy();
          return;
        }

        gameRef.current = gameHandle;
        if (liveStatesRef.current) gameHandle.updateLiveStates(liveStatesRef.current);
        lastGameUpdateKeyRef.current = createGameUpdateKey({
          ...initialOptions,
        });
        resizeObserver = new ResizeObserver((entries) => {
          const entry = entries[0];

          if (!entry || !gameRef.current) {
            return;
          }

          const { width, height } = readContainerSize(entry.contentRect);
          const lastSize = lastCanvasSizeRef.current;

          if (lastSize?.width === width && lastSize.height === height) {
            return;
          }

          lastCanvasSizeRef.current = { height, width };
          gameRef.current.resize(width, height);
        });
        resizeObserver.observe(containerRef.current);
      } catch (caughtError) {
        if (!cancelled) {
          setError(
            caughtError instanceof Error ? caughtError.message : 'Failed to mount Observatory.'
          );
        }
      }
    }

    void mountGame();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      gameRef.current?.destroy();
      gameRef.current = null;
    };
  }, [handlers]);

  useEffect(() => {
    const nextUpdateKey = createGameUpdateKey({
      activeWallEditRoomId,
      activeWallEditTool,
      activeWallEditWallAssetId,
      placementActive,
      allowPan,
      allowZoom,
      enableAmbientAutoplay,
      initialZoom,
      layout,
      showDebugCoordinates,
      showWallEditOverlay,
      viewFilter,
    });

    if (!gameRef.current || lastGameUpdateKeyRef.current === nextUpdateKey) {
      return;
    }

    lastGameUpdateKeyRef.current = nextUpdateKey;
    gameRef.current.stopOfficeWalkthrough?.();
    gameRef.current.update({
      activeWallEditRoomId,
      activeWallEditTool,
      activeWallEditWallAssetId,
      placementActive,
      allowPan,
      allowZoom,
      enableAmbientAutoplay,
      initialZoom,
      initialCameraState: cameraStateRef.current,
      layout,
      ...handlers,
      showWallEditOverlay,
      showDebugCoordinates,
      viewFilter,
    });
  }, [
    handlers,
    activeWallEditRoomId,
    activeWallEditTool,
    activeWallEditWallAssetId,
    placementActive,
    allowPan,
    allowZoom,
    enableAmbientAutoplay,
    initialZoom,
    layout,
    showDebugCoordinates,
    showWallEditOverlay,
    viewFilter,
  ]);

  useEffect(() => {
    gameRef.current?.updateSelection({
      selectedAgentId,
      selectedObjectId,
    });
  }, [selectedAgentId, selectedObjectId]);

  return (
    <section
      className={`${styles.shell} ${presentation === 'viewer' ? styles.viewerShell : ''} ${presentation === 'viewerCompact' ? styles.viewerCompactShell : ''} ${presentation === 'viewerFull' ? styles.viewerFullShell : ''}`}
      aria-label="Observatory Phaser canvas"
    >
      <div className={styles.viewportFrame}>
        {cameraView && (
          <PlacementOverlay
            cameraView={cameraView}
            tile={tile}
            dropTile={dropTile}
            dropHint={dropHint}
            dropPreview={dropPreview}
            placementPreview={placementPreview}
            batchObjects={batchObjects}
            arrangementActions={arrangementActions}
            doorwayPreview={doorwayPreview}
            walkabilityCells={walkabilityCells}
          />
        )}
        <div
          ref={containerRef}
          onPointerLeave={onPreviewExit}
          onPointerCancel={onPreviewExit}
          onDragOver={(event) => {
            const point = dropPoint(event);
            if (!point) return;
            event.dataTransfer.dropEffect = 'copy';
            if (point.x !== dropTile?.x || point.y !== dropTile?.y) setDropTile(point);
          }}
          onDragLeave={() => setDropTile(null)}
          onDrop={(event) => {
            setDropTile(null);
            const point = dropPoint(event);
            if (point) onAssetDrop?.(event.dataTransfer.getData(paletteDragType), point);
          }}
          className={styles.viewport}
          style={viewportStyle}
          tabIndex={liveCamera ? 0 : undefined}
          role={liveCamera ? 'region' : undefined}
          aria-label={liveCamera ? 'Office camera' : undefined}
          aria-description={
            liveCamera
              ? 'Select an item, room or agent. Drag or use arrows to move, pinch, scroll or press plus and minus to zoom. Home fits the floor. Tap the stairs or press Page Up and Page Down to switch floors. D toggles automatic camera direction.'
              : undefined
          }
        />
        {allowZoom ? (
          <div className={styles.cameraHud} role="group" aria-label="Camera controls">
            {presentation === 'builder' || viewportHeight ? (
              <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label="Zoom out"
                onClick={() => gameRef.current?.adjustCamera('out')}
              >
                <Minus />
              </Button>
            ) : null}
            <span aria-live="polite">
              {cameraZoom ? Math.round(cameraZoom * 100) + '%' : 'Fit'}
            </span>
            {presentation === 'builder' || viewportHeight ? (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => gameRef.current?.adjustCamera('in')}
                >
                  <Plus />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  title="Fit floor"
                  aria-label="Fit floor"
                  onClick={() => gameRef.current?.adjustCamera('fit')}
                >
                  <Scan />
                </Button>
                {selectedObjectId || selectedRoomId ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    type="button"
                    title="Inspect selection"
                    aria-label="Inspect selection"
                    onClick={() => gameRef.current?.adjustCamera('selection')}
                  >
                    <ScanSearch />
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
        <CanvasInspector {...props} />
      </div>
      {enableMovementTest || walkthroughActive ? (
        <InspectorPortal target={movementTarget}>
          <div className={styles.movementTest} aria-label="Office movement test">
            <label>
              Test agent{' '}
              <NativeSelect
                aria-label="Walkthrough agent"
                value={activeTestAgentId}
                disabled={walkthroughActive}
                onChange={(event) => setWalkthroughAgentId(event.target.value)}
              >
                {testAgents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <button
              type="button"
              className={styles.objectHudActionSecondary}
              disabled={!cameraView || !activeTestAgentId}
              onClick={() => {
                if (walkthroughActive) {
                  gameRef.current?.stopOfficeWalkthrough();
                  return;
                }
                setWalkthroughVisits([]);
                gameRef.current?.startOfficeWalkthrough(activeTestAgentId, (progress) => {
                  setWalkthroughProgress(progress);
                  if (progress.status === 'interacting')
                    setWalkthroughVisits((visits) => [
                      ...visits,
                      `${progress.label} (${progress.point?.x}, ${progress.point?.y})`,
                    ]);
                });
              }}
            >
              {walkthroughActive ? 'Stop walkthrough' : 'Run office walkthrough'}
            </button>
            <p role="status" aria-label="Movement test progress">
              {walkthroughProgress
                ? `${walkthroughProgress.status === 'interacting' ? 'Visiting' : walkthroughProgress.status} · ${walkthroughProgress.label} · ${walkthroughProgress.completed}/${walkthroughProgress.total} stops`
                : 'Watch an agent visit every room, workstation, meeting table and coffee counter on this floor.'}
            </p>
            {walkthroughVisits.length ? (
              <details>
                <summary>Visited stops ({walkthroughVisits.length})</summary>
                <ol>
                  {walkthroughVisits.map((visit, index) => (
                    <li key={index}>{visit}</li>
                  ))}
                </ol>
              </details>
            ) : null}
          </div>
        </InspectorPortal>
      ) : null}
      {showStatus || error ? (
        <p className={`${styles.status} ${error ? styles.error : ''}`}>
          {error ??
            (allowPan || allowZoom
              ? 'Observatory Phaser 4 canvas. Drag to pan and wheel to zoom when camera controls are enabled.'
              : 'Observatory Phaser 4 canvas. Camera pan and wheel zoom are locked.')}
        </p>
      ) : null}
    </section>
  );
}
