import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';
import {
  cloneObservatoryLayout,
  setObservatoryRoomFloorCellAsset,
  setObservatoryRoomWallCellAsset,
  toggleObservatoryRoomWallTile,
  toggleObservatoryRoomWallCellKind,
} from '@/modules/observatory/engine/world/layoutEditing';
import type { ObservatoryCanvasGridClick } from '@/modules/observatory/engine/selection';
import { pointInRoom } from '@/modules/observatory/engine/world/roomShape';
import type { BuilderSession } from './useBuilderSession';
import type { useRuntimePreview } from './useRuntimePreview';
import type { useCanvasEditing } from './useCanvasEditing';
import type { ObservatoryPlacementRequest } from '../engine/world/placementPreview';
import { commitArrangement } from '../builder/arrange';
import { planDoorway } from '../engine/world/doorGuide';

export function createPlacementActions(
  session: BuilderSession,
  preview: ReturnType<typeof useRuntimePreview>,
  editor: ReturnType<typeof useCanvasEditing>,
  isBuilderMode: boolean,
  scrollCanvasIntoView: () => void
) {
  const { layout, setLayout, setCanvasEditResult, commitEdit } = session.history;
  const { tool, inspecting, chooseTool } = session.tools;
  const { batch, setBatch, setCanvasSelection, setEditWholeSetup, clearBuilderSelection } =
    session.selection;
  const {
    setDoorPlan,
    canvasWallEditRoom,
    setCanvasWallEditRoom,
    canvasWallEditEnabled,
    setCanvasWallEditEnabled,
    canvasWallEditTool,
  } = session.walls;
  const { setBuilderCanvasPresentation } = session.preview;
  const {
    pendingPlacement,
    setPendingPlacement,
    setPlacementPoint,
    repeat,
    start,
    setStart,
    stopPlacement,
  } = session.placement;
  const { editingMap, registryAssetsById } = preview;
  const {
    editable,
    planPlacement,
    canEditDoor,
    roomWallOptions,
    roomHudFloorAssetId,
    roomHudWallBrushAssetId,
  } = editor;
  const updateLayout = (nextLayout: ObservatoryLayoutDocument) => {
    setLayout(cloneObservatoryLayout(nextLayout));
    stopPlacement();
    setCanvasSelection(null);
    setCanvasWallEditRoom(null);
    setCanvasWallEditEnabled(false);
    setCanvasEditResult(null);
  };

  const moveSelectedObjectToGrid = (
    point: ObservatoryCanvasGridClick,
    request: ObservatoryPlacementRequest | null = pendingPlacement
  ) => {
    if (!isBuilderMode || !layout) {
      return;
    }

    const map = editingMap;

    if (!map) {
      return;
    }

    if (request) {
      if (!editable) return;
      const preview = planPlacement(request, point);
      setPlacementPoint(point);
      if (!preview) return;
      if (!preview.valid) {
        if (request === pendingPlacement) return; // The placement bar follows the pointer.
        const message = preview.issue ?? 'Choose a clear grid position.';
        setCanvasEditResult({
          changed: false,
          layout,
          message,
          issues: [{ path: 'objects', reason: message }],
        });
        return;
      }
      if (repeat && !start && !point.drag && request === pendingPlacement) {
        setStart({ x: point.x, y: point.y });
        return;
      }
      const result = commitArrangement(layout, map.id, preview);
      if (result.changed && preview.aligned) result.message += ' ' + preview.hint + '.';
      if (commitEdit(result)) {
        stopPlacement();
        setCanvasSelection({
          id: result.selectedObjectId!,
          kind: 'object',
          label: request.label,
        });
        if (preview.boxes.length > 1) {
          // The placement transaction rekeys each copy in source order.
          const parts = result.layout.world.maps
            .find((m) => m.id === map.id)!
            .objects.slice(map.objects.length);
          const stride = parts.length / preview.boxes.length;
          setEditWholeSetup(true);
          setBatch(parts.filter((_, i) => i > 0 && i % stride === 0).map((p) => p.id));
        }
      }
      return;
    }
    if (canvasWallEditEnabled && canvasWallEditRoom) {
      if (canvasWallEditTool === 'door' && point.wallSide) {
        if (!canEditDoor) return;
        const plan = planDoorway(
          map,
          {
            roomId: canvasWallEditRoom.id,
            point: { x: point.x, y: point.y },
            side: point.wallSide,
          },
          registryAssetsById,
          layout.world.grid.tileSize
        );
        setDoorPlan(plan);
        if (plan) {
          setCanvasEditResult(null);
          return;
        }
      }
      if (canvasWallEditTool === 'floor' && !roomHudFloorAssetId) {
        setCanvasEditResult({
          changed: false,
          issues: [
            {
              path: 'room.floor',
              reason: 'Select a floor asset before painting individual floor cells.',
            },
          ],
          layout,
          message: 'Select a floor asset before painting individual floor cells.',
        });
        return;
      }

      if (
        canvasWallEditTool === 'paint' &&
        !(roomHudWallBrushAssetId || roomWallOptions[0]?.value)
      ) {
        setCanvasEditResult({
          changed: false,
          issues: [
            {
              path: 'room.wall',
              reason: 'Select a wall brush before painting individual wall cells.',
            },
          ],
          layout,
          message: 'Select a wall brush before painting individual wall cells.',
        });
        return;
      }

      const result =
        canvasWallEditTool === 'floor'
          ? setObservatoryRoomFloorCellAsset(
              layout,
              map.id,
              canvasWallEditRoom.id,
              point,
              roomHudFloorAssetId ?? ''
            )
          : canvasWallEditTool === 'paint'
            ? setObservatoryRoomWallCellAsset(
                layout,
                map.id,
                canvasWallEditRoom.id,
                point,
                roomHudWallBrushAssetId ?? roomWallOptions[0]?.value ?? ''
              )
            : canvasWallEditTool === 'tile'
              ? toggleObservatoryRoomWallTile(layout, map.id, canvasWallEditRoom.id, point)
              : toggleObservatoryRoomWallCellKind(
                  layout,
                  map.id,
                  canvasWallEditRoom.id,
                  point,
                  canvasWallEditTool
                );
      if (!commitEdit(result)) return;
      setCanvasSelection({
        id: canvasWallEditRoom.id,
        kind: 'room',
        label: canvasWallEditRoom.label,
      });
      return;
    }

    // A click between sprites must not discard a batch in progress.
    if (batch) return;
    const clickedObject = findObservatoryObjectAtGrid(map, point);
    if (clickedObject) {
      setCanvasWallEditEnabled(false);
      setCanvasWallEditRoom(null);
      setCanvasEditResult(null);
      setCanvasSelection({
        id: clickedObject.id,
        kind: 'object',
        label: clickedObject.assetId,
      });
      return;
    }

    const clickedRoom = findObservatoryRoomAtGrid(map, point);
    if (clickedRoom) {
      setCanvasEditResult(null);
      setCanvasSelection({
        id: clickedRoom.id,
        kind: 'room',
        label: clickedRoom.name,
      });
      setCanvasWallEditRoom({ id: clickedRoom.id, label: clickedRoom.name });
      return;
    }

    setCanvasEditResult(null);
    setCanvasSelection(null);
    setCanvasWallEditRoom(null);
    setCanvasWallEditEnabled(false);
  };

  const requestPlacement = (request: ObservatoryPlacementRequest) => {
    if (!editable) return;
    if (!inspecting && tool !== 'furnish') chooseTool('furnish');
    clearBuilderSelection();
    setBuilderCanvasPresentation('builder');
    setPendingPlacement(request);
    scrollCanvasIntoView();
  };

  return { updateLayout, moveSelectedObjectToGrid, requestPlacement };
}

function findObservatoryObjectAtGrid(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  point: ObservatoryCanvasGridClick
) {
  for (let index = map.objects.length - 1; index >= 0; index -= 1) {
    const object = map.objects[index]!;
    const width = object.size?.width ?? 1;
    const height = object.size?.height ?? 1;

    if (
      point.x >= object.position.x &&
      point.y >= object.position.y &&
      point.x < object.position.x + width &&
      point.y < object.position.y + height
    ) {
      return object;
    }
  }

  return null;
}

function findObservatoryRoomAtGrid(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  point: ObservatoryCanvasGridClick
) {
  for (let index = map.rooms.length - 1; index >= 0; index -= 1) {
    const room = map.rooms[index]!;

    if (pointInRoom(point, room)) {
      return room;
    }
  }

  return null;
}
