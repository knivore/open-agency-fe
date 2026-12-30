import { Input } from '@/components/library/shadcn/input';
import { NativeSelect } from '@/components/library/shadcn/select';
import { createPortal } from 'react-dom';
import { type ReactNode, useState } from 'react';
import styles from './ObservatoryGameCanvas.module.css';
import { type ObservatoryGameCanvasProps } from './ObservatoryGameCanvas';

type ObjectControlsDraft = {
  collisionHeight: string;
  collisionWidth: string;
  offsetX: string;
  offsetY: string;
  renderHeight: string;
  renderWidth: string;
  scale: string;
  sourceKey: string;
};

type RoomControlsDraft = {
  cols: string;
  rows: string;
  sourceKey: string;
  x: string;
  y: string;
};

function createObjectControlsDraft(options: {
  baseHeightPx?: number | null;
  baseWidthPx?: number | null;
  collisionHeight?: number | null;
  collisionWidth?: number | null;
  offsetX?: number | null;
  offsetY?: number | null;
  renderHeightPx?: number | null;
  renderWidthPx?: number | null;
  sourceKey: string;
}): ObjectControlsDraft {
  return {
    collisionHeight: String(Math.max(1, Math.round(options.collisionHeight ?? 1))),
    collisionWidth: String(Math.max(1, Math.round(options.collisionWidth ?? 1))),
    offsetX: String(options.offsetX ?? 0),
    offsetY: String(options.offsetY ?? 0),
    renderHeight: options.renderHeightPx ? String(Math.round(options.renderHeightPx)) : '',
    renderWidth: options.renderWidthPx ? String(Math.round(options.renderWidthPx)) : '',
    scale: (options.baseWidthPx &&
    options.baseHeightPx &&
    options.renderWidthPx &&
    options.renderHeightPx
      ? (options.renderWidthPx / options.baseWidthPx +
          options.renderHeightPx / options.baseHeightPx) /
        2
      : 1
    ).toFixed(2),
    sourceKey: options.sourceKey,
  };
}

function createRoomControlsDraft(options: {
  cols?: number | null;
  rows?: number | null;
  sourceKey: string;
  x?: number | null;
  y?: number | null;
}): RoomControlsDraft {
  return {
    cols: options.cols !== null && options.cols !== undefined ? String(options.cols) : '',
    rows: options.rows !== null && options.rows !== undefined ? String(options.rows) : '',
    sourceKey: options.sourceKey,
    x: options.x !== null && options.x !== undefined ? String(options.x) : '',
    y: options.y !== null && options.y !== undefined ? String(options.y) : '',
  };
}

export function InspectorPortal({
  target,
  children,
}: {
  target?: HTMLElement | null;
  children: ReactNode;
}) {
  return target ? createPortal(children, target) : children;
}

export function CanvasInspector({
  inspectorTarget = null,
  selectedSetupSize = 1,
  editWholeSetup = true,
  onEditWholeSetupChange,
  activeWallEditTool = 'opening',
  activeWallEditDoorCount = 0,
  activeWallEditOpeningCount = 0,
  onActiveWallEditClose,
  onActiveWallEditToolChange,
  batchObjects,
  onSelectedObjectClose,
  onSelectedObjectDuplicate,
  onSelectedObjectDelete,
  onSelectedObjectMove,
  onSelectedObjectCollisionSizeApply,
  onSelectedObjectCollisionSizeReset,
  onSelectedObjectOffsetApply,
  onSelectedObjectOffsetReset,
  onSelectedObjectRenderSizeApply,
  onSelectedObjectRenderSizeReset,
  onSelectedObjectScaleApply,
  onSelectedObjectToggleBlocksMovement,
  onSelectedRoomBoundsApply,
  onSelectedRoomClose,
  onSelectedRoomDelete,
  onSelectedRoomFloorApply,
  onSelectedRoomFloorSelect,
  onSelectedRoomWallApply,
  onSelectedRoomWallBrushSelect,
  onSelectedRoomWallEditToggle,
  selectedObjectId = null,
  selectedObjectBaseHeightPx = null,
  selectedObjectBaseWidthPx = null,
  selectedObjectBlocksMovement = true,
  selectedObjectCollisionHeight = 1,
  selectedObjectCollisionWidth = 1,
  selectedObjectLabel = null,
  selectedObjectOffsetX = 0,
  selectedObjectOffsetY = 0,
  selectedObjectPositionLabel = null,
  selectedObjectRenderHeightPx = null,
  selectedObjectRenderWidthPx = null,
  selectedRoomDoorCount = 0,
  selectedRoomFloorLabel = null,
  selectedRoomFloorOptions = [],
  selectedRoomFloorValue = null,
  selectedRoomId = null,
  selectedRoomLabel = null,
  selectedRoomOpeningCount = 0,
  selectedRoomPositionLabel = null,
  selectedRoomRows = null,
  selectedRoomSizeLabel = null,
  selectedRoomWallLabel = null,
  selectedRoomWallBrushOptions = [],
  selectedRoomWallBrushValue = null,
  selectedRoomCols = null,
  selectedRoomX = null,
  selectedRoomY = null,
  showWallEditOverlay = false,
}: ObservatoryGameCanvasProps) {
  const objectControlsSourceKey = JSON.stringify({
    selectedObjectBaseHeightPx,
    selectedObjectBaseWidthPx,
    selectedObjectCollisionHeight,
    selectedObjectCollisionWidth,
    selectedObjectId,
    selectedObjectOffsetX,
    selectedObjectOffsetY,
    selectedObjectRenderHeightPx,
    selectedObjectRenderWidthPx,
  });
  const defaultObjectControlsDraft = createObjectControlsDraft({
    baseHeightPx: selectedObjectBaseHeightPx,
    baseWidthPx: selectedObjectBaseWidthPx,
    collisionHeight: selectedObjectCollisionHeight,
    collisionWidth: selectedObjectCollisionWidth,
    offsetX: selectedObjectOffsetX,
    offsetY: selectedObjectOffsetY,
    renderHeightPx: selectedObjectRenderHeightPx,
    renderWidthPx: selectedObjectRenderWidthPx,
    sourceKey: objectControlsSourceKey,
  });
  const roomControlsSourceKey = JSON.stringify({
    selectedRoomCols,
    selectedRoomId,
    selectedRoomRows,
    selectedRoomX,
    selectedRoomY,
  });
  const defaultRoomControlsDraft = createRoomControlsDraft({
    cols: selectedRoomCols,
    rows: selectedRoomRows,
    sourceKey: roomControlsSourceKey,
    x: selectedRoomX,
    y: selectedRoomY,
  });
  const [objectControlsDraft, setObjectControlsDraft] = useState(defaultObjectControlsDraft);
  const [roomControlsDraft, setRoomControlsDraft] = useState(defaultRoomControlsDraft);
  const activeObjectControlsDraft =
    objectControlsDraft.sourceKey === objectControlsSourceKey
      ? objectControlsDraft
      : defaultObjectControlsDraft;
  const activeRoomControlsDraft =
    roomControlsDraft.sourceKey === roomControlsSourceKey
      ? roomControlsDraft
      : defaultRoomControlsDraft;
  const updateObjectControlsDraft = (patch: Partial<Omit<ObjectControlsDraft, 'sourceKey'>>) => {
    setObjectControlsDraft((currentDraft) => ({
      ...(currentDraft.sourceKey === objectControlsSourceKey
        ? currentDraft
        : defaultObjectControlsDraft),
      ...patch,
      sourceKey: objectControlsSourceKey,
    }));
  };
  const updateRoomControlsDraft = (patch: Partial<Omit<RoomControlsDraft, 'sourceKey'>>) => {
    setRoomControlsDraft((currentDraft) => ({
      ...(currentDraft.sourceKey === roomControlsSourceKey
        ? currentDraft
        : defaultRoomControlsDraft),
      ...patch,
      sourceKey: roomControlsSourceKey,
    }));
  };
  const objectCollisionWidthInput = activeObjectControlsDraft.collisionWidth;
  const objectCollisionHeightInput = activeObjectControlsDraft.collisionHeight;
  const objectOffsetXInput = activeObjectControlsDraft.offsetX;
  const objectOffsetYInput = activeObjectControlsDraft.offsetY;
  const objectRenderWidthInput = activeObjectControlsDraft.renderWidth;
  const objectRenderHeightInput = activeObjectControlsDraft.renderHeight;
  const objectScaleInput = activeObjectControlsDraft.scale;
  const roomXInput = activeRoomControlsDraft.x;
  const roomYInput = activeRoomControlsDraft.y;
  const roomColsInput = activeRoomControlsDraft.cols;
  const roomRowsInput = activeRoomControlsDraft.rows;
  const setObjectCollisionWidthInput = (value: string) =>
    updateObjectControlsDraft({ collisionWidth: value });
  const setObjectCollisionHeightInput = (value: string) =>
    updateObjectControlsDraft({ collisionHeight: value });
  const setObjectOffsetXInput = (value: string) => updateObjectControlsDraft({ offsetX: value });
  const setObjectOffsetYInput = (value: string) => updateObjectControlsDraft({ offsetY: value });
  const setObjectRenderWidthInput = (value: string) =>
    updateObjectControlsDraft({
      renderWidth: value,
      renderHeight: String(
        Math.round(
          (Number(value) * (selectedObjectBaseHeightPx ?? 1)) / (selectedObjectBaseWidthPx ?? 1)
        )
      ),
    });
  const setObjectRenderHeightInput = (value: string) =>
    updateObjectControlsDraft({
      renderHeight: value,
      renderWidth: String(
        Math.round(
          (Number(value) * (selectedObjectBaseWidthPx ?? 1)) / (selectedObjectBaseHeightPx ?? 1)
        )
      ),
    });
  const setObjectScaleInput = (value: string) => updateObjectControlsDraft({ scale: value });
  const setRoomXInput = (value: string) => updateRoomControlsDraft({ x: value });
  const setRoomYInput = (value: string) => updateRoomControlsDraft({ y: value });
  const setRoomColsInput = (value: string) => updateRoomControlsDraft({ cols: value });
  const setRoomRowsInput = (value: string) => updateRoomControlsDraft({ rows: value });
  const parsedObjectCollisionWidth = Number.parseInt(objectCollisionWidthInput, 10);
  const parsedObjectCollisionHeight = Number.parseInt(objectCollisionHeightInput, 10);
  const parsedObjectRenderWidth = Number.parseFloat(objectRenderWidthInput);
  const parsedObjectRenderHeight = Number.parseFloat(objectRenderHeightInput);
  const parsedObjectOffsetX = Number.parseFloat(objectOffsetXInput);
  const parsedObjectOffsetY = Number.parseFloat(objectOffsetYInput);
  const parsedObjectScale = Number.parseFloat(objectScaleInput);
  const canApplyObjectCollisionSize =
    Number.isInteger(parsedObjectCollisionWidth) &&
    parsedObjectCollisionWidth > 0 &&
    Number.isInteger(parsedObjectCollisionHeight) &&
    parsedObjectCollisionHeight > 0;
  const canApplyObjectOffset =
    Number.isFinite(parsedObjectOffsetX) && Number.isFinite(parsedObjectOffsetY);
  const canApplyObjectRenderSize =
    Number.isFinite(parsedObjectRenderWidth) &&
    parsedObjectRenderWidth > 0 &&
    Number.isFinite(parsedObjectRenderHeight) &&
    parsedObjectRenderHeight > 0;
  const canApplyObjectScale =
    Number.isFinite(parsedObjectScale) && parsedObjectScale >= 0.1 && parsedObjectScale <= 2;
  const objectScaleRatio =
    selectedObjectBaseWidthPx &&
    selectedObjectBaseHeightPx &&
    selectedObjectRenderWidthPx &&
    selectedObjectRenderHeightPx
      ? (selectedObjectRenderWidthPx / selectedObjectBaseWidthPx +
          selectedObjectRenderHeightPx / selectedObjectBaseHeightPx) /
        2
      : null;
  const parsedRoomX = Number.parseInt(roomXInput, 10);
  const parsedRoomY = Number.parseInt(roomYInput, 10);
  const parsedRoomCols = Number.parseInt(roomColsInput, 10);
  const parsedRoomRows = Number.parseInt(roomRowsInput, 10);
  const canApplyRoomBounds =
    Number.isInteger(parsedRoomX) &&
    parsedRoomX >= 0 &&
    Number.isInteger(parsedRoomY) &&
    parsedRoomY >= 0 &&
    Number.isInteger(parsedRoomCols) &&
    parsedRoomCols > 0 &&
    Number.isInteger(parsedRoomRows) &&
    parsedRoomRows > 0;
  const selectedRoomFloorOptionLabel =
    selectedRoomFloorOptions.find((option) => option.value === selectedRoomFloorValue)?.label ??
    selectedRoomFloorLabel ??
    selectedRoomFloorValue;
  const selectedRoomWallBrushOptionLabel =
    selectedRoomWallBrushOptions.find((option) => option.value === selectedRoomWallBrushValue)
      ?.label ??
    selectedRoomWallLabel ??
    selectedRoomWallBrushValue;
  return (
    <>
      {' '}
      {selectedObjectId || selectedRoomId ? (
        <InspectorPortal target={inspectorTarget}>
          <div className={styles.hudRail}>
            {selectedObjectId ? (
              <div
                className={styles.objectHud}
                aria-label="Selected object canvas guide"
                role="group"
              >
                <div className={styles.objectHudHeader}>
                  <div className={styles.objectHudTitleGroup}>
                    <strong>{selectedObjectLabel ?? selectedObjectId}</strong>
                  </div>
                  <button
                    className={styles.objectHudClose}
                    onClick={onSelectedObjectClose}
                    type="button"
                  >
                    Close
                  </button>
                </div>
                <div className={styles.objectHudMeta}>
                  {selectedObjectPositionLabel ? (
                    <span className={styles.objectHudBadge}>{selectedObjectPositionLabel}</span>
                  ) : null}
                  {objectScaleRatio ? (
                    <span className={styles.objectHudBadge}>
                      Scale {objectScaleRatio.toFixed(2)}x
                    </span>
                  ) : null}
                  <span className={styles.objectHudBadge}>
                    Collision {selectedObjectCollisionWidth}x{selectedObjectCollisionHeight}
                  </span>
                  <span className={styles.objectHudBadge}>
                    {selectedObjectBlocksMovement ? 'Blocks movement' : 'Pass-through'}
                  </span>
                  {!!batchObjects?.length && (
                    <span className={styles.objectHudBadge}>{batchObjects.length} parts</span>
                  )}
                </div>
                <div className={styles.objectHudEditor}>
                  {selectedSetupSize > 1 ? (
                    <label className={styles.objectHudField}>
                      <span>
                        <Input
                          type="checkbox"
                          checked={editWholeSetup}
                          onChange={(event) => onEditWholeSetupChange?.(event.target.checked)}
                        />{' '}
                        Move/copy/remove setup ({selectedSetupSize} parts)
                      </span>
                    </label>
                  ) : null}
                  <details className={styles.advancedControls}>
                    <summary>Advanced geometry</summary>
                    <div className={styles.objectHudSectionLabel}>Collision size</div>
                    <div className={styles.objectHudInlineRow}>
                      <div className={styles.objectHudFieldRow}>
                        <label className={styles.objectHudField}>
                          <span>Width tiles</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="numeric"
                            onChange={(event) => setObjectCollisionWidthInput(event.target.value)}
                            value={objectCollisionWidthInput}
                          />
                        </label>
                        <label className={styles.objectHudField}>
                          <span>Height tiles</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="numeric"
                            onChange={(event) => setObjectCollisionHeightInput(event.target.value)}
                            value={objectCollisionHeightInput}
                          />
                        </label>
                      </div>
                      <div className={styles.objectHudButtonRow}>
                        <button
                          className={styles.objectHudAction}
                          disabled={!canApplyObjectCollisionSize}
                          onClick={() =>
                            onSelectedObjectCollisionSizeApply?.({
                              width: parsedObjectCollisionWidth,
                              height: parsedObjectCollisionHeight,
                            })
                          }
                          type="button"
                        >
                          Apply
                        </button>
                        <button
                          className={styles.objectHudActionSecondary}
                          onClick={onSelectedObjectCollisionSizeReset}
                          type="button"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                    <div className={styles.objectHudSectionLabel}>Visual offset</div>
                    <div className={styles.objectHudInlineRow}>
                      <div className={styles.objectHudFieldRow}>
                        <label className={styles.objectHudField}>
                          <span>Offset X px</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="decimal"
                            onChange={(event) => setObjectOffsetXInput(event.target.value)}
                            value={objectOffsetXInput}
                          />
                        </label>
                        <label className={styles.objectHudField}>
                          <span>Offset Y px</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="decimal"
                            onChange={(event) => setObjectOffsetYInput(event.target.value)}
                            value={objectOffsetYInput}
                          />
                        </label>
                      </div>
                      <div className={styles.objectHudButtonRow}>
                        <button
                          className={styles.objectHudAction}
                          disabled={!canApplyObjectOffset}
                          onClick={() =>
                            onSelectedObjectOffsetApply?.({
                              x: parsedObjectOffsetX,
                              y: parsedObjectOffsetY,
                            })
                          }
                          type="button"
                        >
                          Apply
                        </button>
                        <button
                          className={styles.objectHudActionSecondary}
                          onClick={onSelectedObjectOffsetReset}
                          type="button"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                    <div className={styles.objectHudSectionLabel}>Visual size</div>
                    <div className={styles.objectHudInlineRow}>
                      <div className={styles.objectHudFieldRow}>
                        <label className={styles.objectHudField}>
                          <span>Source width px (proportional)</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="decimal"
                            onChange={(event) => setObjectRenderWidthInput(event.target.value)}
                            value={objectRenderWidthInput}
                          />
                        </label>
                        <label className={styles.objectHudField}>
                          <span>Source height px</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="decimal"
                            onChange={(event) => setObjectRenderHeightInput(event.target.value)}
                            value={objectRenderHeightInput}
                          />
                        </label>
                      </div>
                      <div className={styles.objectHudButtonRow}>
                        <button
                          className={styles.objectHudAction}
                          disabled={!canApplyObjectRenderSize}
                          onClick={() =>
                            onSelectedObjectRenderSizeApply?.({
                              width: parsedObjectRenderWidth,
                              height: parsedObjectRenderHeight,
                            })
                          }
                          type="button"
                        >
                          Apply
                        </button>
                        <button
                          className={styles.objectHudActionSecondary}
                          onClick={onSelectedObjectRenderSizeReset}
                          type="button"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                    <div className={styles.objectHudSectionLabel}>Scale (proportional)</div>
                    <div className={styles.objectHudInlineRow}>
                      <Input
                        className={styles.objectHudScaleSlider}
                        max="2"
                        min="0.1"
                        onChange={(event) =>
                          setObjectScaleInput(Number.parseFloat(event.target.value).toFixed(2))
                        }
                        step="0.01"
                        type="range"
                        aria-label="Object scale slider"
                        value={Number.isFinite(parsedObjectScale) ? parsedObjectScale : 1}
                      />
                      <Input
                        className={styles.objectHudInput}
                        inputMode="decimal"
                        max="2"
                        min="0.1"
                        onChange={(event) => setObjectScaleInput(event.target.value)}
                        step="0.01"
                        type="number"
                        aria-label="Object scale"
                        value={objectScaleInput}
                      />
                      <button
                        className={styles.objectHudAction}
                        disabled={!canApplyObjectScale}
                        onClick={() => onSelectedObjectScaleApply?.(parsedObjectScale)}
                        type="button"
                      >
                        Apply
                      </button>
                      <button
                        className={styles.objectHudActionSecondary}
                        onClick={() => {
                          setObjectScaleInput('1.00');
                          onSelectedObjectRenderSizeReset?.();
                        }}
                        type="button"
                      >
                        Reset
                      </button>
                    </div>
                  </details>
                  <div className={styles.objectHudButtonRow}>
                    {!batchObjects && (
                      <button
                        className={styles.objectHudActionSecondary}
                        onClick={onSelectedObjectDuplicate}
                        type="button"
                      >
                        Duplicate
                      </button>
                    )}
                    <button
                      className={styles.objectHudActionSecondary}
                      onClick={onSelectedObjectToggleBlocksMovement}
                      type="button"
                    >
                      {selectedObjectBlocksMovement ? 'Set pass-through' : 'Set blocking'}
                    </button>
                  </div>
                </div>
                <details className={styles.advancedControls}>
                  <summary>Fine position</summary>
                  <div className={styles.objectHudMovePad}>
                    <button
                      className={`${styles.objectHudMoveButton} ${styles.objectHudMoveUp}`}
                      onClick={() => onSelectedObjectMove?.('up')}
                      type="button"
                    >
                      Up
                    </button>
                    <button
                      className={`${styles.objectHudMoveButton} ${styles.objectHudMoveLeft}`}
                      onClick={() => onSelectedObjectMove?.('left')}
                      type="button"
                    >
                      Left
                    </button>
                    <button
                      className={`${styles.objectHudMoveButton} ${styles.objectHudMoveRight}`}
                      onClick={() => onSelectedObjectMove?.('right')}
                      type="button"
                    >
                      Right
                    </button>
                    <button
                      className={`${styles.objectHudMoveButton} ${styles.objectHudMoveDown}`}
                      onClick={() => onSelectedObjectMove?.('down')}
                      type="button"
                    >
                      Down
                    </button>
                  </div>
                </details>
                <div>
                  <button
                    className={styles.objectHudRemove}
                    onClick={onSelectedObjectDelete}
                    type="button"
                  >
                    {batchObjects?.length ? `Remove ${batchObjects.length}` : 'Remove'}
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.roomHud} aria-label="Selected room canvas guide">
                <div className={styles.roomHudHeader}>
                  <div className={styles.roomHudTitleGroup}>
                    <strong>{selectedRoomLabel ?? selectedRoomId}</strong>
                  </div>
                  <button
                    className={styles.roomHudClose}
                    onClick={onSelectedRoomClose}
                    type="button"
                  >
                    Close
                  </button>
                </div>
                <div className={styles.roomHudMeta}>
                  {selectedRoomPositionLabel ? (
                    <span className={styles.roomHudBadge}>{selectedRoomPositionLabel}</span>
                  ) : null}
                  {selectedRoomSizeLabel ? (
                    <span className={styles.roomHudBadge}>{selectedRoomSizeLabel}</span>
                  ) : null}
                  <span className={styles.roomHudBadge}>
                    Openings {activeWallEditOpeningCount || selectedRoomOpeningCount}
                  </span>
                  <span className={styles.roomHudBadge}>
                    Doors {activeWallEditDoorCount || selectedRoomDoorCount}
                  </span>
                </div>
                <details>
                  <summary>Room bounds</summary>
                  <div className={styles.roomHudEditor}>
                    <div className={styles.objectHudInlineRow}>
                      <div className={styles.objectHudFieldRow}>
                        <label className={styles.objectHudField}>
                          <span>X</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="numeric"
                            onChange={(event) => setRoomXInput(event.target.value)}
                            value={roomXInput}
                          />
                        </label>
                        <label className={styles.objectHudField}>
                          <span>Y</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="numeric"
                            onChange={(event) => setRoomYInput(event.target.value)}
                            value={roomYInput}
                          />
                        </label>
                        <label className={styles.objectHudField}>
                          <span>Cols</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="numeric"
                            onChange={(event) => setRoomColsInput(event.target.value)}
                            value={roomColsInput}
                          />
                        </label>
                        <label className={styles.objectHudField}>
                          <span>Rows</span>
                          <Input
                            className={styles.objectHudInput}
                            inputMode="numeric"
                            onChange={(event) => setRoomRowsInput(event.target.value)}
                            value={roomRowsInput}
                          />
                        </label>
                      </div>
                      <div className={styles.objectHudButtonRow}>
                        <button
                          className={styles.objectHudAction}
                          disabled={!canApplyRoomBounds}
                          onClick={() =>
                            onSelectedRoomBoundsApply?.({
                              x: parsedRoomX,
                              y: parsedRoomY,
                              width: parsedRoomCols,
                              height: parsedRoomRows,
                            })
                          }
                          type="button"
                        >
                          Apply
                        </button>
                        <button
                          className={styles.objectHudActionSecondary}
                          onClick={() => {
                            setRoomXInput(selectedRoomX !== null ? String(selectedRoomX) : '');
                            setRoomYInput(selectedRoomY !== null ? String(selectedRoomY) : '');
                            setRoomColsInput(
                              selectedRoomCols !== null ? String(selectedRoomCols) : ''
                            );
                            setRoomRowsInput(
                              selectedRoomRows !== null ? String(selectedRoomRows) : ''
                            );
                          }}
                          type="button"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  </div>
                </details>
                <details>
                  <summary>Room surfaces</summary>
                  <div className={styles.roomHudEditor}>
                    <div className={styles.roomHudMeta}>
                      <span className={styles.roomHudBadge}>
                        Surface tools use the selected floor or wall brush.
                      </span>
                      {selectedRoomWallBrushOptionLabel ? (
                        <span className={styles.roomHudBadge}>
                          Wall brush {selectedRoomWallBrushOptionLabel}
                        </span>
                      ) : null}
                      {selectedRoomFloorOptionLabel ? (
                        <span className={styles.roomHudBadge}>
                          Floor {selectedRoomFloorOptionLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className={styles.roomHudSurfaceGrid}>
                      <label className={styles.roomHudSurface}>
                        <strong>Floor</strong>
                        <NativeSelect
                          className={styles.roomHudSelect}
                          onChange={(event) => onSelectedRoomFloorSelect?.(event.target.value)}
                          value={selectedRoomFloorValue ?? ''}
                        >
                          {selectedRoomFloorOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </NativeSelect>
                      </label>
                      <label className={styles.roomHudSurface}>
                        <strong>Wall brush</strong>
                        <NativeSelect
                          className={styles.roomHudSelect}
                          onChange={(event) => onSelectedRoomWallBrushSelect?.(event.target.value)}
                          value={selectedRoomWallBrushValue ?? ''}
                        >
                          {selectedRoomWallBrushOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </NativeSelect>
                      </label>
                    </div>
                    <div className={styles.roomHudActions}>
                      <button
                        className={styles.roomHudAction}
                        onClick={onSelectedRoomFloorApply}
                        type="button"
                      >
                        Apply floor
                      </button>
                      <button
                        className={styles.roomHudAction}
                        onClick={onSelectedRoomWallApply}
                        type="button"
                      >
                        Apply wall to all
                      </button>
                    </div>
                  </div>
                </details>
                <div className={styles.roomHudEditor}>
                  <div className={styles.objectHudSectionLabel}>Edit surfaces</div>
                  <div className={styles.wallEditHudTools}>
                    <button
                      className={`${styles.wallEditHudToggle} ${showWallEditOverlay && activeWallEditTool === 'floor' ? styles.wallEditHudToggleActive : ''}`}
                      onClick={() => {
                        if (showWallEditOverlay && activeWallEditTool === 'floor') {
                          onActiveWallEditClose?.();
                          return;
                        }
                        if (!showWallEditOverlay) {
                          onSelectedRoomWallEditToggle?.();
                        }
                        onActiveWallEditToolChange?.('floor');
                      }}
                      type="button"
                    >
                      Paint floor
                    </button>
                    <button
                      className={`${styles.wallEditHudToggle} ${showWallEditOverlay && activeWallEditTool === 'paint' ? styles.wallEditHudToggleActive : ''}`}
                      onClick={() => {
                        if (showWallEditOverlay && activeWallEditTool === 'paint') {
                          onActiveWallEditClose?.();
                          return;
                        }
                        if (!showWallEditOverlay) {
                          onSelectedRoomWallEditToggle?.();
                        }
                        onActiveWallEditToolChange?.('paint');
                      }}
                      type="button"
                    >
                      Paint wall
                    </button>
                    <button
                      className={`${styles.wallEditHudToggle} ${showWallEditOverlay && activeWallEditTool === 'opening' ? styles.wallEditHudToggleActive : ''}`}
                      onClick={() => {
                        if (showWallEditOverlay && activeWallEditTool === 'opening') {
                          onActiveWallEditClose?.();
                          return;
                        }
                        if (!showWallEditOverlay) {
                          onSelectedRoomWallEditToggle?.();
                        }
                        onActiveWallEditToolChange?.('opening');
                      }}
                      type="button"
                    >
                      Remove wall
                    </button>
                    <button
                      className={`${styles.wallEditHudToggle} ${showWallEditOverlay && activeWallEditTool === 'tile' ? styles.wallEditHudToggleActive : ''}`}
                      onClick={() => {
                        if (showWallEditOverlay && activeWallEditTool === 'tile') {
                          onActiveWallEditClose?.();
                          return;
                        }
                        if (!showWallEditOverlay) {
                          onSelectedRoomWallEditToggle?.();
                        }
                        onActiveWallEditToolChange?.('tile');
                      }}
                      type="button"
                    >
                      Remove tile
                    </button>
                    <button
                      className={`${styles.wallEditHudToggle} ${showWallEditOverlay && activeWallEditTool === 'door' ? styles.wallEditHudToggleActive : ''}`}
                      onClick={() => {
                        if (showWallEditOverlay && activeWallEditTool === 'door') {
                          onActiveWallEditClose?.();
                          return;
                        }
                        if (!showWallEditOverlay) {
                          onSelectedRoomWallEditToggle?.();
                        }
                        onActiveWallEditToolChange?.('door');
                      }}
                      type="button"
                    >
                      Door tool
                    </button>
                  </div>
                  <p className={styles.roomHudHint}>
                    {showWallEditOverlay
                      ? activeWallEditTool === 'door'
                        ? 'Click a shared wall to review a connection or a fitted panel to remove it.'
                        : activeWallEditTool === 'floor'
                          ? 'Click cells inside the selected room to paint floor overrides with the current floor selection.'
                          : activeWallEditTool === 'tile'
                            ? 'Click north wall tiles to hide or restore the wall tile while keeping the white room border.'
                            : 'Click perimeter wall cells on the canvas to paint, remove, or place doors with the current wall brush. Painting the same wall as the room default will not look different.'
                      : 'Choose a tool, then click a tile in the room.'}
                  </p>
                </div>
                <div className={styles.roomHudEditor}>
                  <div className={styles.roomHudActions}>
                    <button
                      className={styles.roomHudActionMuted}
                      onClick={onSelectedRoomDelete}
                      type="button"
                    >
                      Delete room
                    </button>
                  </div>
                  <p className={styles.roomHudHint}>
                    Drag a right, bottom or corner handle to resize.
                  </p>
                </div>
              </div>
            )}
          </div>
        </InspectorPortal>
      ) : null}
    </>
  );
}
