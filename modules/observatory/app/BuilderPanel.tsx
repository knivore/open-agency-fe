import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import {
  Lock,
  Unlock,
  Pause,
  Play,
  Footprints,
  SquareMousePointer,
  Copy,
  RotateCw,
} from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { observatoryRuntimeDemoFixtures } from '@/modules/observatory/runtime/demoFixtures';
import { writeObservatoryAgentVisibilityMode } from '@/modules/observatory/runtime/agentVisibility';
import { cloneObservatoryLayout } from '@/modules/observatory/engine/world/layoutEditing';
import type { BuilderSession } from './useBuilderSession';
import type { useRuntimeEvents } from './useRuntimeEvents';
import { type useRuntimeLayoutStorage, createRepoPublishedLayout } from './useRuntimeLayoutStorage';
import type { useRuntimePreview } from './useRuntimePreview';
import type { useCanvasEditing } from './useCanvasEditing';
import type { useBuilderPanels } from './useBuilderPanels';
import type { createPlacementActions } from './placementActions';
import type { createObjectActions } from './objectActions';
import builder from './BuilderToolbar.module.css';
import { panelTitle } from '../builder/BuilderTools';
import styles from './ObservatoryRuntimeSurface.module.css';
import { RuntimeStatusMetric } from './ViewerControls';
import { rotateOfficeArtwork, observatoryObjectGroup } from '../engine/world/officeAssemblies';
import { DoorwayGuide } from '../components/DoorwayGuide';
import { SetupPreview } from '../components/SetupPreview';
import { SetupShelf } from '../builder/Furniture';
import { replaceSetup } from '../builder/replaceSetup';
import { planDoorway } from '../engine/world/doorGuide';
import { RuntimeDebugPanel } from './RuntimeDebugPanel';

const ManualLayoutEditorPanel = dynamic(
  () => import('@/modules/observatory/components/ManualLayoutEditorPanel'),
  { ssr: false }
);

function scrollPanelToTop(node: HTMLHeadingElement | null) {
  if (node?.parentElement) node.parentElement.scrollTop = 0;
}

interface BuilderPanelProps {
  session: BuilderSession;
  compact: boolean;
  readOnly: boolean;
  builderActions?: ReactNode;
  events: ReturnType<typeof useRuntimeEvents>;
  storage: ReturnType<typeof useRuntimeLayoutStorage>;
  preview: ReturnType<typeof useRuntimePreview>;
  editor: ReturnType<typeof useCanvasEditing>;
  panels: ReturnType<typeof useBuilderPanels>;
  onUpdateLayout: ReturnType<typeof createPlacementActions>['updateLayout'];
  onPlacementRequest: ReturnType<typeof createPlacementActions>['requestPlacement'];
  onDuplicate: ReturnType<typeof createObjectActions>['duplicate'];
}

export function BuilderPanel({
  compact,
  readOnly,
  builderActions,
  session,
  events,
  storage,
  preview,
  editor,
  panels,
  onUpdateLayout: updateLayout,
  onPlacementRequest: requestPlacement,
  onDuplicate,
}: BuilderPanelProps) {
  const { layout, setLayout, canvasEditResult, setCanvasEditResult, commitEdit } = session.history;
  const { tool, showWalkability, setShowWalkability, collapsed, inspecting, chooseTool } =
    session.tools;
  const {
    canvasSelection,
    setPrimarySelection,
    batch,
    setBatch,
    setCanvasSelection,
    replacing,
    setReplacing,
    clearBuilderSelection,
  } = session.selection;
  const {
    setDoorPlan,
    canvasWallEditRoom,
    setCanvasWallEditRoom,
    canvasWallEditEnabled,
    setCanvasWallEditEnabled,
    canvasWallEditTool,
    setCanvasWallEditTool,
  } = session.walls;
  const {
    builderCanvasPresentation,
    setBuilderCanvasPresentation,
    builderRuntimeDemoId,
    setBuilderRuntimeDemoId,
  } = session.preview;
  const { pendingPlacement, paletteDrag, setPaletteDrag, stopPlacement } = session.placement;
  const { paused, resetRuntime, playSamples } = events;
  const { layoutHydrated, draftSaveStatus, setNewerDeployment } = storage;
  const {
    setViewerMapId,
    builderRuntimeDemo,
    editingMap,
    registryAssetsById,
    activeLayout,
    runtimeStatus,
  } = preview;
  const {
    layoutInspection,
    canEditDoor,
    guide,
    commitDoor,
    selectedCanvasObjectState,
    tray,
    picks,
    batchObjects,
  } = editor;
  const {
    builderAgentActivityEnabled,
    setBuilderAgentActivityEnabled,
    debugPanelOpen,
    setDebugPanelOpen,
    historyTarget,
    setTestTarget,
    setAssetPackOpen,
    builderCameraLocked,
    setBuilderCameraLocked,
    builderAgentVisibilityDefault,
    setBuilderAgentVisibilityDefault,
    scrollCanvasIntoView,
    setInspectorTarget,
  } = panels;
  return layout && editingMap ? (
    <div className={builder.side} hidden={collapsed} role="region" aria-label="Builder panel">
      <h2 className={builder.heading} key={tool} ref={scrollPanelToTop}>
        {panelTitle[tool]}
      </h2>
      {tool === 'more' && (
        <>
          <div className={builder.tools}>{builderActions}</div>
          <div className={builder.tools}>
            <Button
              size="sm"
              variant={builderCameraLocked ? 'secondary' : 'ghost'}
              aria-pressed={builderCameraLocked}
              onClick={() => setBuilderCameraLocked(!builderCameraLocked)}
            >
              {builderCameraLocked ? <Lock /> : <Unlock />} Lock camera
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setBuilderAgentActivityEnabled(!builderAgentActivityEnabled)}
            >
              {builderAgentActivityEnabled ? (
                <>
                  <Pause />
                  Pause roaming
                </>
              ) : (
                <>
                  <Play />
                  Resume roaming
                </>
              )}
            </Button>
          </div>
          <div className={builder.preview}>
            <div role="group" aria-label="Canvas framing">
              {(
                [
                  ['builder', 'Builder'],
                  ['viewerCompact', 'Compact'],
                  ['viewerFull', 'Full 1024'],
                ] as const
              ).map(([mode, label]) => (
                <Button
                  key={mode}
                  size="sm"
                  variant={builderCanvasPresentation === mode ? 'default' : 'ghost'}
                  aria-pressed={builderCanvasPresentation === mode}
                  onClick={() => setBuilderCanvasPresentation(mode)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <details className={builder.settings}>
              <summary>
                Runtime preview{builderRuntimeDemo && ' · ' + builderRuntimeDemo.label}
              </summary>
              <div className={builder.fields}>
                <label>
                  Scenario
                  <NativeSelect
                    value={builderRuntimeDemoId}
                    onChange={(event) => {
                      setBuilderRuntimeDemoId(event.target.value);
                      setViewerMapId(null);
                      clearBuilderSelection();
                    }}
                  >
                    <option value="none">No active demo</option>
                    {observatoryRuntimeDemoFixtures.map((fixture) => (
                      <option key={fixture.id} value={fixture.id}>
                        {fixture.label}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label>
                  Default agents in Runs
                  <NativeSelect
                    value={builderAgentVisibilityDefault}
                    onChange={(event) => {
                      const mode = event.target.value as typeof builderAgentVisibilityDefault;
                      setBuilderAgentVisibilityDefault(mode);
                      writeObservatoryAgentVisibilityMode(mode);
                    }}
                  >
                    <option value="workflow">Workflow agents</option>
                    <option value="executedWorkflow">Executed workflows</option>
                    <option value="all">All agents</option>
                  </NativeSelect>
                </label>
              </div>
              {builderRuntimeDemo && <p>{builderRuntimeDemo.description}</p>}
              <div className={styles.demoMetricRow}>
                <RuntimeStatusMetric label="Runs" value={runtimeStatus.previewRunCount} />
                <RuntimeStatusMetric label="Workflows" value={runtimeStatus.workflowCount} />
                <RuntimeStatusMetric label="Events" value={runtimeStatus.eventCount} />
                <RuntimeStatusMetric label="Logs" value={runtimeStatus.logCount} />
              </div>
              <div className={styles.actions}>
                <button
                  disabled={paused}
                  className={styles.button}
                  type="button"
                  onClick={playSamples}
                >
                  Replay sample events
                </button>
                <button
                  className={`${styles.button} ${styles.buttonSecondary}`}
                  type="button"
                  onClick={resetRuntime}
                >
                  Reset runtime state
                </button>
              </div>
            </details>
          </div>
        </>
      )}
      <div ref={setTestTarget} hidden={tool !== 'test'} />
      {tool === 'test' && (
        <Button
          size="sm"
          variant={showWalkability ? 'secondary' : 'ghost'}
          aria-pressed={showWalkability}
          onClick={() => setShowWalkability(!showWalkability)}
        >
          <Footprints />
          Walkable tiles
        </Button>
      )}
      {tool === 'select' && !builderRuntimeDemo && !canvasWallEditEnabled && !pendingPlacement && (
        <div className={builder.tools} role="group" aria-label="Furniture tools">
          <Button
            size="sm"
            variant={batch ? 'secondary' : 'ghost'}
            aria-pressed={!!batch}
            disabled={!layoutHydrated || paused}
            onClick={() => {
              if (!batch && canvasSelection?.kind !== 'object') setPrimarySelection(null);
              setReplacing(null);
              setBatch(batch ? null : []);
            }}
          >
            <SquareMousePointer />
            Multi-select
          </Button>
          {picks.length > 0 && (
            <>
              {batch && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!layoutHydrated || paused}
                  onClick={onDuplicate}
                >
                  <Copy />
                  Duplicate selection
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                title="Turn the selected artwork 90° clockwise without changing navigation tiles"
                disabled={!layoutHydrated || paused}
                onClick={() => {
                  if (!layout || !editingMap) return;
                  const result = rotateOfficeArtwork(layout, editingMap.id, picks);
                  commitEdit(result);
                }}
              >
                <RotateCw />
                Rotate artwork
              </Button>
            </>
          )}
          <span role="status">
            {batch
              ? `${picks.length} selected · ${batchObjects?.length ?? 0} parts. Click to add or remove.`
              : picks.length
                ? `Drag to snap to tiles · Artwork ${(selectedCanvasObjectState?.render?.quarterTurns ?? 0) * 90}°`
                : 'Select a room or item on the floor.'}
          </span>
          {canvasEditResult && !canvasEditResult.changed && (
            <span role="alert" style={{ visibility: paletteDrag ? 'hidden' : undefined }}>
              {canvasEditResult.message}
            </span>
          )}
        </div>
      )}

      {guide && (
        <DoorwayGuide
          plan={guide}
          onApply={() => commitDoor(false)}
          onSingle={() => commitDoor(true)}
          onCancel={() => setDoorPlan(null)}
        />
      )}
      {inspecting && selectedCanvasObjectState && (
        <div className={builder.selection}>
          <SetupPreview
            parts={observatoryObjectGroup(editingMap, selectedCanvasObjectState.id)}
            assets={registryAssetsById}
            tile={layout.world.grid.tileSize}
          />
        </div>
      )}
      <div ref={setInspectorTarget} className={styles.inspectorHost} hidden={!inspecting} />
      {inspecting && selectedCanvasObjectState && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            chooseTool('test');
            setShowWalkability(true);
          }}
        >
          <Footprints /> Test access
        </Button>
      )}
      {inspecting && selectedCanvasObjectState && !batch && (
        <details
          className={builder.replace}
          key={selectedCanvasObjectState.id}
          open={replacing === selectedCanvasObjectState.id}
          onToggle={(event) => {
            setReplacing(event.currentTarget.open ? selectedCanvasObjectState.id : null);
          }}
        >
          <summary>Replace setup</summary>
          {replacing === selectedCanvasObjectState.id && (
            <>
              <p>
                Choose a complete setup to replace the selection in this room. Undo restores the
                original.
              </p>
              <SetupShelf
                tray={tray}
                assets={registryAssetsById}
                disabled={paused || !layoutHydrated}
                onReplace={(setup) => {
                  const result = replaceSetup(
                    layout,
                    editingMap.id,
                    selectedCanvasObjectState.id,
                    setup,
                    registryAssetsById
                  );
                  if (!commitEdit(result) || !result.selectedObjectId) return;
                  setCanvasSelection({
                    kind: 'object',
                    id: result.selectedObjectId,
                    label: setup.label,
                  });
                }}
              />
            </>
          )}
        </details>
      )}
      {layoutInspection && (inspecting || tool === 'test' || tool === 'publish') ? (
        <details
          className={`${styles.canvasTuner} ${styles.layoutChecks}`}
          open={
            tool === 'test' || layoutInspection.issues.some((issue) => issue.severity === 'error')
          }
        >
          <summary>
            Layout checks · {layoutInspection.issues.length}{' '}
            {layoutInspection.issues.length === 1 ? 'alert' : 'alerts'}
          </summary>
          <p>
            {layoutInspection.reachableWorkstations} of {layoutInspection.workstations} workstations
            reachable · {layoutInspection.seats} chairs
            {activeLayout?.world.maps[0]?.stairs?.map((flight) => (
              <span key={flight.destination}>
                {' '}
                · Stairs {flight.step === 1 ? 'up' : 'down'} to level {flight.level}
              </span>
            ))}
          </p>
          {layoutInspection.issues.length === 0 ? (
            <p>Entrances are clear and all workstations and chairs are reachable.</p>
          ) : (
            layoutInspection.issues.map((issue, index) =>
              !issue.roomId && !issue.objectId ? (
                <p key={index}>{issue.message}</p>
              ) : (
                <button
                  key={index}
                  type="button"
                  className={styles.button}
                  onClick={() => {
                    if (issue.doorTarget && canEditDoor) {
                      const plan = planDoorway(
                        editingMap,
                        issue.doorTarget,
                        registryAssetsById,
                        layout.world.grid.tileSize,
                        true
                      );
                      if (plan) {
                        clearBuilderSelection();
                        const selection = { id: plan.roomId, label: plan.from };
                        setCanvasSelection({ ...selection, kind: 'room' });
                        setCanvasWallEditRoom(selection);
                        setCanvasWallEditTool('door');
                        setCanvasWallEditEnabled(true);
                        setDoorPlan(plan);
                        return;
                      }
                    }
                    const object = editingMap.objects.find(
                      (candidate) => candidate.id === issue.objectId
                    );
                    if (object)
                      setCanvasSelection({
                        kind: 'object',
                        id: object.id,
                        label: registryAssetsById.get(object.assetId)?.label ?? object.assetId,
                      });
                    else {
                      const room = editingMap.rooms.find(
                        (candidate) => candidate.id === issue.roomId
                      );
                      if (room) setCanvasSelection({ kind: 'room', id: room.id, label: room.name });
                    }
                  }}
                >
                  {issue.doorTarget && canEditDoor
                    ? 'Review doorway'
                    : issue.severity === 'error'
                      ? 'Fix'
                      : 'Check'}
                  : {issue.message}
                </button>
              )
            )
          )}
        </details>
      ) : null}
      {
        <ManualLayoutEditorPanel
          tool={tool}
          tray={tray}
          activeSetupId={pendingPlacement?.kind === 'setup' ? pendingPlacement.setup.id : undefined}
          historyTarget={historyTarget}
          createDefaultLayout={createRepoPublishedLayout}
          disabled={paused || !layoutHydrated || !!builderRuntimeDemo}
          draftSaveStatus={draftSaveStatus}
          hasPlacementErrors={Boolean(
            layoutInspection?.issues.some((issue) => issue.severity === 'error')
          )}
          canvasSelection={canvasSelection}
          canvasEditResult={canvasEditResult}
          canvasWallEditEnabled={canvasWallEditEnabled}
          canvasWallEditRoom={canvasWallEditRoom}
          canvasWallEditTool={canvasWallEditTool}
          layout={layout}
          mapId={editingMap.id}
          onCanvasWallEditEnabledChange={(enabled) => {
            setDoorPlan(null);
            setCanvasWallEditEnabled(enabled);
          }}
          onCanvasWallEditRoomChange={(room) => {
            setDoorPlan(null);
            setCanvasWallEditRoom(room);
          }}
          onCanvasWallEditToolChange={(tool) => {
            setDoorPlan(null);
            setCanvasWallEditTool(tool);
          }}
          onLocate={(mapId, objectId, roomId) => {
            const floor = layout?.world.maps.find((m) => m.id === mapId);
            if (!floor) return;
            const object = floor.objects.find((o) => o.id === objectId);
            const room = floor.rooms.find((r) => r.id === roomId);
            setDoorPlan(null);
            setCanvasWallEditEnabled(false);
            setCanvasEditResult(null);
            stopPlacement();
            setViewerMapId(mapId);
            setCanvasSelection(
              object
                ? {
                    kind: 'object',
                    id: object.id,
                    label: registryAssetsById.get(object.assetId)?.label ?? object.assetId,
                  }
                : room
                  ? { kind: 'room', id: room.id, label: room.name }
                  : null
            );
            scrollCanvasIntoView();
          }}
          onCanvasSelectionClear={() => {
            setCanvasSelection(null);
            setCanvasEditResult(null);
          }}
          onPlacementRequest={requestPlacement}
          onPaletteDrag={setPaletteDrag}
          onResetBlank={() => {
            setCanvasSelection(null);
            setCanvasWallEditRoom(null);
            setCanvasWallEditEnabled(false);
            setCanvasWallEditTool('opening');
            setCanvasEditResult(null);
          }}
          onOpenAssetPack={() => setAssetPackOpen(true)}
          onLayoutChange={updateLayout}
          onPublishedLayout={(publishedLayout) => {
            setNewerDeployment(null);
            setLayout(cloneObservatoryLayout(publishedLayout));
          }}
        />
      }
      {tool === 'more' && (
        <RuntimeDebugPanel
          events={events}
          readOnly={readOnly}
          compact={compact}
          open={debugPanelOpen}
          onToggle={() => setDebugPanelOpen((open) => !open)}
        />
      )}
    </div>
  ) : null;
}
