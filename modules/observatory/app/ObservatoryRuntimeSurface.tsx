'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { Magnet } from 'lucide-react';
import type { RunSessionSummary } from '@/types/runtime';
import type { WorkflowDefinition } from '@/types/workflows';
import ObservatoryGameCanvas from '@/modules/observatory/components/ObservatoryGameCanvas';
import { moveObservatoryRoom } from '@/modules/observatory/engine/world/layoutEditing';
import { Button } from '@/components/library/shadcn/button';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';
import { useBuilderSession } from './useBuilderSession';
import { createRepoPublishedLayout, useRuntimeLayoutStorage } from './useRuntimeLayoutStorage';
import { useBuilderPanels } from './useBuilderPanels';
import { useRuntimeEvents } from './useRuntimeEvents';
import { useRuntimePreview } from './useRuntimePreview';
import { useAgentVisuals } from './useAgentVisuals';
import { useCanvasEditing } from './useCanvasEditing';
import { createRoomActions } from './roomActions';
import { createPlacementActions } from './placementActions';
import { createObjectActions } from './objectActions';
import styles from './ObservatoryRuntimeSurface.module.css';
import builder from './BuilderToolbar.module.css';
import { ObservatoryViewerControls, PublishedLayoutEmptyState } from './ViewerControls';
import { BuilderToolbar, BuilderTools } from '../builder/BuilderTools';
import { observatoryObjectGroup } from '../engine/world/officeAssemblies';
import { QuickTray } from '../builder/Furniture';
import { PlacementBar } from '../builder/ArrangementControls';
import { BuilderPanel } from './BuilderPanel';
import { SelectionDrawer } from './SelectionDrawer';

const AssetPackSummary = dynamic(
  () => import('@/modules/observatory/components/AssetPackSummary'),
  { ssr: false }
);

export interface ObservatoryRuntimeSurfaceProps {
  agents?: ObservatoryRuntimeAgentSource[];
  compact?: boolean;
  builderActions?: ReactNode;
  mode?: 'builder' | 'viewer' | 'embed';
  readOnly?: boolean;
  layoutSource?: 'repo' | 'storedOrRepo';
  runtimeObjectOverlays?: boolean;
  runtimeContext?: ObservatoryRuntimeRunContext[];
  runtimePreviewMode?: ObservatoryRuntimePreviewMode;
  runs?: RunSessionSummary[];
  useLayoutAgentsWhenEmpty?: boolean;
}

export type ObservatoryRuntimePreviewMode = 'historical' | 'live';

export interface ObservatoryRuntimeAgentSource {
  assignedWorkflows?: Array<{
    id: string;
    name?: string | null;
  }>;
  id: string;
  name: string;
  role?: string | null;
  description?: string | null;
}

export interface ObservatoryRuntimeRunContext {
  events: ObservatoryRuntimeEventContext[];
  logs: string[];
  run: RunSessionSummary;
  workflow: WorkflowDefinition | null;
}

export interface ObservatoryRuntimeEventContext {
  agentId?: string | null;
  eventType: string;
  message: string;
  sequence: number;
  taskId?: string | null;
  timestamp?: string | null;
}

export default function ObservatoryRuntimeSurface(props: ObservatoryRuntimeSurfaceProps) {
  const {
    compact = false,
    layoutSource = 'storedOrRepo',
    mode,
    builderActions,
    readOnly = false,
  } = props;
  const resolvedMode = mode ?? (compact || readOnly ? 'embed' : 'builder');
  const isBuilderMode = resolvedMode === 'builder';
  const isViewerMode = resolvedMode === 'viewer';
  const isEmbedMode = resolvedMode === 'embed';
  const session = useBuilderSession(isBuilderMode, createRepoPublishedLayout);
  const panels = useBuilderPanels(isBuilderMode, session.selection.canvasSelection);
  const {
    builderAgentActivityEnabled,
    canvasColumn,
    scrollCanvasIntoView,
    setHistoryTarget,
    testTarget,
    builderCameraLocked,
    inspectorTarget,
    assetPackOpen,
    setAssetPackOpen,
  } = panels;
  const events = useRuntimeEvents(readOnly);
  const storage = useRuntimeLayoutStorage(session.history, isBuilderMode, layoutSource);
  const { newerDeployment } = storage;
  const preview = useRuntimePreview(props, session, resolvedMode);
  useAgentVisuals(
    preview,
    events.state,
    isViewerMode || (isBuilderMode && builderAgentActivityEnabled)
  );
  const editor = useCanvasEditing(
    session,
    preview,
    isBuilderMode,
    readOnly,
    events.paused,
    storage.layoutHydrated
  );
  const rooms = createRoomActions(session, preview, editor, isBuilderMode);
  const placements = createPlacementActions(
    session,
    preview,
    editor,
    isBuilderMode,
    scrollCanvasIntoView
  );
  const objects = createObjectActions(session, preview, editor, isBuilderMode);
  const { layout, canUndo, canRedo, beginGesture, endGesture, undo, redo, commitEdit } =
    session.history;
  const { tool, showWalkability, collapsed, setCollapsed, inspecting, chooseTool } = session.tools;
  const {
    canvasSelection,
    setCanvasSelection,
    editWholeSetup,
    setEditWholeSetup,
    clearBuilderSelection,
    handleCanvasSelectionChange,
  } = session.selection;
  const {
    setDoorPlan,
    canvasWallEditRoom,
    canvasWallEditEnabled,
    canvasWallEditTool,
    setCanvasWallEditTool,
  } = session.walls;
  const { builderCanvasPresentation, setBuilderCanvasPresentation, setBuilderRuntimeDemoId } =
    session.preview;
  const {
    pendingPlacement,
    setPlacementPoint,
    paletteDrag,
    repeat,
    setRepeat,
    start,
    setStart,
    snap,
    setSnap,
    gap,
    setGap,
  } = session.placement;

  const { selection } = editor;

  const objectTools = isBuilderMode && editor.selectedCanvasObjectState ? objects : undefined;
  const roomTools = isBuilderMode && editor.activeRoomHudState ? rooms : undefined;
  return (
    <section
      className={`${styles.shell} ${isBuilderMode ? builder.shell : ''} ${compact || isEmbedMode ? styles.compact : ''} ${isViewerMode || isEmbedMode ? styles.viewerShell : ''}`}
      onPointerDownCapture={isBuilderMode ? beginGesture : undefined}
      onPointerUpCapture={isBuilderMode ? endGesture : undefined}
      onPointerCancelCapture={isBuilderMode ? endGesture : undefined}
      aria-label="Observatory runtime surface"
    >
      {isViewerMode ? (
        <ObservatoryViewerControls
          layerFilter={preview.viewerLayerFilter}
          onMapChange={preview.setViewerMapId}
          onLayerFilterChange={preview.setViewerLayerFilter}
          onRoomFilterChange={preview.setViewerRoomFilter}
          onSearchChange={preview.setViewerSearch}
          maps={preview.viewerMaps.map((map) => ({ id: map.id, name: map.name }))}
          roomFilter={preview.viewerRoomFilter}
          search={preview.viewerSearch}
          selectedMapId={preview.selectedViewerMapId}
        />
      ) : null}

      {isBuilderMode ? (
        <BuilderToolbar
          tool={tool}
          preview={!!preview.builderRuntimeDemo}
          viewerMaps={preview.viewerMaps}
          selectedViewerMapId={preview.selectedViewerMapId}
          setViewerMapId={(id) => {
            preview.setViewerMapId(id);
            clearBuilderSelection();
          }}
          canUndo={canUndo}
          canRedo={canRedo}
          undo={undo}
          redo={redo}
          setHistoryTarget={setHistoryTarget}
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          trayVisible={editor.tray.visible}
          onToggleTray={() => {
            setBuilderCanvasPresentation('builder');
            editor.tray.toggle();
          }}
          onPublish={() => chooseTool('publish')}
          draftSaveStatus={storage.draftSaveStatus}
        >
          {newerDeployment &&
          layout?.world.id === newerDeployment.world.id &&
          (layout?.metadata?.version ?? 0) < (newerDeployment.metadata?.version ?? 0) ? (
            <button
              className={styles.button}
              type="button"
              onClick={() => placements.updateLayout(newerDeployment)}
            >
              Load newer deployment · v{newerDeployment.metadata?.version}
            </button>
          ) : null}
        </BuilderToolbar>
      ) : null}
      <div
        className={`${styles.grid} ${isViewerMode || isEmbedMode ? styles.viewerGrid : builder.grid}`}
        data-collapsed={isBuilderMode ? collapsed : undefined}
      >
        {isBuilderMode && <BuilderTools tool={tool} onChoose={chooseTool} />}
        {/* The saved draft can reuse the bundled map ID. Resolve it before
            Phaser starts so a late import cannot mount the original hit zones. */}
        {isBuilderMode && !storage.layoutHydrated ? (
          <div className={styles.emptyState} role="status">
            Loading building…
          </div>
        ) : preview.renderedLayout ? (
          <div
            className={[styles.canvasColumn, isBuilderMode && builder.stage]
              .filter(Boolean)
              .join(' ')}
            ref={canvasColumn}
          >
            <ObservatoryGameCanvas
              batchObjects={editor.batchObjects}
              arrangementActions={
                selection && editWholeSetup && inspecting && !pendingPlacement && !paletteDrag
                  ? {
                      boxes: selection.boxes,
                      snap,
                      onSnap: () => setSnap(!snap),
                      onDuplicate: objects.duplicate,
                      onClose: clearBuilderSelection,
                      onArrange: (action) => editor.applyArrangement(selection.arrange(action)),
                    }
                  : undefined
              }
              onPreviewExit={() => setPlacementPoint(null)}
              onAssetDrop={
                editor.editable && !canvasWallEditEnabled
                  ? (assetId, point) => {
                      // Never deserialize a dropped object. Resolve the local pack entry
                      // and run the same collision and attachment rules as click placement.
                      const asset = preview.registryAssetsById.get(assetId);
                      if (!asset || (asset.category !== 'decor' && asset.category !== 'furniture'))
                        return;
                      placements.moveSelectedObjectToGrid(point, {
                        kind: 'asset',
                        assetId,
                        label: asset.label,
                      });
                    }
                  : undefined
              }
              enableMovementTest={isBuilderMode && !preview.builderRuntimeDemo && tool === 'test'}
              movementTarget={isBuilderMode && !collapsed && tool === 'test' ? testTarget : null}
              viewportHeight={
                isBuilderMode && builderCanvasPresentation === 'builder'
                  ? 'var(--builder-height)'
                  : undefined
              }
              key={preview.selectedViewerMapId}
              activeWallEditRoomId={canvasWallEditEnabled ? (canvasWallEditRoom?.id ?? null) : null}
              activeWallEditDoorCount={
                canvasWallEditEnabled ? (editor.activeWallEditRoomState?.wallDoors?.length ?? 0) : 0
              }
              activeWallEditRoomLabel={
                canvasWallEditEnabled ? (canvasWallEditRoom?.label ?? null) : null
              }
              activeWallEditTool={canvasWallEditTool}
              activeWallEditWallAssetId={
                canvasWallEditTool === 'floor'
                  ? (editor.roomHudFloorAssetId ??
                    editor.activeWallEditRoomState?.floorAssetId ??
                    preview.editingMap?.defaultFloorAssetId ??
                    editor.roomFloorOptions[0]?.value ??
                    null)
                  : (editor.roomHudWallBrushAssetId ?? editor.roomWallOptions[0]?.value ?? null)
              }
              activeWallEditOpeningCount={
                canvasWallEditEnabled ? countRoomWallOpenings(editor.activeWallEditRoomState) : 0
              }
              allowPan={isEmbedMode ? false : isViewerMode ? true : !builderCameraLocked}
              allowZoom={isEmbedMode ? false : isViewerMode ? true : !builderCameraLocked}
              enableAmbientAutoplay={false}
              initialZoom={isBuilderMode ? 'fit' : isViewerMode ? 0.85 : null}
              layout={preview.renderedLayout}
              onActiveWallEditClose={rooms.returnToRoomSelectModeFromCanvas}
              onActiveWallEditToolChange={(tool) => {
                setDoorPlan(null);
                setCanvasWallEditTool(tool);
              }}
              onGridClick={
                isBuilderMode && !preview.builderRuntimeDemo && (inspecting || pendingPlacement)
                  ? placements.moveSelectedObjectToGrid
                  : undefined
              }
              onSelectedObjectClose={isBuilderMode ? () => setCanvasSelection(null) : undefined}
              onSelectedObjectDuplicate={objectTools?.duplicate}
              onSelectedObjectDelete={objectTools?.remove}
              onSelectedObjectMove={objectTools?.nudge}
              onSelectedObjectCollisionSizeApply={objectTools?.setCollisionSize}
              onSelectedObjectCollisionSizeReset={objectTools?.resetCollisionSize}
              onSelectedObjectOffsetApply={objectTools?.setRenderOffset}
              onSelectedObjectOffsetReset={objectTools?.resetRenderOffset}
              onSelectedObjectRenderSizeApply={objectTools?.setRenderSize}
              onSelectedObjectRenderSizeReset={objectTools?.resetRenderSize}
              onSelectedObjectScaleApply={objectTools?.setScale}
              onSelectedObjectToggleBlocksMovement={objectTools?.toggleBlocking}
              onRoomResizeCommit={
                isBuilderMode && inspecting && !canvasWallEditEnabled
                  ? rooms.resizeRoomFromCanvas
                  : undefined
              }
              onSelectedRoomBoundsApply={roomTools?.updateSelectedRoomBounds}
              onSelectedRoomClose={isBuilderMode ? rooms.closeSelectedRoomHudFromCanvas : undefined}
              onSelectedRoomDelete={roomTools?.deleteSelectedRoom}
              onSelectedRoomFloorApply={roomTools?.applySelectedRoomFloorFromCanvas}
              onSelectedRoomFloorSelect={isBuilderMode ? editor.setRoomHudFloorAssetId : undefined}
              onSelectedRoomWallApply={roomTools?.applySelectedRoomWallFromCanvas}
              onSelectedRoomWallBrushSelect={
                isBuilderMode ? editor.setRoomHudWallBrushAssetId : undefined
              }
              onSelectedRoomWallEditToggle={roomTools?.toggleSelectedRoomWallEdit}
              onGridHover={
                editor.editable && pendingPlacement
                  ? setPlacementPoint
                  : selection && inspecting
                    ? (p) => setPlacementPoint(p.drag?.objectId ? p : null)
                    : undefined
              }
              doorwayPreview={editor.guide}
              walkabilityCells={showWalkability ? editor.layoutInspection?.walkable : undefined}
              placementActive={Boolean(pendingPlacement)}
              placementPreview={editor.placementPreview}
              previewPaletteDrop={
                paletteDrag
                  ? (point) =>
                      editor.planPlacement(
                        { kind: 'asset', assetId: paletteDrag, label: paletteDrag },
                        point
                      )
                  : undefined
              }
              onSelectionDrag={
                editor.editable && inspecting && !pendingPlacement && !canvasWallEditEnabled
                  ? ({ id, kind, from, to }) => {
                      if (!layout) return;
                      const map = preview.editingMap;
                      if (!map) return;
                      setPlacementPoint(null);
                      if (kind === 'object') {
                        if (selection && id === editor.selectedCanvasObjectState?.id)
                          editor.applyArrangement(
                            selection.move({ x: to.x - from.x, y: to.y - from.y }, snap)
                          );
                        return;
                      }
                      const room = map.rooms.find((candidate) => candidate.id === id);
                      const result = room
                        ? moveObservatoryRoom(layout, map.id, id, {
                            x: room.bounds.x + to.x - from.x,
                            y: room.bounds.y + to.y - from.y,
                          })
                        : null;
                      if (result) {
                        commitEdit(result);
                      }
                    }
                  : undefined
              }
              onSelectionChange={
                isEmbedMode || (isBuilderMode && (tool === 'test' || !!preview.builderRuntimeDemo))
                  ? undefined
                  : (selection) => handleCanvasSelectionChange(preview.editingMap, selection)
              }
              presentation={
                isViewerMode || isEmbedMode ? 'viewerCompact' : builderCanvasPresentation
              }
              selectedAgentId={
                !isEmbedMode && canvasSelection?.kind === 'agent' ? canvasSelection.id : null
              }
              selectedObjectId={
                isBuilderMode && !canvasWallEditEnabled
                  ? (editor.selectedCanvasObjectState?.id ?? null)
                  : null
              }
              selectedObjectBaseHeightPx={editor.selectedCanvasObjectBaseSizePx?.height ?? null}
              selectedObjectBaseWidthPx={editor.selectedCanvasObjectBaseSizePx?.width ?? null}
              selectedObjectBlocksMovement={
                editor.selectedCanvasObjectState?.blocksMovement ?? true
              }
              selectedObjectCollisionHeight={editor.selectedCanvasObjectCollisionSize.height}
              selectedObjectCollisionWidth={editor.selectedCanvasObjectCollisionSize.width}
              inspectorTarget={isBuilderMode ? inspectorTarget : null}
              selectedObjectLabel={
                editor.selectedCanvasObjectAsset?.label ??
                editor.selectedCanvasObjectState?.assetId ??
                null
              }
              selectedSetupSize={
                layout && editor.selectedCanvasObjectState
                  ? observatoryObjectGroup(preview.editingMap!, editor.selectedCanvasObjectState.id)
                      .length
                  : 1
              }
              editWholeSetup={editWholeSetup}
              onEditWholeSetupChange={setEditWholeSetup}
              selectedObjectOffsetX={editor.selectedCanvasObjectState?.render?.offsetPx?.x ?? 0}
              selectedObjectOffsetY={editor.selectedCanvasObjectState?.render?.offsetPx?.y ?? 0}
              selectedObjectPositionLabel={
                editor.selectedCanvasObjectState
                  ? `${editor.selectedCanvasObjectState.position.x},${editor.selectedCanvasObjectState.position.y}`
                  : null
              }
              selectedObjectRenderHeightPx={
                editor.selectedCanvasObjectState?.render?.sizePx?.height ??
                editor.selectedCanvasObjectBaseSizePx?.height ??
                null
              }
              selectedObjectRenderWidthPx={
                editor.selectedCanvasObjectState?.render?.sizePx?.width ??
                editor.selectedCanvasObjectBaseSizePx?.width ??
                null
              }
              selectedRoomDoorCount={
                editor.selectedCanvasRoomState?.wallDoors?.length ??
                editor.activeWallEditRoomState?.wallDoors?.length ??
                0
              }
              selectedRoomFloorLabel={
                editor.selectedCanvasRoomState
                  ? (preview.registryAssetsById.get(
                      editor.selectedCanvasRoomState.floorAssetId ??
                        preview.editingMap?.defaultFloorAssetId ??
                        ''
                    )?.label ??
                    (editor.selectedCanvasRoomState.floorAssetId
                      ? editor.selectedCanvasRoomState.floorAssetId
                      : 'Map default'))
                  : editor.activeWallEditRoomState
                    ? (preview.registryAssetsById.get(
                        editor.activeWallEditRoomState.floorAssetId ??
                          preview.editingMap?.defaultFloorAssetId ??
                          ''
                      )?.label ??
                      (editor.activeWallEditRoomState.floorAssetId
                        ? editor.activeWallEditRoomState.floorAssetId
                        : 'Map default'))
                    : null
              }
              selectedRoomFloorOptions={editor.roomFloorOptions}
              selectedRoomFloorValue={editor.roomHudFloorAssetId}
              selectedRoomId={
                isBuilderMode
                  ? (editor.selectedCanvasRoomState?.id ??
                    (canvasWallEditEnabled ? (editor.activeWallEditRoomState?.id ?? null) : null))
                  : null
              }
              selectedRoomLabel={
                editor.selectedCanvasRoomState?.name ??
                (canvasWallEditEnabled ? (canvasWallEditRoom?.label ?? null) : null)
              }
              selectedRoomOpeningCount={
                editor.selectedCanvasRoomState
                  ? countRoomWallOpenings(editor.selectedCanvasRoomState)
                  : countRoomWallOpenings(editor.activeWallEditRoomState)
              }
              selectedRoomPositionLabel={
                editor.selectedCanvasRoomState
                  ? `${editor.selectedCanvasRoomState.bounds.x},${editor.selectedCanvasRoomState.bounds.y}`
                  : editor.activeWallEditRoomState
                    ? `${editor.activeWallEditRoomState.bounds.x},${editor.activeWallEditRoomState.bounds.y}`
                    : null
              }
              selectedRoomRows={
                editor.selectedCanvasRoomState?.bounds.height ??
                editor.activeWallEditRoomState?.bounds.height ??
                null
              }
              selectedRoomSizeLabel={
                editor.selectedCanvasRoomState
                  ? `${editor.selectedCanvasRoomState.bounds.width}x${editor.selectedCanvasRoomState.bounds.height}`
                  : editor.activeWallEditRoomState
                    ? `${editor.activeWallEditRoomState.bounds.width}x${editor.activeWallEditRoomState.bounds.height}`
                    : null
              }
              selectedRoomCols={
                editor.selectedCanvasRoomState?.bounds.width ??
                editor.activeWallEditRoomState?.bounds.width ??
                null
              }
              selectedRoomWallLabel={
                editor.selectedCanvasRoomState
                  ? (preview.registryAssetsById.get(
                      editor.selectedCanvasRoomState.wallAssetId ?? ''
                    )?.label ??
                    editor.selectedCanvasRoomState.wallAssetId ??
                    'None')
                  : editor.activeWallEditRoomState
                    ? (preview.registryAssetsById.get(
                        editor.activeWallEditRoomState.wallAssetId ?? ''
                      )?.label ??
                      editor.activeWallEditRoomState.wallAssetId ??
                      'None')
                    : null
              }
              selectedRoomWallBrushOptions={editor.roomWallOptions}
              selectedRoomWallBrushValue={editor.roomHudWallBrushAssetId}
              selectedRoomX={
                editor.selectedCanvasRoomState?.bounds.x ??
                editor.activeWallEditRoomState?.bounds.x ??
                null
              }
              selectedRoomY={
                editor.selectedCanvasRoomState?.bounds.y ??
                editor.activeWallEditRoomState?.bounds.y ??
                null
              }
              showWallEditOverlay={canvasWallEditEnabled}
              showDebugCoordinates={isBuilderMode && !builderCameraLocked}
              viewFilter={preview.canvasViewFilter}
            />
            {isBuilderMode && builderCanvasPresentation === 'builder' && (
              <div className={builder.context}>
                <Magnet size={15} aria-hidden />
                <span>{canvasSelection?.label ?? 'Snap to grid'}</span>
              </div>
            )}
            {isBuilderMode &&
              editor.tray.visible &&
              builderCanvasPresentation === 'builder' &&
              !preview.builderRuntimeDemo && (
                <QuickTray
                  tray={editor.tray}
                  assets={preview.registryAssetsById}
                  onPlace={placements.requestPlacement}
                  disabled={events.paused || !storage.layoutHydrated}
                  onBrowse={() => chooseTool('furnish')}
                  activeId={
                    pendingPlacement?.kind === 'setup' ? pendingPlacement.setup.id : undefined
                  }
                />
              )}
            {isBuilderMode && pendingPlacement ? (
              <PlacementBar
                label={pendingPlacement.label}
                plan={editor.placementPreview}
                repeat={repeat}
                gap={gap}
                snap={snap}
                anchored={!!start}
                onSnap={() => setSnap(!snap)}
                onGap={setGap}
                onRepeat={() => {
                  setStart(undefined);
                  setPlacementPoint(null);
                  setRepeat(!repeat);
                }}
                onCancel={clearBuilderSelection}
              />
            ) : null}
            {isBuilderMode && preview.builderRuntimeDemo && (
              <Button
                className={builder.exit}
                size="sm"
                onClick={() => setBuilderRuntimeDemoId('none')}
              >
                Exit preview
              </Button>
            )}
          </div>
        ) : (
          <PublishedLayoutEmptyState
            issues={storage.viewerLayoutIssues}
            status={storage.viewerLayoutStatus}
          />
        )}
        {isBuilderMode && (
          <BuilderPanel
            compact={compact}
            readOnly={readOnly}
            builderActions={builderActions}
            panels={panels}
            session={session}
            storage={storage}
            preview={preview}
            events={events}
            editor={editor}
            onDuplicate={objects.duplicate}
            onUpdateLayout={placements.updateLayout}
            onPlacementRequest={placements.requestPlacement}
          />
        )}
      </div>
      {isBuilderMode && assetPackOpen ? (
        <div
          className={styles.drawerBackdrop}
          onClick={() => setAssetPackOpen(false)}
          role="presentation"
        >
          <aside
            className={styles.drawer}
            aria-label="Observatory asset pack drawer"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className={styles.drawerHeader}>
              <div>
                <h3 className={styles.drawerTitle}>Asset Pack Debug</h3>
                <p className={styles.debugDescription}>
                  Registry coverage, frame inspector, and character action metadata.
                </p>
              </div>
              <button
                className={`${styles.button} ${styles.buttonSecondary}`}
                onClick={() => setAssetPackOpen(false)}
                type="button"
              >
                Close
              </button>
            </div>
            <div className={styles.drawerBody}>
              <AssetPackSummary />
            </div>
          </aside>
        </div>
      ) : null}
      {!isEmbedMode &&
      preview.renderedLayout &&
      canvasSelection &&
      (!isBuilderMode || canvasSelection.kind === 'agent') ? (
        <SelectionDrawer
          logAdapter={preview.inspectionLogAdapter}
          layout={preview.renderedLayout}
          onClose={() => setCanvasSelection(null)}
          selection={canvasSelection}
        />
      ) : null}
    </section>
  );
}

function countRoomWallOpenings(
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number] | null | undefined
) {
  return (room?.wallOpenings?.length ?? 0) + (room?.wallEdgeOpenings?.length ?? 0);
}
