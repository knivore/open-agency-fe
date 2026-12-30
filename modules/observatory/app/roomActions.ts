import {
  resizeObservatoryRoom,
  setObservatoryRoomFloorAsset,
  setObservatoryRoomWallAsset,
  deleteObservatoryRoom,
} from '@/modules/observatory/engine/world/layoutEditing';
import type { BuilderSession } from './useBuilderSession';
import type { useRuntimePreview } from './useRuntimePreview';
import type { useCanvasEditing } from './useCanvasEditing';

export function createRoomActions(
  session: BuilderSession,
  preview: ReturnType<typeof useRuntimePreview>,
  editor: ReturnType<typeof useCanvasEditing>,
  isBuilderMode: boolean
) {
  const { layout, setCanvasEditResult, commitEdit } = session.history;
  const { setCanvasSelection } = session.selection;
  const {
    setDoorPlan,
    canvasWallEditRoom,
    setCanvasWallEditRoom,
    setCanvasWallEditEnabled,
    setCanvasWallEditTool,
  } = session.walls;
  const { editingMap } = preview;
  const { activeRoomHudState, roomHudFloorAssetId, roomHudWallBrushAssetId } = editor;
  const resizeRoomFromCanvas = (
    roomId: string,
    bounds: { x: number; y: number; width: number; height: number },
    selectWall = true
  ) => {
    if (!isBuilderMode || !layout) {
      return;
    }

    const map = editingMap;
    const room = map?.rooms.find((candidate) => candidate.id === roomId);

    if (!map || !room) {
      return;
    }

    const result = resizeObservatoryRoom(layout, map.id, room.id, bounds);
    if (!commitEdit(result)) return;
    setCanvasSelection({
      id: room.id,
      kind: 'room',
      label: room.name,
    });
    if (selectWall) setCanvasWallEditRoom({ id: room.id, label: room.name });
  };

  const updateSelectedRoomBounds = (bounds: Parameters<typeof resizeRoomFromCanvas>[1]) => {
    if (activeRoomHudState) resizeRoomFromCanvas(activeRoomHudState.id, bounds, false);
  };

  const applySelectedRoomFloorFromCanvas = () => {
    if (!isBuilderMode || !layout || !activeRoomHudState) {
      return;
    }

    if (!roomHudFloorAssetId) {
      setCanvasEditResult({
        changed: false,
        issues: [
          {
            path: 'room.floor',
            reason: 'Select a floor asset in the room HUD before applying it.',
          },
        ],
        layout,
        message: 'Select a floor asset in the room HUD before applying it.',
      });
      return;
    }

    const map = editingMap;
    const room = map?.rooms.find((candidate) => candidate.id === activeRoomHudState.id);

    if (!map || !room) {
      return;
    }

    const result = setObservatoryRoomFloorAsset(layout, map.id, room.id, roomHudFloorAssetId);
    if (!commitEdit(result)) return;
    setCanvasSelection({
      id: room.id,
      kind: 'room',
      label: room.name,
    });
  };

  const applySelectedRoomWallFromCanvas = () => {
    if (!isBuilderMode || !layout || !activeRoomHudState) {
      return;
    }

    if (!roomHudWallBrushAssetId) {
      setCanvasEditResult({
        changed: false,
        issues: [
          { path: 'room.wall', reason: 'Select a wall brush in the room HUD before applying it.' },
        ],
        layout,
        message: 'Select a wall brush in the room HUD before applying it.',
      });
      return;
    }

    const map = editingMap;
    const room = map?.rooms.find((candidate) => candidate.id === activeRoomHudState.id);

    if (!map || !room) {
      return;
    }

    const result = setObservatoryRoomWallAsset(layout, map.id, room.id, roomHudWallBrushAssetId);
    if (!commitEdit(result)) return;
    setCanvasSelection({
      id: room.id,
      kind: 'room',
      label: room.name,
    });
  };

  const deleteSelectedRoom = () => {
    if (!isBuilderMode || !layout || !activeRoomHudState) {
      return;
    }

    const map = editingMap;
    const room = map?.rooms.find((candidate) => candidate.id === activeRoomHudState.id);

    if (!map || !room) {
      return;
    }

    const result = deleteObservatoryRoom(layout, map.id, room.id);
    if (!commitEdit(result)) return;
    setCanvasWallEditEnabled(false);
    setCanvasWallEditRoom(null);
    setCanvasSelection(null);
  };

  const toggleSelectedRoomWallEdit = () => {
    setDoorPlan(null);
    if (!isBuilderMode || !layout || !activeRoomHudState) {
      return;
    }

    const map = editingMap;
    const room = map?.rooms.find((candidate) => candidate.id === activeRoomHudState.id);

    if (!map || !room) {
      return;
    }

    setCanvasWallEditRoom({ id: room.id, label: room.name });
    setCanvasWallEditEnabled((enabled) => !(enabled && canvasWallEditRoom?.id === room.id));
  };

  const returnToRoomSelectModeFromCanvas = () => {
    setDoorPlan(null);
    setCanvasWallEditEnabled(false);
    setCanvasWallEditTool('opening');
    setCanvasEditResult(null);
  };

  const closeSelectedRoomHudFromCanvas = () => {
    setCanvasSelection(null);
    setCanvasWallEditRoom(null);
    setCanvasWallEditEnabled(false);
    setCanvasWallEditTool('opening');
    setCanvasEditResult(null);
  };

  return {
    resizeRoomFromCanvas,
    updateSelectedRoomBounds,
    applySelectedRoomFloorFromCanvas,
    applySelectedRoomWallFromCanvas,
    deleteSelectedRoom,
    toggleSelectedRoomWallEdit,
    returnToRoomSelectModeFromCanvas,
    closeSelectedRoomHudFromCanvas,
  };
}
