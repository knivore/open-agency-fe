import { type DoorwayPlan } from '../engine/world/doorGuide';
import { useLayoutHistory } from '../components/useLayoutHistory';
import { useCallback, useEffect, useState } from 'react';
import { type BuilderTool } from '../builder/BuilderTools';
import type { ObservatoryPlacementRequest } from '../engine/world/placementPreview';
import { observatoryObjectGroup } from '../engine/world/officeAssemblies';
import type {
  ObservatoryCanvasGridClick,
  ObservatoryCanvasSelection,
} from '@/modules/observatory/engine/selection';
import { type ObservatoryLayoutEditResult } from '@/modules/observatory/engine/world/layoutEditing';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';

export type BuilderSession = ReturnType<typeof useBuilderSession>;

export function useBuilderSession(
  isBuilderMode: boolean,
  initialLayout: () => ObservatoryLayoutDocument
) {
  const [tool, setTool] = useState<BuilderTool>('select');
  const [showWalkability, setShowWalkability] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [canvasSelection, setPrimarySelection] = useState<ObservatoryCanvasSelection | null>(null);
  // The primary item owns the detailed inspector. Other picks participate
  // only in explicit batch operations, never individual collision edits.
  const [batch, setBatch] = useState<string[] | null>(null);
  const setCanvasSelection = (selection: ObservatoryCanvasSelection | null) => {
    setBatch(null);
    setPrimarySelection(selection);
    setReplacing(null);
    if (isBuilderMode && selection && selection.kind !== 'agent') {
      setCollapsed(false);
      setShowWalkability(false);
      setTool((current) => (selection.kind === 'room' && current === 'build' ? 'build' : 'select'));
    }
  };
  const [canvasWallEditRoom, setCanvasWallEditRoom] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [canvasWallEditEnabled, setCanvasWallEditEnabled] = useState(false);
  const [canvasWallEditTool, setCanvasWallEditTool] = useState<
    'door' | 'floor' | 'opening' | 'paint' | 'tile'
  >('opening');
  const [doorPlan, setDoorPlan] = useState<DoorwayPlan | null>(null);
  const [canvasEditResult, setCanvasEditResult] = useState<ObservatoryLayoutEditResult | null>(
    null
  );
  const [builderCanvasPresentation, setBuilderCanvasPresentation] = useState<
    'builder' | 'viewerCompact' | 'viewerFull'
  >('builder');
  const [builderRuntimeDemoId, setBuilderRuntimeDemoId] = useState('none');
  const [editWholeSetup, setEditWholeSetup] = useState(true);
  const placement = usePlacement();
  const { stopPlacement } = placement;
  const history = useLayoutHistory(() => (isBuilderMode ? initialLayout() : null));
  const { undo: undoLayout, redo: redoLayout, setLayout } = history;
  // Selections and placement coordinates belong to one floor and history entry.
  const clearBuilderSelection = useCallback(() => {
    setReplacing(null);
    setDoorPlan(null);
    setBatch(null);
    setPrimarySelection(null);
    setCanvasWallEditRoom(null);
    setCanvasWallEditEnabled(false);
    stopPlacement();
    setCanvasEditResult(null);
  }, [stopPlacement]);

  // Every successful edit enters the same history. Rejected edits only change feedback.
  const commitEdit = (result: ObservatoryLayoutEditResult) => {
    setCanvasEditResult(result);
    if (result.changed) setLayout(result.layout);
    return result.changed;
  };
  const undo = useCallback(() => {
    undoLayout();
    clearBuilderSelection();
  }, [undoLayout, clearBuilderSelection]);
  const redo = useCallback(() => {
    redoLayout();
    clearBuilderSelection();
  }, [redoLayout, clearBuilderSelection]);
  const inspecting = tool === 'select' || tool === 'build';
  const chooseTool = (next: BuilderTool) => {
    setCollapsed(false);
    if (next === tool) return;
    setTool(next);
    setReplacing(null);
    if (next !== 'more') {
      setBuilderCanvasPresentation('builder');
      setBuilderRuntimeDemoId('none');
    }
    if (next !== 'test') setShowWalkability(false);
    // Keep the room context for furnishing and design, but disarm editing gestures.
    if (
      next === 'test' ||
      next === 'more' ||
      next === 'publish' ||
      (next !== 'select' && canvasSelection?.kind !== 'room')
    ) {
      clearBuilderSelection();
      return;
    }
    setDoorPlan(null);
    setBatch(null);
    setCanvasWallEditEnabled(false);
    stopPlacement();
    setCanvasEditResult(null);
  };
  const handleCanvasSelectionChange = (
    editingMap: ObservatoryLayoutDocument['world']['maps'][number] | undefined,
    selection: ObservatoryCanvasSelection
  ) => {
    setDoorPlan(null);
    if (batch && selection.kind === 'object') {
      const others = new Set(batch);
      if (canvasSelection?.kind === 'object') others.add(canvasSelection.id);
      // Picking a different piece of an already selected setup toggles that setup.
      const matching =
        editingMap && editWholeSetup
          ? observatoryObjectGroup(editingMap, selection.id).find((o) => others.has(o.id))?.id
          : undefined;
      const removing = others.delete(matching ?? selection.id);
      const ids = [...others];
      const id = removing ? ids.pop() : selection.id;
      setBatch(ids);
      setPrimarySelection(
        id
          ? {
              kind: 'object',
              id,
              label: editingMap?.objects.find((o) => o.id === id)?.assetId ?? id,
            }
          : null
      );
      setCanvasEditResult(null);
      return;
    }
    setCanvasSelection(selection);
    setCanvasEditResult(null);

    if (selection.kind === 'room') {
      setCanvasWallEditRoom({ id: selection.id, label: selection.label });
    }
  };

  useEffect(() => {
    if (!isBuilderMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')
      )
        return;
      if (
        (event.ctrlKey || event.metaKey) &&
        (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y')
      ) {
        event.preventDefault();
        if (event.shiftKey || event.key.toLowerCase() === 'y') redo();
        else undo();
      }
      if (event.key === 'Escape') clearBuilderSelection();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isBuilderMode, undo, redo, clearBuilderSelection]);

  return {
    history: { ...history, undo, redo, commitEdit, canvasEditResult, setCanvasEditResult },
    tools: {
      tool,
      chooseTool,
      inspecting,
      showWalkability,
      setShowWalkability,
      collapsed,
      setCollapsed,
    },
    selection: {
      canvasSelection,
      setCanvasSelection,
      handleCanvasSelectionChange,
      clearBuilderSelection,
      setPrimarySelection,
      batch,
      setBatch,
      replacing,
      setReplacing,
      editWholeSetup,
      setEditWholeSetup,
    },
    walls: {
      canvasWallEditRoom,
      setCanvasWallEditRoom,
      canvasWallEditEnabled,
      setCanvasWallEditEnabled,
      canvasWallEditTool,
      setCanvasWallEditTool,
      doorPlan,
      setDoorPlan,
    },
    preview: {
      builderCanvasPresentation,
      setBuilderCanvasPresentation,
      builderRuntimeDemoId,
      setBuilderRuntimeDemoId,
    },
    placement,
  };
}
function usePlacement() {
  const [pendingPlacement, setPendingPlacement] = useState<ObservatoryPlacementRequest | null>(
    null
  );
  const [paletteDrag, setPaletteDrag] = useState<string | null>(null);
  const [placementPoint, setPlacementPoint] = useState<ObservatoryCanvasGridClick | null>(null);
  const [snap, setSnap] = useState(true);
  const [gap, setGap] = useState(1);
  const [repeat, setRepeat] = useState(false);
  const [start, setStart] = useState<ObservatoryCanvasGridClick>();
  const stopPlacement = useCallback(() => {
    setPendingPlacement(null);
    setPlacementPoint(null);
    setStart(undefined);
    setRepeat(false);
  }, []);

  return {
    pendingPlacement,
    setPendingPlacement,
    paletteDrag,
    setPaletteDrag,
    placementPoint,
    setPlacementPoint,
    snap,
    setSnap,
    gap,
    setGap,
    repeat,
    setRepeat,
    start,
    setStart,
    stopPlacement,
  };
}
