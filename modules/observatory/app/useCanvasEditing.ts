import { useState, useMemo } from 'react';
import type { ObservatoryCanvasGridClick } from '@/modules/observatory/engine/selection';
import {
  toggleObservatoryRoomWallCellKind,
  applyDoorwayPlan,
} from '@/modules/observatory/engine/world/layoutEditing';
import { objectCollisionGridRect } from '@/modules/observatory/engine/rendering/agentBehaviorTargets';
import { observatoryAssetSourceSize } from '@/modules/observatory/engine/world/objectGeometry';
import type { BuilderSession } from './useBuilderSession';
import type { useRuntimePreview } from './useRuntimePreview';
import { arrangementGuide, selectionGuide, type Plan, commitArrangement } from '../builder/arrange';
import type { ObservatoryPlacementRequest } from '../engine/world/placementPreview';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import { stairIssues } from '../engine/world/stairs';
import { useFurnitureTray } from '../builder/Furniture';
import { selectedOfficeObjects } from '../engine/world/officeAssemblies';

export function useCanvasEditing(
  session: BuilderSession,
  preview: ReturnType<typeof useRuntimePreview>,
  isBuilderMode: boolean,
  readOnly: boolean,
  paused: boolean,
  layoutHydrated: boolean
) {
  const { layout, commitEdit } = session.history;
  const { canvasSelection, batch, setCanvasSelection, editWholeSetup } = session.selection;
  const { doorPlan, setDoorPlan, canvasWallEditRoom, canvasWallEditEnabled, canvasWallEditTool } =
    session.walls;
  const { pendingPlacement, placementPoint, paletteDrag, repeat, start, snap, gap } =
    session.placement;
  const { builderRuntimeDemo, editingMap, registryAssetsById, builderMaps } = preview;
  const [roomHudBrushState, setRoomHudBrushState] = useState<{
    floorAssetId: string | null;
    key: string;
    wallBrushAssetId: string | null;
  }>({ floorAssetId: null, key: '', wallBrushAssetId: null });
  const navigable = builderMaps?.find((m) => m.id === editingMap?.id);
  const tile = layout?.world.grid.tileSize ?? 48;
  const editable = isBuilderMode && layoutHydrated && !paused && !readOnly && !builderRuntimeDemo;
  const previewPlacement = useMemo(
    () =>
      navigable && (pendingPlacement || paletteDrag)
        ? arrangementGuide(navigable, registryAssetsById, tile)
        : () => null,
    [navigable, pendingPlacement, paletteDrag, registryAssetsById, tile]
  );
  const planPlacement = (
    request: ObservatoryPlacementRequest,
    point: ObservatoryCanvasGridClick
  ) => {
    const from = request === pendingPlacement ? (start ?? point.drag?.from) : undefined;
    const anchor = repeat && !from && request === pendingPlacement ? point : from;
    return previewPlacement(request, point, { from: anchor, gap, snap: snap && !repeat });
  };
  const layoutInspection = useMemo(() => {
    if (!builderMaps || !editingMap || !layout) return;
    const inspection = inspectObservatoryMap(
      editingMap,
      registryAssetsById,
      layout.world.grid.tileSize
    );
    for (const message of stairIssues(builderMaps, layout.world.maps.indexOf(editingMap))) {
      inspection.issues.push({ message, severity: 'error' });
    }
    return inspection;
  }, [builderMaps, editingMap, layout, registryAssetsById]);
  const canEditDoor = isBuilderMode && !paused && !readOnly && !builderRuntimeDemo;
  const guide =
    canEditDoor &&
    doorPlan &&
    doorPlan.map === editingMap &&
    canvasWallEditEnabled &&
    canvasWallEditTool === 'door' &&
    canvasWallEditRoom?.id === doorPlan.roomId &&
    !pendingPlacement
      ? doorPlan
      : null;

  const commitDoor = (single: boolean) => {
    if (!guide || !layout) return;
    const result = single
      ? toggleObservatoryRoomWallCellKind(
          layout,
          guide.map.id,
          guide.roomId,
          { ...guide.point, wallSide: guide.side },
          'door'
        )
      : applyDoorwayPlan(layout, guide);
    if (commitEdit(result)) {
      setDoorPlan(null);
      setCanvasSelection({ kind: 'room', id: guide.roomId, label: guide.from });
    }
  };
  const roomFloorOptions = useMemo(
    () =>
      Array.from(registryAssetsById.values())
        .filter((asset) => asset.category === 'floor')
        .map((asset) => ({ label: asset.label, value: asset.id })),
    [registryAssetsById]
  );
  const roomWallOptions = useMemo(
    () =>
      Array.from(registryAssetsById.values())
        .filter((asset) => asset.category === 'wall' && !asset.tags?.includes('builder-hidden'))
        .map((asset) => ({ label: asset.label, value: asset.id })),
    [registryAssetsById]
  );
  const activeWallEditRoomState = useMemo(
    () => editingMap?.rooms.find((room) => room.id === canvasWallEditRoom?.id) ?? null,
    [canvasWallEditRoom?.id, editingMap]
  );
  const selectedCanvasRoomState = useMemo(
    () =>
      canvasSelection?.kind === 'room'
        ? (editingMap?.rooms.find((room) => room.id === canvasSelection.id) ?? null)
        : null,
    [canvasSelection, editingMap]
  );
  const selectedCanvasObjectState = useMemo(
    () =>
      canvasSelection?.kind === 'object'
        ? (editingMap?.objects.find((object) => object.id === canvasSelection.id) ?? null)
        : null,
    [canvasSelection, editingMap]
  );
  const selection = useMemo(
    () =>
      editable && navigable && selectedCanvasObjectState && !canvasWallEditEnabled
        ? selectionGuide(
            navigable,
            registryAssetsById,
            tile,
            [selectedCanvasObjectState.id, ...(batch ?? [])],
            editWholeSetup
          )
        : null,
    [
      editable,
      navigable,
      selectedCanvasObjectState,
      canvasWallEditEnabled,
      registryAssetsById,
      tile,
      batch,
      editWholeSetup,
    ]
  );
  const drag = placementPoint?.drag;
  const placementPreview =
    pendingPlacement && placementPoint
      ? planPlacement(pendingPlacement, placementPoint)
      : selection &&
          placementPoint &&
          drag?.objectId &&
          drag.objectId === selectedCanvasObjectState?.id
        ? selection.move(
            { x: placementPoint.x - drag.from.x, y: placementPoint.y - drag.from.y },
            snap
          )
        : null;
  const applyArrangement = (plan: Plan) => {
    if (!editable || !editingMap || !layout) return;
    const result = commitArrangement(layout, editingMap.id, plan);
    commitEdit(result);
  };
  const tray = useFurnitureTray(isBuilderMode);
  const selectedCanvasObjectAsset = selectedCanvasObjectState
    ? registryAssetsById.get(selectedCanvasObjectState.assetId)
    : undefined;
  const selectedCanvasObjectCollisionSize = selectedCanvasObjectState
    ? objectCollisionGridRect(selectedCanvasObjectState, registryAssetsById)
    : { width: 1, height: 1 };
  const selectedCanvasObjectBaseSizePx = useMemo(() => {
    if (!selectedCanvasObjectState || !layout) {
      return null;
    }

    return observatoryAssetSourceSize(selectedCanvasObjectAsset);
  }, [layout, selectedCanvasObjectAsset, selectedCanvasObjectState]);
  const activeRoomHudState =
    selectedCanvasRoomState ?? (canvasWallEditEnabled ? activeWallEditRoomState : null);
  const nextDefaultRoomHudFloorAssetId =
    activeRoomHudState?.floorAssetId ??
    editingMap?.defaultFloorAssetId ??
    roomFloorOptions[0]?.value ??
    null;
  const activeRoomHudWallAssetId =
    activeRoomHudState &&
    roomWallOptions.some((option) => option.value === activeRoomHudState.wallAssetId)
      ? activeRoomHudState.wallAssetId
      : null;
  const nextDefaultRoomHudWallBrushAssetId =
    activeRoomHudWallAssetId ?? roomWallOptions[0]?.value ?? null;
  const roomHudBrushKey = activeRoomHudState
    ? JSON.stringify({
        floorDefault: nextDefaultRoomHudFloorAssetId,
        floorOptions: roomFloorOptions.map((option) => option.value),
        roomId: activeRoomHudState.id,
        wallDefault: nextDefaultRoomHudWallBrushAssetId,
        wallOptions: roomWallOptions.map((option) => option.value),
      })
    : '';
  const defaultRoomHudBrushState = {
    floorAssetId: nextDefaultRoomHudFloorAssetId,
    key: roomHudBrushKey,
    wallBrushAssetId: nextDefaultRoomHudWallBrushAssetId,
  };
  const activeRoomHudBrushState =
    roomHudBrushState.key === roomHudBrushKey ? roomHudBrushState : defaultRoomHudBrushState;
  const roomHudFloorAssetId = activeRoomHudBrushState.floorAssetId;
  const roomHudWallBrushAssetId = activeRoomHudBrushState.wallBrushAssetId;
  const setRoomHudFloorAssetId = (floorAssetId: string | null) => {
    setRoomHudBrushState((currentState) => ({
      ...(currentState.key === roomHudBrushKey ? currentState : defaultRoomHudBrushState),
      floorAssetId,
      key: roomHudBrushKey,
    }));
  };
  const setRoomHudWallBrushAssetId = (wallBrushAssetId: string | null) => {
    setRoomHudBrushState((currentState) => ({
      ...(currentState.key === roomHudBrushKey ? currentState : defaultRoomHudBrushState),
      key: roomHudBrushKey,
      wallBrushAssetId,
    }));
  };
  const picks = selectedCanvasObjectState ? [selectedCanvasObjectState.id, ...(batch ?? [])] : [];
  const batchObjects =
    batch && editingMap ? selectedOfficeObjects(editingMap, picks, editWholeSetup) : undefined;

  return {
    navigable,
    editable,
    planPlacement,
    layoutInspection,
    canEditDoor,
    guide,
    commitDoor,
    roomFloorOptions,
    roomWallOptions,
    activeWallEditRoomState,
    selectedCanvasRoomState,
    selectedCanvasObjectState,
    selection,
    placementPreview,
    applyArrangement,
    tray,
    selectedCanvasObjectAsset,
    selectedCanvasObjectCollisionSize,
    selectedCanvasObjectBaseSizePx,
    activeRoomHudState,
    roomHudFloorAssetId,
    roomHudWallBrushAssetId,
    setRoomHudFloorAssetId,
    setRoomHudWallBrushAssetId,
    picks,
    batchObjects,
  };
}
