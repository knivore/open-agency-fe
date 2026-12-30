import { useState, useMemo } from 'react';
import { observatoryRuntimeDemoFixtures } from '@/modules/observatory/runtime/demoFixtures';
import { getOfficeAssets } from '@/modules/observatory/engine/assets/moduleFullAssetRegistry';
import {
  createObservatoryStaticRuntimeLogAdapter,
  createObservatoryRuntimeContextInspectionLogEntries,
  createObservatoryLayoutInspectionLogEntries,
} from '@/modules/observatory/runtime/inspectionLogs';
import type {
  ObservatoryRuntimeSurfaceProps,
  ObservatoryRuntimePreviewMode,
} from './ObservatoryRuntimeSurface';
import type { BuilderSession } from './useBuilderSession';
import {
  getVisualizableRuns,
  ensureRuntimeOverflowMaps,
  assignRuntimeWorkflowMapIds,
  getVisualizableRuntimeContexts,
  getRunWorkflowId,
  selectObservatoryLayoutMap,
  summarizeRuntimeContext,
} from './runtimeFloors';
import { navigationMaps } from '../engine/world/stairs';
import {
  createLayoutAgentSources,
  applyIdleAgentsToLayout,
  applyRuntimeAgentsToLayout,
} from './runtimeAgents';

type RuntimeMode = NonNullable<ObservatoryRuntimeSurfaceProps['mode']>;

export function useRuntimePreview(
  props: ObservatoryRuntimeSurfaceProps,
  session: BuilderSession,
  mode: RuntimeMode
) {
  const {
    agents = [],
    runtimeContext = [],
    runtimeObjectOverlays = true,
    runtimePreviewMode = 'live',
    runs = [],
    useLayoutAgentsWhenEmpty = true,
  } = props;
  const isBuilderMode = mode === 'builder';
  const isViewerMode = mode === 'viewer';
  const isEmbedMode = mode === 'embed';
  const { layout } = session.history;
  const { builderRuntimeDemoId } = session.preview;
  const [viewerRoomFilter, setViewerRoomFilter] = useState<
    'all' | 'commons' | 'runtime' | 'workspace'
  >('all');
  const [viewerLayerFilter, setViewerLayerFilter] = useState<'all' | 'agents' | 'objects'>('all');
  const [viewerSearch, setViewerSearch] = useState('');
  const [viewerMapId, setViewerMapId] = useState<string | null>(null);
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
  const inspectionLogAdapter = useMemo(() => {
    if (!renderedLayout) {
      return createObservatoryStaticRuntimeLogAdapter([]);
    }

    const runtimeEntries =
      createObservatoryRuntimeContextInspectionLogEntries(selectedRuntimeContext);
    const layoutEntries = createObservatoryLayoutInspectionLogEntries(renderedLayout);
    return createObservatoryStaticRuntimeLogAdapter([...runtimeEntries, ...layoutEntries]);
  }, [renderedLayout, selectedRuntimeContext]);

  return {
    viewerRoomFilter,
    setViewerRoomFilter,
    viewerLayerFilter,
    setViewerLayerFilter,
    viewerSearch,
    setViewerSearch,
    setViewerMapId,
    builderRuntimeDemo,
    canvasViewFilter,
    viewerMaps,
    selectedViewerMapId,
    editingMap,
    registryAssetsById,
    builderMaps,
    activeLayout,
    renderedLayout,
    runtimeStatus,
    inspectionLogAdapter,
  };
}
