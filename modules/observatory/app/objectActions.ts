import {
  type ObservatoryUpdateObjectInput,
  updateObservatoryObject,
} from '@/modules/observatory/engine/world/layoutEditing';
import {
  scaleObservatoryObject,
  observatoryAssetSourceSize,
} from '@/modules/observatory/engine/world/objectGeometry';
import type { BuilderSession } from './useBuilderSession';
import type { useRuntimePreview } from './useRuntimePreview';
import type { useCanvasEditing } from './useCanvasEditing';
import {
  deleteOfficeAssembly,
  duplicateOfficeAssembly,
  selectedOfficeObjects,
} from '../engine/world/officeAssemblies';

export function createObjectActions(
  session: BuilderSession,
  preview: ReturnType<typeof useRuntimePreview>,
  editor: ReturnType<typeof useCanvasEditing>,
  isBuilderMode: boolean
) {
  const { layout, commitEdit } = session.history;
  const { setPrimarySelection, batch, setBatch, setCanvasSelection, editWholeSetup } =
    session.selection;
  const { editingMap } = preview;
  const {
    navigable,
    selectedCanvasObjectState,
    selection,
    applyArrangement,
    selectedCanvasObjectAsset,
    selectedCanvasObjectBaseSizePx,
  } = editor;
  const map = editingMap;
  const object = selectedCanvasObjectState;
  const nudge = (direction: 'up' | 'down' | 'left' | 'right') => {
    if (!isBuilderMode || !layout || !map || !object) return;
    const delta =
      direction === 'up'
        ? { x: 0, y: -1 }
        : direction === 'down'
          ? { x: 0, y: 1 }
          : direction === 'left'
            ? { x: -1, y: 0 }
            : { x: 1, y: 0 };
    if (selection) applyArrangement(selection.move(delta, false));
  };

  const remove = () => {
    if (!isBuilderMode || !layout || !map || !object) return;
    const result = deleteOfficeAssembly(layout, map.id, object.id, editWholeSetup, batch ?? []);
    if (!commitEdit(result)) return;
    setCanvasSelection(null);
  };

  const updateSelectedObject = (input: ObservatoryUpdateObjectInput) => {
    if (!isBuilderMode || !layout || !map || !object) return;
    const result = updateObservatoryObject(layout, map.id, object.id, input, 'Updated', navigable);
    if (!commitEdit(result)) return;
    const nextObject = result.layout.world.maps
      .find((candidate) => candidate.id === map.id)
      ?.objects.find((candidate) => candidate.id === object.id);
    setCanvasSelection({
      id: object.id,
      kind: 'object',
      label: nextObject?.assetId ?? object.assetId,
    });
  };

  const scaleSelection = (scale: number) => {
    if (!selectedCanvasObjectState || !layout) return;
    updateSelectedObject(
      scaleObservatoryObject(
        selectedCanvasObjectState,
        selectedCanvasObjectAsset,
        scale,
        layout.world.grid.tileSize
      )
    );
  };
  const setRenderSize = (size: { width: number; height: number }) => {
    if (!selectedCanvasObjectState || !layout) return;
    const source = observatoryAssetSourceSize(selectedCanvasObjectAsset);
    scaleSelection(size.width / source.width);
  };
  const resetRenderSize = () => scaleSelection(1);
  const setScale = (scale: number) => {
    if (!selectedCanvasObjectBaseSizePx || !Number.isFinite(scale) || scale <= 0) return;
    scaleSelection(scale);
  };
  const setRenderOffset = (offset: { x: number; y: number }) => {
    if (!selectedCanvasObjectState) {
      return;
    }

    updateSelectedObject({
      render: {
        ...selectedCanvasObjectState.render,
        offsetPx: {
          x: offset.x,
          y: offset.y,
        },
      },
    });
  };

  const resetRenderOffset = () => {
    if (!selectedCanvasObjectState) return;
    const source = observatoryAssetSourceSize(selectedCanvasObjectAsset);
    const size = selectedCanvasObjectState.render?.sizePx ?? source;
    const crop = selectedCanvasObjectState.render?.sourceCrop;
    setRenderOffset({
      x: (-(crop?.x ?? 0) * size.width) / source.width,
      y: (-(crop?.y ?? 0) * size.height) / source.height,
    });
  };

  const toggleBlocking = () => {
    if (!selectedCanvasObjectState) {
      return;
    }

    updateSelectedObject({
      blocksMovement: !(selectedCanvasObjectState.blocksMovement ?? true),
    });
  };

  const duplicate = () => {
    if (!isBuilderMode || !layout || !map || !object) return;
    if (!selection) return;
    const result = duplicateOfficeAssembly(
      layout,
      map.id,
      object.id,
      editWholeSetup,
      batch ?? [],
      selection.canCopy
    );
    if (!commitEdit(result)) return;
    const duplicatedId = result.selectedObjectId ?? object.id;
    const duplicatedObject = result.layout.world.maps
      .find((candidate) => candidate.id === map.id)
      ?.objects.find((candidate) => candidate.id === duplicatedId);
    if (batch) {
      const copies = result.layout.world.maps
        .find((m) => m.id === map.id)!
        .objects.slice(map.objects.length);
      const original = selectedOfficeObjects(map, [object.id, ...batch], editWholeSetup);
      const ids = original.flatMap((part, index) =>
        part.id === object.id || batch.includes(part.id) ? [copies[index].id] : []
      );
      setBatch(ids.slice(1));
      setPrimarySelection({ kind: 'object', id: ids[0], label: object.assetId });
      return;
    }
    setCanvasSelection({
      id: duplicatedId,
      kind: 'object',
      label: duplicatedObject?.assetId ?? object.assetId,
    });
  };

  const setCollisionSize = (size: { width: number; height: number }) => {
    updateSelectedObject({
      collisionOverride: true,
      size,
    });
  };

  const resetCollisionSize = () => {
    if (!selectedCanvasObjectState || !layout) return;
    const source = observatoryAssetSourceSize(selectedCanvasObjectAsset);
    const scale = (selectedCanvasObjectState.render?.sizePx?.width ?? source.width) / source.width;
    updateSelectedObject({
      collisionOverride: false,
      size: scaleObservatoryObject(
        selectedCanvasObjectState,
        selectedCanvasObjectAsset,
        scale,
        layout.world.grid.tileSize
      ).size,
    });
  };

  return {
    map,
    object,
    nudge,
    remove,
    setRenderSize,
    resetRenderSize,
    setScale,
    setRenderOffset,
    resetRenderOffset,
    toggleBlocking,
    duplicate,
    setCollisionSize,
    resetCollisionSize,
  };
}
