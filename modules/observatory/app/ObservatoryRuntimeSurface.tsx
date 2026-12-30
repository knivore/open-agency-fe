'use client';

import { DoorwayGuide } from '../components/DoorwayGuide';
import { planDoorway } from '../engine/world/doorGuide';
import { navigationMaps, stairIssues } from '../engine/world/stairs';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import { observatoryLayoutContentKey } from '../engine/world/layoutContentKey';
import {
  OBSERVATORY_DRAFT_LAYOUT_STORAGE_KEY,
  writeObservatoryLayoutToStorage,
} from '../engine/world/layoutPersistence';
import { NativeSelect } from '@/components/library/shadcn/select';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Button } from '@/components/library/shadcn/button';
import {
  Copy,
  Footprints,
  Magnet,
  Lock,
  Unlock,
  Pause,
  Play,
  RotateCw,
  SquareMousePointer,
} from 'lucide-react';
import { BuilderToolbar, BuilderTools, panelTitle } from '../builder/BuilderTools';
import { replaceSetup } from '../builder/replaceSetup';
import { QuickTray, SetupShelf, useFurnitureTray } from '../builder/Furniture';
import { SetupPreview } from '../components/SetupPreview';
import builder from './BuilderToolbar.module.css';
import ObservatoryGameCanvas from '@/modules/observatory/components/ObservatoryGameCanvas';
import RuntimeActivityFeed, {
  type ObservatoryFeedLevelFilter,
} from '@/modules/observatory/components/RuntimeActivityFeed';
import RuntimeRawEventPanel from '@/modules/observatory/components/RuntimeRawEventPanel';
import RuntimeReplayControls from '@/modules/observatory/components/RuntimeReplayControls';
import RuntimeSourceManager from '@/modules/observatory/components/RuntimeSourceManager';
import RuntimeStateSummary from '@/modules/observatory/components/RuntimeStateSummary';
import { dispatchObservatoryAgentVisualState } from '@/modules/observatory/engine/rendering/agentVisualState';
import { objectCollisionGridRect } from '@/modules/observatory/engine/rendering/agentBehaviorTargets';
import { pointInRoom } from '@/modules/observatory/engine/world/roomShape';
import { getOfficeAssets } from '@/modules/observatory/engine/assets/moduleFullAssetRegistry';
import {
  observatoryAssetSourceSize,
  scaleObservatoryObject,
} from '@/modules/observatory/engine/world/objectGeometry';
import { arrangementGuide, commitArrangement, selectionGuide, type Plan } from '../builder/arrange';
import { PlacementBar } from '../builder/ArrangementControls';
import type { ObservatoryPlacementRequest } from '../engine/world/placementPreview';
import {
  deleteOfficeAssembly,
  duplicateOfficeAssembly,
  observatoryObjectGroup,
  rotateOfficeArtwork,
  selectedOfficeObjects,
} from '../engine/world/officeAssemblies';
import type { ObservatoryCanvasGridClick } from '@/modules/observatory/engine/selection';
import type { RunSessionSummary } from '@/types/runtime';
import type { WorkflowDefinition } from '@/types/workflows';
import {
  cloneObservatoryLayout,
  deleteObservatoryRoom,
  moveObservatoryRoom,
  resizeObservatoryRoom,
  setObservatoryRoomFloorAsset,
  setObservatoryRoomFloorCellAsset,
  setObservatoryRoomWallAsset,
  setObservatoryRoomWallCellAsset,
  applyDoorwayPlan,
  toggleObservatoryRoomWallCellKind,
  toggleObservatoryRoomWallTile,
  type ObservatoryUpdateObjectInput,
  updateObservatoryObject,
} from '@/modules/observatory/engine/world/layoutEditing';
import type {
  ObservatoryLayoutDocument,
  ObservatoryLayoutIssue,
} from '@/modules/observatory/engine/world/layoutTypes';
import {
  readObservatoryDraftLayoutFromStorage,
  readObservatoryViewerLayoutFromStorage,
} from '@/modules/observatory/engine/world/layoutPersistence';
import { validateObservatoryLayout } from '@/modules/observatory/engine/world/layoutValidation';
import repoPublishedLayout from '@/modules/observatory/layouts/publishedLayout.json';
import { createObservatoryLocalSdkClient } from '@/modules/observatory/integrations/localSdkClient';
import { createObservatoryPostMessageReceiver } from '@/modules/observatory/integrations/postMessageBridge';
import { createObservatorySourceRegistry } from '@/modules/observatory/integrations/sourceRegistry';
import { normalizeObservatoryRuntimeEvent } from '@/modules/observatory/runtime/eventNormalizer';
import type {
  ObservatoryEventValidationIssue,
  ObservatoryNormalizedOfficeEvent,
} from '@/modules/observatory/runtime/events';
import { observatoryRuntimeDemoFixtures } from '@/modules/observatory/runtime/demoFixtures';
import {
  createObservatoryLayoutInspectionLogEntries,
  createObservatoryRuntimeContextInspectionLogEntries,
  createObservatoryStaticRuntimeLogAdapter,
} from '@/modules/observatory/runtime/inspectionLogs';
import { observatorySampleExternalRuntimeEvents } from '@/modules/observatory/runtime/sampleEvents';
import {
  mapRuntimeStateToAgentVisualStates,
  mapRuntimeStateToRoomVisualStates,
} from '@/modules/observatory/runtime/visualBehaviorMapping';
import {
  type ObservatoryAgentVisibilityMode,
  readObservatoryAgentVisibilityMode,
  writeObservatoryAgentVisibilityMode,
} from '@/modules/observatory/runtime/agentVisibility';
import { createInitialObservatoryRuntimeVisualState } from '@/modules/observatory/runtime/visualState';
import { createObservatoryRuntimeVisualStore } from '@/modules/observatory/state/runtimeVisualStore';
import { useObservatoryRuntimeVisualStoreSnapshot } from '@/modules/observatory/state/useRuntimeVisualStore';
import styles from './ObservatoryRuntimeSurface.module.css';
import {
  PublishedLayoutEmptyState,
  ObservatoryViewerControls,
  RuntimeStatusMetric,
} from './ViewerControls';
import { SelectionDrawer } from './SelectionDrawer';
import {
  getRunWorkflowId,
  getVisualizableRuns,
  getVisualizableRuntimeContexts,
  summarizeRuntimeContext,
  ensureRuntimeOverflowMaps,
  assignRuntimeWorkflowMapIds,
  selectObservatoryLayoutMap,
} from './runtimeFloors';
import {
  createLayoutAgentSources,
  applyIdleAgentsToLayout,
  applyRuntimeAgentsToLayout,
} from './runtimeAgents';
import {
  createAmbientAgentVisualStates,
  type AmbientSocialState,
  createAmbientSocialState,
  enrichRuntimeAgentVisualStateWithChatter,
} from './ambientActivity';
import { useBuilderSession } from './useBuilderSession';

const AssetPackSummary = dynamic(
  () => import('@/modules/observatory/components/AssetPackSummary'),
  { ssr: false }
);

const ManualLayoutEditorPanel = dynamic(
  () => import('@/modules/observatory/components/ManualLayoutEditorPanel'),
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

function scrollPanelToTop(node: HTMLHeadingElement | null) {
  if (node?.parentElement) node.parentElement.scrollTop = 0;
}

export default function ObservatoryRuntimeSurface({
  agents = [],
  compact = false,
  layoutSource = 'storedOrRepo',
  mode,
  builderActions,
  readOnly = false,
  runtimeContext = [],
  runtimeObjectOverlays = true,
  runtimePreviewMode = 'live',
  runs = [],
  useLayoutAgentsWhenEmpty = true,
}: ObservatoryRuntimeSurfaceProps) {
  const resolvedMode = mode ?? (compact || readOnly ? 'embed' : 'builder');
  const isBuilderMode = resolvedMode === 'builder';
  const isViewerMode = resolvedMode === 'viewer';
  const isEmbedMode = resolvedMode === 'embed';
  const normalizedSampleEvents = useMemo(
    () =>
      observatorySampleExternalRuntimeEvents.flatMap((event) => {
        const result = normalizeObservatoryRuntimeEvent(event);
        return result.event ? [result.event] : [];
      }),
    []
  );
  // Sample events refer to the demo office. Applying them on load claims the real office's
  // idle agents with stale room assignments and prevents their normal background roaming.
  const initialRuntimeState = useMemo(() => createInitialObservatoryRuntimeVisualState(), []);
  const runtimeStore = useMemo(
    () => createObservatoryRuntimeVisualStore(initialRuntimeState),
    [initialRuntimeState]
  );
  const state = useObservatoryRuntimeVisualStoreSnapshot(runtimeStore);
  const [paused, setPaused] = useState(false);
  const [levelFilter, setLevelFilter] = useState<ObservatoryFeedLevelFilter>('all');
  const [bridgeIssues, setBridgeIssues] = useState<ObservatoryEventValidationIssue[]>([]);
  const [rawEventIssues, setRawEventIssues] = useState<ObservatoryEventValidationIssue[]>([]);
  const [acceptedEventCount, setAcceptedEventCount] = useState(0);
  const [ambientTick, setAmbientTick] = useState(0);
  const [builderAgentActivityEnabled, setBuilderAgentActivityEnabled] = useState(true);
  const [replayEvents, setReplayEvents] = useState<ObservatoryNormalizedOfficeEvent[]>([]);
  const [replayCursor, setReplayCursor] = useState(-1);
  const replayEventsRef = useRef<ObservatoryNormalizedOfficeEvent[]>([]);
  const ambientSocialStateRef = useRef<AmbientSocialState>(createAmbientSocialState());
  const [debugPanelOpen, setDebugPanelOpen] = useState(false);
  const session = useBuilderSession(isBuilderMode, createRepoPublishedLayout);
  const {
    layout,
    setLayout,
    replaceLayout,
    canUndo,
    canRedo,
    beginGesture,
    endGesture,
    undo,
    redo,
    canvasEditResult,
    setCanvasEditResult,
    commitEdit,
  } = session.history;
  const {
    tool,
    showWalkability,
    setShowWalkability,
    collapsed,
    setCollapsed,
    inspecting,
    chooseTool,
  } = session.tools;
  const {
    canvasSelection,
    setPrimarySelection,
    batch,
    setBatch,
    setCanvasSelection,
    replacing,
    setReplacing,
    editWholeSetup,
    setEditWholeSetup,
    clearBuilderSelection,
    handleCanvasSelectionChange,
  } = session.selection;
  const {
    doorPlan,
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
  const {
    pendingPlacement,
    setPendingPlacement,
    placementPoint,
    setPlacementPoint,
    paletteDrag,
    setPaletteDrag,
    repeat,
    setRepeat,
    start,
    setStart,
    snap,
    setSnap,
    gap,
    setGap,
    stopPlacement,
  } = session.placement;
  const [historyTarget, setHistoryTarget] = useState<HTMLDivElement | null>(null);
  const [testTarget, setTestTarget] = useState<HTMLDivElement | null>(null);
  const [assetPackOpen, setAssetPackOpen] = useState(false);
  const [builderCameraLocked, setBuilderCameraLocked] = useState(false);
  const [builderAgentVisibilityDefault, setBuilderAgentVisibilityDefault] =
    useState<ObservatoryAgentVisibilityMode>('workflow');
  const [roomHudBrushState, setRoomHudBrushState] = useState<{
    floorAssetId: string | null;
    key: string;
    wallBrushAssetId: string | null;
  }>({ floorAssetId: null, key: '', wallBrushAssetId: null });
  const [viewerRoomFilter, setViewerRoomFilter] = useState<
    'all' | 'commons' | 'runtime' | 'workspace'
  >('all');
  const [viewerLayerFilter, setViewerLayerFilter] = useState<'all' | 'agents' | 'objects'>('all');
  const [viewerSearch, setViewerSearch] = useState('');
  const [viewerMapId, setViewerMapId] = useState<string | null>(null);
  const [sampleEventCursor, setSampleEventCursor] = useState(0);
  const [layoutHydrated, setLayoutHydrated] = useState(false);
  const [draftSaveStatus, setDraftSaveStatus] = useState('Loading draft…');
  const [newerDeployment, setNewerDeployment] = useState<ObservatoryLayoutDocument | null>(null);
  const canvasColumn = useRef<HTMLDivElement>(null);
  const [inspectorTarget, setInspectorTarget] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    // A deep palette scroll must not hide the inspector when the selection changes.
    // Only scroll the tools pane so selecting a tile never moves the canvas.
    if (canvasSelection?.kind === 'object' || canvasSelection?.kind === 'room') {
      inspectorTarget?.parentElement?.scrollTo?.({ top: 0 });
    }
  }, [canvasSelection?.kind, canvasSelection?.id, inspectorTarget]);
  const [viewerLayoutStatus, setViewerLayoutStatus] = useState<
    'invalid' | 'loading' | 'missing' | 'ready'
  >(isBuilderMode ? 'ready' : 'loading');
  const [viewerLayoutIssues, setViewerLayoutIssues] = useState<ObservatoryLayoutIssue[]>([]);
  const sourceRegistry = useMemo(() => createObservatorySourceRegistry(), []);
  const sourceStatuses = useMemo(() => sourceRegistry.listSources(), [sourceRegistry]);

  useEffect(() => {
    if (!isBuilderMode) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setBuilderAgentVisibilityDefault(readObservatoryAgentVisibilityMode('workflow'));
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [isBuilderMode]);

  const builderRuntimeDemo = useMemo(
    () =>
      observatoryRuntimeDemoFixtures.find((fixture) => fixture.id === builderRuntimeDemoId) ?? null,
    [builderRuntimeDemoId]
  );
  const effectiveAgents = builderRuntimeDemo?.agents ?? agents;
  const effectiveRuntimeContext = builderRuntimeDemo?.runtimeContext ?? runtimeContext;
  const effectiveRuntimePreviewMode: ObservatoryRuntimePreviewMode = builderRuntimeDemo
    ? 'live'
    : runtimePreviewMode;
  const effectiveRuns = builderRuntimeDemo
    ? builderRuntimeDemo.runtimeContext.map((context) => context.run)
    : runs;
  const isRuntimeCanvasMode = isViewerMode || isEmbedMode || Boolean(builderRuntimeDemo);
  const canvasViewFilter = useMemo(() => {
    if (!isViewerMode && !isEmbedMode) {
      return undefined;
    }

    return {
      layer: viewerLayerFilter,
      roomKind: viewerRoomFilter,
      search: viewerSearch,
    };
  }, [isEmbedMode, isViewerMode, viewerLayerFilter, viewerRoomFilter, viewerSearch]);
  const runtimeSourceRuns = useMemo(
    () =>
      effectiveRuntimeContext.length > 0
        ? effectiveRuntimeContext.map((context) => context.run)
        : effectiveRuns,
    [effectiveRuntimeContext, effectiveRuns]
  );
  const visualizedRuntimeSourceRuns = useMemo(
    () => getVisualizableRuns(runtimeSourceRuns, effectiveRuntimePreviewMode),
    [effectiveRuntimePreviewMode, runtimeSourceRuns]
  );
  const runtimeViewerLayout = useMemo(() => {
    if (!layout || !isRuntimeCanvasMode) {
      return layout;
    }

    return runtimeObjectOverlays
      ? ensureRuntimeOverflowMaps(layout, visualizedRuntimeSourceRuns)
      : layout;
  }, [isRuntimeCanvasMode, layout, runtimeObjectOverlays, visualizedRuntimeSourceRuns]);
  const viewerMaps = runtimeViewerLayout?.world.maps ?? [];
  const selectedViewerMapId =
    viewerMapId && viewerMaps.some((map) => map.id === viewerMapId)
      ? viewerMapId
      : (viewerMaps[0]?.id ?? null);
  const editingMap =
    layout?.world.maps.find((map) => map.id === selectedViewerMapId) ??
    (!isRuntimeCanvasMode ? layout?.world.maps[0] : undefined);
  const workflowMapAssignments = useMemo(
    () => assignRuntimeWorkflowMapIds(runtimeViewerLayout, visualizedRuntimeSourceRuns),
    [runtimeViewerLayout, visualizedRuntimeSourceRuns]
  );
  const selectedRuntimeContext = useMemo(
    () =>
      getVisualizableRuntimeContexts(effectiveRuntimeContext, effectiveRuntimePreviewMode).filter(
        (context) =>
          workflowMapAssignments.get(getRunWorkflowId(context.run)) === selectedViewerMapId
      ),
    [
      effectiveRuntimeContext,
      effectiveRuntimePreviewMode,
      selectedViewerMapId,
      workflowMapAssignments,
    ]
  );
  const selectedRuns = useMemo(
    () =>
      getVisualizableRuns(effectiveRuns, effectiveRuntimePreviewMode).filter(
        (run) => workflowMapAssignments.get(getRunWorkflowId(run)) === selectedViewerMapId
      ),
    [effectiveRuns, effectiveRuntimePreviewMode, selectedViewerMapId, workflowMapAssignments]
  );
  const registryAssetsById = getOfficeAssets();
  // Derive the links before selecting a floor. Only the canvas receives
  // navigation geometry so saving, undo and reordering cannot persist stale links.
  const builderMaps = useMemo(
    () =>
      isBuilderMode && layout
        ? navigationMaps(layout.world.maps, registryAssetsById, layout.world.grid.tileSize)
        : undefined,
    [isBuilderMode, layout, registryAssetsById]
  );
  const activeLayout = useMemo(() => {
    if (!runtimeViewerLayout || (!isRuntimeCanvasMode && !isBuilderMode)) {
      return runtimeViewerLayout;
    }

    const view = builderMaps
      ? { ...runtimeViewerLayout, world: { ...runtimeViewerLayout.world, maps: builderMaps } }
      : runtimeViewerLayout;
    return selectObservatoryLayoutMap(view, selectedViewerMapId);
  }, [builderMaps, isBuilderMode, isRuntimeCanvasMode, runtimeViewerLayout, selectedViewerMapId]);
  const renderedLayout = useMemo(() => {
    if (!activeLayout || !isRuntimeCanvasMode) {
      return activeLayout;
    }

    const agentSources =
      effectiveAgents.length > 0
        ? effectiveAgents
        : useLayoutAgentsWhenEmpty
          ? createLayoutAgentSources(activeLayout)
          : [];

    if (selectedRuns.length === 0 && selectedRuntimeContext.length === 0) {
      return applyIdleAgentsToLayout(activeLayout, agentSources, useLayoutAgentsWhenEmpty);
    }

    return applyRuntimeAgentsToLayout(
      activeLayout,
      agentSources,
      selectedRuns,
      selectedRuntimeContext,
      effectiveRuntimePreviewMode,
      runtimeObjectOverlays
    );
  }, [
    activeLayout,
    effectiveAgents,
    effectiveRuntimePreviewMode,
    isRuntimeCanvasMode,
    selectedRuntimeContext,
    selectedRuns,
    runtimeObjectOverlays,
    useLayoutAgentsWhenEmpty,
  ]);
  const runtimeStatus = useMemo(
    () =>
      summarizeRuntimeContext(
        effectiveRuntimeContext,
        selectedRuntimeContext,
        renderedLayout,
        effectiveRuntimePreviewMode
      ),
    [effectiveRuntimeContext, effectiveRuntimePreviewMode, renderedLayout, selectedRuntimeContext]
  );
  // Derived stair lanes protect the flight and its landing without serialising them.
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
  const inspectionLogAdapter = useMemo(() => {
    if (!renderedLayout) {
      return createObservatoryStaticRuntimeLogAdapter([]);
    }

    const runtimeEntries =
      createObservatoryRuntimeContextInspectionLogEntries(selectedRuntimeContext);
    const layoutEntries = createObservatoryLayoutInspectionLogEntries(renderedLayout);
    return createObservatoryStaticRuntimeLogAdapter([...runtimeEntries, ...layoutEntries]);
  }, [renderedLayout, selectedRuntimeContext]);
  const renderedAgentCount = renderedLayout?.world.maps[0]?.agents.length ?? 0;
  const ambientActivityEnabled =
    (isViewerMode || (isBuilderMode && builderAgentActivityEnabled)) && renderedAgentCount > 0;

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      const draft = isBuilderMode
        ? readObservatoryDraftLayoutFromStorage(window.localStorage)
        : null;
      let deployed = createRepoPublishedLayout();
      let issues: ObservatoryLayoutIssue[] = draft?.issues ?? [];
      try {
        const response = await fetch('/api/observatory/published-layout', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message ?? 'Unable to load deployment.');
        const validation = validateObservatoryLayout(payload.layout);
        if (!validation.layout) throw new Error('Deployed layout failed validation.');
        deployed = validation.layout;
      } catch (error) {
        if (controller.signal.aborted) return;
        issues = [
          ...issues,
          {
            path: 'deployment',
            reason: `Using bundled office: ${error instanceof Error ? error.message : 'server unavailable'}`,
          },
        ];
        if (!isBuilderMode && layoutSource !== 'repo') {
          const stored = readObservatoryViewerLayoutFromStorage(window.localStorage);
          if (stored.layout) deployed = stored.layout;
        }
      }
      if (controller.signal.aborted) return;
      // The auto-saved copy can outlive several deployments. A version alone
      // cannot prove the copy is untouched, so keep it available through Undo.
      if (
        draft?.layout &&
        draft.layout.world.id === deployed.world.id &&
        (draft.layout.metadata?.version ?? 0) < (deployed.metadata?.version ?? 0) &&
        observatoryLayoutContentKey(draft.layout) !== observatoryLayoutContentKey(deployed)
      ) {
        setNewerDeployment(deployed);
      }
      replaceLayout(cloneObservatoryLayout(draft?.layout ?? deployed));
      setViewerLayoutIssues(issues);
      setViewerLayoutStatus('ready');
      setLayoutHydrated(true);
    };
    void load();
    return () => controller.abort();
  }, [isBuilderMode, layoutSource, replaceLayout]);

  useEffect(() => {
    if (!isBuilderMode || !layout || !layoutHydrated) return;
    const timer = window.setTimeout(() => {
      const result = writeObservatoryLayoutToStorage(
        window.localStorage,
        layout,
        OBSERVATORY_DRAFT_LAYOUT_STORAGE_KEY
      );
      setDraftSaveStatus(
        result.layout
          ? 'Draft saved in this browser'
          : 'Browser draft could not be saved; export a copy'
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [isBuilderMode, layout, layoutHydrated]);

  useEffect(() => {
    if (!ambientActivityEnabled) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setAmbientTick((tick) => tick + 1);
    }, 2_600);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [ambientActivityEnabled]);

  useEffect(() => {
    const currentMap = renderedLayout?.world.maps[0];
    const runtimeAgentVisualStates = mapRuntimeStateToAgentVisualStates(state).map(
      (agentState, index) =>
        enrichRuntimeAgentVisualStateWithChatter(currentMap, agentState, ambientTick + index)
    );
    const runtimeAgentIds = new Set(runtimeAgentVisualStates.map((agent) => agent.agentId));
    const ambientAgentVisualStates = createAmbientAgentVisualStates(
      renderedLayout,
      registryAssetsById,
      ambientTick,
      ambientActivityEnabled,
      ambientSocialStateRef.current
    ).filter((agent) => !runtimeAgentIds.has(agent.agentId));
    const agentVisualStates = [...runtimeAgentVisualStates, ...ambientAgentVisualStates];
    const roomVisualStates = mapRuntimeStateToRoomVisualStates(state);
    dispatchObservatoryAgentVisualState(agentVisualStates, roomVisualStates);
    const timeoutId = window.setTimeout(() => {
      dispatchObservatoryAgentVisualState(agentVisualStates, roomVisualStates);
    }, 750);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [ambientActivityEnabled, ambientTick, registryAssetsById, renderedLayout, state]);

  useEffect(() => {
    return createObservatoryPostMessageReceiver({
      getState: runtimeStore.getState,
      onAcceptedEvent: (event) => {
        setAcceptedEventCount((count) => count + 1);
        const nextEvents = [...replayEventsRef.current, event];
        replayEventsRef.current = nextEvents;
        setReplayEvents(nextEvents);
        setReplayCursor(nextEvents.length - 1);
      },
      onIssues: setBridgeIssues,
      registry: sourceRegistry,
      setState: runtimeStore.setState,
    });
  }, [runtimeStore, sourceRegistry]);

  const trackAcceptedEvent = (event: ObservatoryNormalizedOfficeEvent) => {
    setAcceptedEventCount((count) => count + 1);
    const nextEvents = [...replayEventsRef.current, event];
    replayEventsRef.current = nextEvents;
    setReplayEvents(nextEvents);
    setReplayCursor(nextEvents.length - 1);
  };

  const createLocalSdkClient = () =>
    createObservatoryLocalSdkClient({
      getState: runtimeStore.getState,
      onAcceptedEvent: trackAcceptedEvent,
      onIssues: setBridgeIssues,
      setState: runtimeStore.setState,
    });

  const pushNextSampleEvent = () => {
    if (paused || readOnly) {
      return;
    }

    const event =
      observatorySampleExternalRuntimeEvents[
        sampleEventCursor % observatorySampleExternalRuntimeEvents.length
      ];
    createLocalSdkClient().pushEvent(event);
    setSampleEventCursor((cursor) => cursor + 1);
  };

  const pushRawEvent = (rawEvent: unknown) => {
    if (paused || readOnly) {
      return;
    }

    const issues = createLocalSdkClient().pushEvent(rawEvent);
    setRawEventIssues(issues);
  };

  const updateLayout = (nextLayout: ObservatoryLayoutDocument) => {
    setLayout(cloneObservatoryLayout(nextLayout));
    stopPlacement();
    setCanvasSelection(null);
    setCanvasWallEditRoom(null);
    setCanvasWallEditEnabled(false);
    setCanvasEditResult(null);
  };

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

  const nudgeSelectedObject = (direction: 'up' | 'down' | 'left' | 'right') => {
    if (!isBuilderMode || !layout || canvasSelection?.kind !== 'object') {
      return;
    }

    const map = editingMap;
    const object = map?.objects.find((candidate) => candidate.id === canvasSelection.id);

    if (!map || !object) {
      return;
    }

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

  const deleteSelectedObject = () => {
    if (!isBuilderMode || !layout || canvasSelection?.kind !== 'object') {
      return;
    }

    const map = editingMap;
    const object = map?.objects.find((candidate) => candidate.id === canvasSelection.id);

    if (!map || !object) {
      return;
    }

    const result = deleteOfficeAssembly(layout, map.id, object.id, editWholeSetup, batch ?? []);
    if (!commitEdit(result)) return;
    setCanvasSelection(null);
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

  const updateSelectedObject = (input: ObservatoryUpdateObjectInput) => {
    if (!isBuilderMode || !layout || canvasSelection?.kind !== 'object') {
      return;
    }

    const map = editingMap;
    const object = map?.objects.find((candidate) => candidate.id === canvasSelection.id);

    if (!map || !object) {
      return;
    }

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

  const applySelectedObjectRenderSizeFromCanvas = (size: { width: number; height: number }) => {
    if (!selectedCanvasObjectState || !layout) return;
    const source = observatoryAssetSourceSize(selectedCanvasObjectAsset);
    updateSelectedObject(
      scaleObservatoryObject(
        selectedCanvasObjectState,
        selectedCanvasObjectAsset,
        size.width / source.width,
        layout.world.grid.tileSize
      )
    );
  };

  const resetSelectedObjectRenderSizeFromCanvas = () => {
    if (!selectedCanvasObjectState) {
      return;
    }

    if (!layout) return;
    updateSelectedObject(
      scaleObservatoryObject(
        selectedCanvasObjectState,
        selectedCanvasObjectAsset,
        1,
        layout.world.grid.tileSize
      )
    );
  };

  const applySelectedObjectScaleFromCanvas = (scale: number) => {
    if (!selectedCanvasObjectBaseSizePx || !Number.isFinite(scale) || scale <= 0) {
      return;
    }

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

  const applySelectedObjectRenderOffsetFromCanvas = (offset: { x: number; y: number }) => {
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

  const resetSelectedObjectRenderOffsetFromCanvas = () => {
    if (!selectedCanvasObjectState) return;
    const source = observatoryAssetSourceSize(selectedCanvasObjectAsset);
    const size = selectedCanvasObjectState.render?.sizePx ?? source;
    const crop = selectedCanvasObjectState.render?.sourceCrop;
    applySelectedObjectRenderOffsetFromCanvas({
      x: (-(crop?.x ?? 0) * size.width) / source.width,
      y: (-(crop?.y ?? 0) * size.height) / source.height,
    });
  };

  const toggleSelectedObjectBlocksMovementFromCanvas = () => {
    if (!selectedCanvasObjectState) {
      return;
    }

    updateSelectedObject({
      blocksMovement: !(selectedCanvasObjectState.blocksMovement ?? true),
    });
  };

  const duplicateSelectedObjectFromCanvas = () => {
    if (!isBuilderMode || !layout || canvasSelection?.kind !== 'object') {
      return;
    }

    const map = editingMap;
    const object = map?.objects.find((candidate) => candidate.id === canvasSelection.id);

    if (!map || !object) {
      return;
    }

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

  const applySelectedObjectCollisionSizeFromCanvas = (size: { width: number; height: number }) => {
    updateSelectedObject({
      collisionOverride: true,
      size,
    });
  };

  const resetSelectedObjectCollisionSizeFromCanvas = () => {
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

  const requestPlacement = (request: ObservatoryPlacementRequest) => {
    if (!editable) return;
    if (!inspecting && tool !== 'furnish') chooseTool('furnish');
    clearBuilderSelection();
    setBuilderCanvasPresentation('builder');
    setPendingPlacement(request);
    canvasColumn.current?.scrollIntoView?.({ block: 'nearest' });
  };
  const appendReplayEvents = (events: ObservatoryNormalizedOfficeEvent[]) => {
    const nextEvents = [...replayEventsRef.current, ...events];
    replayEventsRef.current = nextEvents;
    setReplayEvents(nextEvents);
    setReplayCursor(nextEvents.length - 1);
  };

  const clearReplayEvents = () => {
    replayEventsRef.current = [];
    setReplayEvents([]);
    setReplayCursor(-1);
  };

  const applyReplayCursor = (cursor: number) => {
    const frame = runtimeStore.replay(replayEvents, cursor);
    setReplayCursor(frame.cursor);
  };

  const replayLatest = () => {
    applyReplayCursor(replayEvents.length - 1);
  };

  const picks = selectedCanvasObjectState ? [selectedCanvasObjectState.id, ...(batch ?? [])] : [];
  const batchObjects =
    batch && editingMap ? selectedOfficeObjects(editingMap, picks, editWholeSetup) : undefined;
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
          layerFilter={viewerLayerFilter}
          onMapChange={setViewerMapId}
          onLayerFilterChange={setViewerLayerFilter}
          onRoomFilterChange={setViewerRoomFilter}
          onSearchChange={setViewerSearch}
          maps={viewerMaps.map((map) => ({ id: map.id, name: map.name }))}
          roomFilter={viewerRoomFilter}
          search={viewerSearch}
          selectedMapId={selectedViewerMapId}
        />
      ) : null}

      {isBuilderMode ? (
        <BuilderToolbar
          tool={tool}
          preview={!!builderRuntimeDemo}
          viewerMaps={viewerMaps}
          selectedViewerMapId={selectedViewerMapId}
          setViewerMapId={(id) => {
            setViewerMapId(id);
            clearBuilderSelection();
          }}
          canUndo={canUndo}
          canRedo={canRedo}
          undo={undo}
          redo={redo}
          setHistoryTarget={setHistoryTarget}
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          trayVisible={tray.visible}
          onToggleTray={() => {
            setBuilderCanvasPresentation('builder');
            tray.toggle();
          }}
          onPublish={() => chooseTool('publish')}
          draftSaveStatus={draftSaveStatus}
        >
          {newerDeployment &&
          layout?.world.id === newerDeployment.world.id &&
          (layout?.metadata?.version ?? 0) < (newerDeployment.metadata?.version ?? 0) ? (
            <button
              className={styles.button}
              type="button"
              onClick={() => updateLayout(newerDeployment)}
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
        {isBuilderMode && !layoutHydrated ? (
          <div className={styles.emptyState} role="status">
            Loading building…
          </div>
        ) : renderedLayout ? (
          <div
            className={[styles.canvasColumn, isBuilderMode && builder.stage]
              .filter(Boolean)
              .join(' ')}
            ref={canvasColumn}
          >
            <ObservatoryGameCanvas
              batchObjects={batchObjects}
              arrangementActions={
                selection && editWholeSetup && inspecting && !pendingPlacement && !paletteDrag
                  ? {
                      boxes: selection.boxes,
                      snap,
                      onSnap: () => setSnap(!snap),
                      onDuplicate: duplicateSelectedObjectFromCanvas,
                      onClose: clearBuilderSelection,
                      onArrange: (action) => applyArrangement(selection.arrange(action)),
                    }
                  : undefined
              }
              onPreviewExit={() => setPlacementPoint(null)}
              onAssetDrop={
                editable && !canvasWallEditEnabled
                  ? (assetId, point) => {
                      // Never deserialize a dropped object. Resolve the local pack entry
                      // and run the same collision and attachment rules as click placement.
                      const asset = registryAssetsById.get(assetId);
                      if (!asset || (asset.category !== 'decor' && asset.category !== 'furniture'))
                        return;
                      moveSelectedObjectToGrid(point, {
                        kind: 'asset',
                        assetId,
                        label: asset.label,
                      });
                    }
                  : undefined
              }
              enableMovementTest={isBuilderMode && !builderRuntimeDemo && tool === 'test'}
              movementTarget={isBuilderMode && !collapsed && tool === 'test' ? testTarget : null}
              viewportHeight={
                isBuilderMode && builderCanvasPresentation === 'builder'
                  ? 'var(--builder-height)'
                  : undefined
              }
              key={selectedViewerMapId}
              activeWallEditRoomId={canvasWallEditEnabled ? (canvasWallEditRoom?.id ?? null) : null}
              activeWallEditDoorCount={
                canvasWallEditEnabled ? (activeWallEditRoomState?.wallDoors?.length ?? 0) : 0
              }
              activeWallEditRoomLabel={
                canvasWallEditEnabled ? (canvasWallEditRoom?.label ?? null) : null
              }
              activeWallEditTool={canvasWallEditTool}
              activeWallEditWallAssetId={
                canvasWallEditTool === 'floor'
                  ? (roomHudFloorAssetId ??
                    activeWallEditRoomState?.floorAssetId ??
                    editingMap?.defaultFloorAssetId ??
                    roomFloorOptions[0]?.value ??
                    null)
                  : (roomHudWallBrushAssetId ?? roomWallOptions[0]?.value ?? null)
              }
              activeWallEditOpeningCount={
                canvasWallEditEnabled ? countRoomWallOpenings(activeWallEditRoomState) : 0
              }
              allowPan={isEmbedMode ? false : isViewerMode ? true : !builderCameraLocked}
              allowZoom={isEmbedMode ? false : isViewerMode ? true : !builderCameraLocked}
              enableAmbientAutoplay={false}
              initialZoom={isBuilderMode ? 'fit' : isViewerMode ? 0.85 : null}
              layout={renderedLayout}
              onActiveWallEditClose={returnToRoomSelectModeFromCanvas}
              onActiveWallEditToolChange={(tool) => {
                setDoorPlan(null);
                setCanvasWallEditTool(tool);
              }}
              onGridClick={
                isBuilderMode && !builderRuntimeDemo && (inspecting || pendingPlacement)
                  ? moveSelectedObjectToGrid
                  : undefined
              }
              onSelectedObjectClose={isBuilderMode ? () => setCanvasSelection(null) : undefined}
              onSelectedObjectDuplicate={
                isBuilderMode && selectedCanvasObjectState
                  ? duplicateSelectedObjectFromCanvas
                  : undefined
              }
              onSelectedObjectDelete={
                isBuilderMode && selectedCanvasObjectState ? deleteSelectedObject : undefined
              }
              onSelectedObjectMove={
                isBuilderMode && selectedCanvasObjectState ? nudgeSelectedObject : undefined
              }
              onSelectedObjectCollisionSizeApply={
                isBuilderMode && selectedCanvasObjectState
                  ? applySelectedObjectCollisionSizeFromCanvas
                  : undefined
              }
              onSelectedObjectCollisionSizeReset={
                isBuilderMode && selectedCanvasObjectState
                  ? resetSelectedObjectCollisionSizeFromCanvas
                  : undefined
              }
              onSelectedObjectOffsetApply={
                isBuilderMode && selectedCanvasObjectState
                  ? applySelectedObjectRenderOffsetFromCanvas
                  : undefined
              }
              onSelectedObjectOffsetReset={
                isBuilderMode && selectedCanvasObjectState
                  ? resetSelectedObjectRenderOffsetFromCanvas
                  : undefined
              }
              onSelectedObjectRenderSizeApply={
                isBuilderMode && selectedCanvasObjectState
                  ? applySelectedObjectRenderSizeFromCanvas
                  : undefined
              }
              onSelectedObjectRenderSizeReset={
                isBuilderMode && selectedCanvasObjectState
                  ? resetSelectedObjectRenderSizeFromCanvas
                  : undefined
              }
              onSelectedObjectScaleApply={
                isBuilderMode && selectedCanvasObjectState
                  ? applySelectedObjectScaleFromCanvas
                  : undefined
              }
              onSelectedObjectToggleBlocksMovement={
                isBuilderMode && selectedCanvasObjectState
                  ? toggleSelectedObjectBlocksMovementFromCanvas
                  : undefined
              }
              onRoomResizeCommit={
                isBuilderMode && inspecting && !canvasWallEditEnabled
                  ? resizeRoomFromCanvas
                  : undefined
              }
              onSelectedRoomBoundsApply={
                isBuilderMode && activeRoomHudState ? updateSelectedRoomBounds : undefined
              }
              onSelectedRoomClose={isBuilderMode ? closeSelectedRoomHudFromCanvas : undefined}
              onSelectedRoomDelete={
                isBuilderMode && activeRoomHudState ? deleteSelectedRoom : undefined
              }
              onSelectedRoomFloorApply={
                isBuilderMode && activeRoomHudState ? applySelectedRoomFloorFromCanvas : undefined
              }
              onSelectedRoomFloorSelect={isBuilderMode ? setRoomHudFloorAssetId : undefined}
              onSelectedRoomWallApply={
                isBuilderMode && activeRoomHudState ? applySelectedRoomWallFromCanvas : undefined
              }
              onSelectedRoomWallBrushSelect={isBuilderMode ? setRoomHudWallBrushAssetId : undefined}
              onSelectedRoomWallEditToggle={
                isBuilderMode && activeRoomHudState ? toggleSelectedRoomWallEdit : undefined
              }
              onGridHover={
                editable && pendingPlacement
                  ? setPlacementPoint
                  : selection && inspecting
                    ? (p) => setPlacementPoint(p.drag?.objectId ? p : null)
                    : undefined
              }
              doorwayPreview={guide}
              walkabilityCells={showWalkability ? layoutInspection?.walkable : undefined}
              placementActive={Boolean(pendingPlacement)}
              placementPreview={placementPreview}
              previewPaletteDrop={
                paletteDrag
                  ? (point) =>
                      planPlacement(
                        { kind: 'asset', assetId: paletteDrag, label: paletteDrag },
                        point
                      )
                  : undefined
              }
              onSelectionDrag={
                editable && inspecting && !pendingPlacement && !canvasWallEditEnabled
                  ? ({ id, kind, from, to }) => {
                      if (!layout) return;
                      const map = editingMap;
                      if (!map) return;
                      setPlacementPoint(null);
                      if (kind === 'object') {
                        if (selection && id === selectedCanvasObjectState?.id)
                          applyArrangement(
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
                isEmbedMode || (isBuilderMode && (tool === 'test' || !!builderRuntimeDemo))
                  ? undefined
                  : (selection) => handleCanvasSelectionChange(editingMap, selection)
              }
              presentation={
                isViewerMode || isEmbedMode ? 'viewerCompact' : builderCanvasPresentation
              }
              selectedAgentId={
                !isEmbedMode && canvasSelection?.kind === 'agent' ? canvasSelection.id : null
              }
              selectedObjectId={
                isBuilderMode && !canvasWallEditEnabled
                  ? (selectedCanvasObjectState?.id ?? null)
                  : null
              }
              selectedObjectBaseHeightPx={selectedCanvasObjectBaseSizePx?.height ?? null}
              selectedObjectBaseWidthPx={selectedCanvasObjectBaseSizePx?.width ?? null}
              selectedObjectBlocksMovement={selectedCanvasObjectState?.blocksMovement ?? true}
              selectedObjectCollisionHeight={selectedCanvasObjectCollisionSize.height}
              selectedObjectCollisionWidth={selectedCanvasObjectCollisionSize.width}
              inspectorTarget={isBuilderMode ? inspectorTarget : null}
              selectedObjectLabel={
                selectedCanvasObjectAsset?.label ?? selectedCanvasObjectState?.assetId ?? null
              }
              selectedSetupSize={
                layout && selectedCanvasObjectState
                  ? observatoryObjectGroup(editingMap!, selectedCanvasObjectState.id).length
                  : 1
              }
              editWholeSetup={editWholeSetup}
              onEditWholeSetupChange={setEditWholeSetup}
              selectedObjectOffsetX={selectedCanvasObjectState?.render?.offsetPx?.x ?? 0}
              selectedObjectOffsetY={selectedCanvasObjectState?.render?.offsetPx?.y ?? 0}
              selectedObjectPositionLabel={
                selectedCanvasObjectState
                  ? `${selectedCanvasObjectState.position.x},${selectedCanvasObjectState.position.y}`
                  : null
              }
              selectedObjectRenderHeightPx={
                selectedCanvasObjectState?.render?.sizePx?.height ??
                selectedCanvasObjectBaseSizePx?.height ??
                null
              }
              selectedObjectRenderWidthPx={
                selectedCanvasObjectState?.render?.sizePx?.width ??
                selectedCanvasObjectBaseSizePx?.width ??
                null
              }
              selectedRoomDoorCount={
                selectedCanvasRoomState?.wallDoors?.length ??
                activeWallEditRoomState?.wallDoors?.length ??
                0
              }
              selectedRoomFloorLabel={
                selectedCanvasRoomState
                  ? (registryAssetsById.get(
                      selectedCanvasRoomState.floorAssetId ?? editingMap?.defaultFloorAssetId ?? ''
                    )?.label ??
                    (selectedCanvasRoomState.floorAssetId
                      ? selectedCanvasRoomState.floorAssetId
                      : 'Map default'))
                  : activeWallEditRoomState
                    ? (registryAssetsById.get(
                        activeWallEditRoomState.floorAssetId ??
                          editingMap?.defaultFloorAssetId ??
                          ''
                      )?.label ??
                      (activeWallEditRoomState.floorAssetId
                        ? activeWallEditRoomState.floorAssetId
                        : 'Map default'))
                    : null
              }
              selectedRoomFloorOptions={roomFloorOptions}
              selectedRoomFloorValue={roomHudFloorAssetId}
              selectedRoomId={
                isBuilderMode
                  ? (selectedCanvasRoomState?.id ??
                    (canvasWallEditEnabled ? (activeWallEditRoomState?.id ?? null) : null))
                  : null
              }
              selectedRoomLabel={
                selectedCanvasRoomState?.name ??
                (canvasWallEditEnabled ? (canvasWallEditRoom?.label ?? null) : null)
              }
              selectedRoomOpeningCount={
                selectedCanvasRoomState
                  ? countRoomWallOpenings(selectedCanvasRoomState)
                  : countRoomWallOpenings(activeWallEditRoomState)
              }
              selectedRoomPositionLabel={
                selectedCanvasRoomState
                  ? `${selectedCanvasRoomState.bounds.x},${selectedCanvasRoomState.bounds.y}`
                  : activeWallEditRoomState
                    ? `${activeWallEditRoomState.bounds.x},${activeWallEditRoomState.bounds.y}`
                    : null
              }
              selectedRoomRows={
                selectedCanvasRoomState?.bounds.height ??
                activeWallEditRoomState?.bounds.height ??
                null
              }
              selectedRoomSizeLabel={
                selectedCanvasRoomState
                  ? `${selectedCanvasRoomState.bounds.width}x${selectedCanvasRoomState.bounds.height}`
                  : activeWallEditRoomState
                    ? `${activeWallEditRoomState.bounds.width}x${activeWallEditRoomState.bounds.height}`
                    : null
              }
              selectedRoomCols={
                selectedCanvasRoomState?.bounds.width ??
                activeWallEditRoomState?.bounds.width ??
                null
              }
              selectedRoomWallLabel={
                selectedCanvasRoomState
                  ? (registryAssetsById.get(selectedCanvasRoomState.wallAssetId ?? '')?.label ??
                    selectedCanvasRoomState.wallAssetId ??
                    'None')
                  : activeWallEditRoomState
                    ? (registryAssetsById.get(activeWallEditRoomState.wallAssetId ?? '')?.label ??
                      activeWallEditRoomState.wallAssetId ??
                      'None')
                    : null
              }
              selectedRoomWallBrushOptions={roomWallOptions}
              selectedRoomWallBrushValue={roomHudWallBrushAssetId}
              selectedRoomX={
                selectedCanvasRoomState?.bounds.x ?? activeWallEditRoomState?.bounds.x ?? null
              }
              selectedRoomY={
                selectedCanvasRoomState?.bounds.y ?? activeWallEditRoomState?.bounds.y ?? null
              }
              showWallEditOverlay={canvasWallEditEnabled}
              showDebugCoordinates={isBuilderMode && !builderCameraLocked}
              viewFilter={canvasViewFilter}
            />
            {isBuilderMode && builderCanvasPresentation === 'builder' && (
              <div className={builder.context}>
                <Magnet size={15} aria-hidden />
                <span>{canvasSelection?.label ?? 'Snap to grid'}</span>
              </div>
            )}
            {isBuilderMode &&
              tray.visible &&
              builderCanvasPresentation === 'builder' &&
              !builderRuntimeDemo && (
                <QuickTray
                  tray={tray}
                  assets={registryAssetsById}
                  onPlace={requestPlacement}
                  disabled={paused || !layoutHydrated}
                  onBrowse={() => chooseTool('furnish')}
                  activeId={
                    pendingPlacement?.kind === 'setup' ? pendingPlacement.setup.id : undefined
                  }
                />
              )}
            {isBuilderMode && pendingPlacement ? (
              <PlacementBar
                label={pendingPlacement.label}
                plan={placementPreview}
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
            {isBuilderMode && builderRuntimeDemo && (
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
          <PublishedLayoutEmptyState issues={viewerLayoutIssues} status={viewerLayoutStatus} />
        )}
        {isBuilderMode && layout && editingMap ? (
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
                        onClick={() => {
                          if (!paused) {
                            runtimeStore.reduceEvents(normalizedSampleEvents);
                            appendReplayEvents(normalizedSampleEvents);
                            setAcceptedEventCount((count) => count + normalizedSampleEvents.length);
                            setBridgeIssues([]);
                            setRawEventIssues([]);
                          }
                        }}
                      >
                        Replay sample events
                      </button>
                      <button
                        className={`${styles.button} ${styles.buttonSecondary}`}
                        type="button"
                        onClick={() => {
                          runtimeStore.reset();
                          setAcceptedEventCount(0);
                          clearReplayEvents();
                          setBridgeIssues([]);
                          setRawEventIssues([]);
                        }}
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
            {tool === 'select' &&
              !builderRuntimeDemo &&
              !canvasWallEditEnabled &&
              !pendingPlacement && (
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
                          onClick={duplicateSelectedObjectFromCanvas}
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
                      Choose a complete setup to replace the selection in this room. Undo restores
                      the original.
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
                  tool === 'test' ||
                  layoutInspection.issues.some((issue) => issue.severity === 'error')
                }
              >
                <summary>
                  Layout checks · {layoutInspection.issues.length}{' '}
                  {layoutInspection.issues.length === 1 ? 'alert' : 'alerts'}
                </summary>
                <p>
                  {layoutInspection.reachableWorkstations} of {layoutInspection.workstations}{' '}
                  workstations reachable · {layoutInspection.seats} chairs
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
                              label:
                                registryAssetsById.get(object.assetId)?.label ?? object.assetId,
                            });
                          else {
                            const room = editingMap.rooms.find(
                              (candidate) => candidate.id === issue.roomId
                            );
                            if (room)
                              setCanvasSelection({ kind: 'room', id: room.id, label: room.name });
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
                activeSetupId={
                  pendingPlacement?.kind === 'setup' ? pendingPlacement.setup.id : undefined
                }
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
                  canvasColumn.current?.scrollIntoView?.({ block: 'nearest' });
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
              <>
                <section className={styles.debugGate} aria-label="Observatory debug panels">
                  <div>
                    <h3 className={styles.debugTitle}>Runtime tools</h3>
                    <p className={styles.debugDescription}>
                      Keep the page lean by showing feeds, replay, raw events, and source details
                      only when debugging.
                    </p>
                  </div>
                  <button
                    aria-expanded={debugPanelOpen}
                    className={`${styles.button} ${debugPanelOpen ? '' : styles.buttonSecondary}`}
                    onClick={() => setDebugPanelOpen((open) => !open)}
                    type="button"
                  >
                    {debugPanelOpen ? 'Hide debug' : 'Show debug'}
                  </button>
                </section>
                {debugPanelOpen ? (
                  <div className={styles.debugStack}>
                    <DebugAccordion title="Runtime state" defaultOpen>
                      <RuntimeStateSummary state={state} />
                    </DebugAccordion>
                    {compact || readOnly ? null : (
                      <DebugAccordion title="Replay timeline">
                        <RuntimeReplayControls
                          cursor={replayCursor}
                          disabled={paused}
                          events={replayEvents}
                          onCursorChange={applyReplayCursor}
                          onReplayLatest={replayLatest}
                        />
                      </DebugAccordion>
                    )}
                    <DebugAccordion title="Source manager">
                      <RuntimeSourceManager
                        acceptedEventCount={acceptedEventCount}
                        disabled={paused || readOnly}
                        issues={bridgeIssues}
                        onPushSampleEvent={pushNextSampleEvent}
                        sourceStatuses={sourceStatuses}
                      />
                    </DebugAccordion>
                    {readOnly ? null : (
                      <DebugAccordion title="Raw event injection">
                        <RuntimeRawEventPanel
                          disabled={paused}
                          issues={rawEventIssues}
                          onPushRawEvent={pushRawEvent}
                          sampleEvent={observatorySampleExternalRuntimeEvents[0]}
                        />
                      </DebugAccordion>
                    )}
                    <DebugAccordion title="Activity feed">
                      <RuntimeActivityFeed
                        levelFilter={levelFilter}
                        onClear={() => {
                          runtimeStore.reset();
                          setAcceptedEventCount(0);
                          clearReplayEvents();
                        }}
                        onLevelFilterChange={setLevelFilter}
                        onPausedChange={setPaused}
                        paused={paused}
                        readOnly={readOnly}
                        state={state}
                      />
                    </DebugAccordion>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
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
      renderedLayout &&
      canvasSelection &&
      (!isBuilderMode || canvasSelection.kind === 'agent') ? (
        <SelectionDrawer
          logAdapter={inspectionLogAdapter}
          layout={renderedLayout}
          onClose={() => setCanvasSelection(null)}
          selection={canvasSelection}
        />
      ) : null}
    </section>
  );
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

function countRoomWallOpenings(
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number] | null | undefined
) {
  return (room?.wallOpenings?.length ?? 0) + (room?.wallEdgeOpenings?.length ?? 0);
}

function DebugAccordion({
  children,
  defaultOpen = false,
  title,
}: {
  children: ReactNode;
  defaultOpen?: boolean;
  title: string;
}) {
  return (
    <details className={styles.debugAccordion} open={defaultOpen}>
      <summary className={styles.debugSummary}>{title}</summary>
      <div className={styles.debugContent}>{children}</div>
    </details>
  );
}

function createRepoPublishedLayout(): ObservatoryLayoutDocument {
  const validation = validateObservatoryLayout(repoPublishedLayout);

  if (!validation.layout) {
    throw new Error('Observatory repo published layout is invalid.');
  }

  return cloneObservatoryLayout(validation.layout);
}
