import type { RunSessionSummary } from '@/types/runtime';
import { cloneObservatoryLayout } from '@/modules/observatory/engine/world/layoutEditing';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';
import {
  type ObservatoryRuntimePreviewMode,
  type ObservatoryRuntimeRunContext,
} from './ObservatoryRuntimeSurface';

interface RuntimeStatusSummary {
  activeRunCount: number;
  displayedAgentCount: number;
  eventCount: number;
  logCount: number;
  mode: ObservatoryRuntimePreviewMode;
  previewRunCount: number;
  selectedEventCount: number;
  selectedLogCount: number;
  selectedWorkflowCount: number;
  workflowCount: number;
}

export const reviewedFurnitureAssetIds = {
  agentLaptop: 'furniture:1-modern-office-singles-48x48:compact-gray-laptop',
  planningWhiteboard: 'furniture:1-modern-office-singles-48x48:planning-whiteboard-chart',
  workstation: 'furniture:1-modern-office-singles-48x48:server-workbench-with-tools',
} as const;

const runtimeWorkflowRoomCapacityPerGeneratedMap = 4;

export function getRunWorkflowId(run: RunSessionSummary) {
  return run.workflowId ?? `workflow:${run.id}`;
}

export function getVisualizableRuns(
  runs: RunSessionSummary[],
  previewMode: ObservatoryRuntimePreviewMode
) {
  const visualizableRuns =
    previewMode === 'historical' ? runs : runs.filter((run) => !isTerminalRunStatus(run.status));
  return [...visualizableRuns].sort(compareRuntimeRunPriority);
}

export function getVisualizableRuntimeContexts(
  runtimeContext: ObservatoryRuntimeRunContext[],
  previewMode: ObservatoryRuntimePreviewMode
) {
  const visualizableContexts =
    previewMode === 'historical'
      ? runtimeContext
      : runtimeContext.filter((context) => !isTerminalRunStatus(context.run.status));

  return [...visualizableContexts].sort((left, right) =>
    compareRuntimeRunPriority(left.run, right.run)
  );
}

function getRuntimeWorkflowIds(runs: RunSessionSummary[]) {
  return Array.from(new Set(runs.map(getRunWorkflowId)));
}

function getWorkflowRoomCapacity(map: ObservatoryLayoutDocument['world']['maps'][number]) {
  return Math.max(
    1,
    map.rooms.filter((room) => room.kind === 'workspace' || room.kind === 'runtime').length
  );
}

export function summarizeRuntimeContext(
  runtimeContext: ObservatoryRuntimeRunContext[],
  selectedRuntimeContext: ObservatoryRuntimeRunContext[],
  renderedLayout: ObservatoryLayoutDocument | null | undefined,
  previewMode: ObservatoryRuntimePreviewMode
): RuntimeStatusSummary {
  const activeContexts = runtimeContext.filter(
    (context) => !isTerminalRunStatus(context.run.status)
  );
  const previewContexts = getVisualizableRuntimeContexts(runtimeContext, previewMode);
  const selectedPreviewContexts = getVisualizableRuntimeContexts(
    selectedRuntimeContext,
    previewMode
  );

  return {
    activeRunCount: activeContexts.length,
    displayedAgentCount: renderedLayout?.world.maps[0]?.agents.length ?? 0,
    eventCount: previewContexts.reduce((total, context) => total + context.events.length, 0),
    logCount: previewContexts.reduce((total, context) => total + context.logs.length, 0),
    mode: previewMode,
    previewRunCount: previewContexts.length,
    selectedEventCount: selectedPreviewContexts.reduce(
      (total, context) => total + context.events.length,
      0
    ),
    selectedLogCount: selectedPreviewContexts.reduce(
      (total, context) => total + context.logs.length,
      0
    ),
    selectedWorkflowCount: new Set(
      selectedPreviewContexts.map((context) => getRunWorkflowId(context.run))
    ).size,
    workflowCount: new Set(previewContexts.map((context) => getRunWorkflowId(context.run))).size,
  };
}

export function ensureRuntimeOverflowMaps(
  layout: ObservatoryLayoutDocument,
  runs: RunSessionSummary[]
) {
  const workflowIds = getRuntimeWorkflowIds(runs);
  const baseLayout = cloneObservatoryLayout(layout);
  const existingCapacity = baseLayout.world.maps.reduce(
    (total, map) => total + getWorkflowRoomCapacity(map),
    0
  );
  const overflowWorkflowCount = Math.max(0, workflowIds.length - existingCapacity);
  const overflowMapCount = Math.ceil(
    overflowWorkflowCount / runtimeWorkflowRoomCapacityPerGeneratedMap
  );

  for (let index = 0; index < overflowMapCount; index += 1) {
    baseLayout.world.maps.push(createRuntimeOverflowMap(index + 1));
  }

  return baseLayout;
}

export function assignRuntimeWorkflowMapIds(
  layout: ObservatoryLayoutDocument | null,
  runs: RunSessionSummary[]
) {
  const assignments = new Map<string, string>();

  if (!layout) {
    return assignments;
  }

  const workflowIds = getRuntimeWorkflowIds(runs);
  const mapSlots = layout.world.maps.flatMap((map) =>
    Array.from({ length: getWorkflowRoomCapacity(map) }, () => map.id)
  );

  workflowIds.forEach((workflowId, index) => {
    const mapId = mapSlots[index] ?? layout.world.maps.at(-1)?.id ?? layout.world.maps[0]?.id;
    if (mapId) {
      assignments.set(workflowId, mapId);
    }
  });

  return assignments;
}

function createRuntimeOverflowMap(
  index: number
): ObservatoryLayoutDocument['world']['maps'][number] {
  const suffix = `overflow-${index}`;

  return {
    defaultFloorAssetId: 'floor:office-blue',
    id: `map:runtime-${suffix}`,
    name: `Runtime Overflow ${index}`,
    size: { width: 42, height: 22 },
    rooms: [
      createRuntimeOverflowRoom(`room:${suffix}-pod-a`, 'Project Pod A', 'workspace', 1, 1, 13, 9),
      createRuntimeOverflowRoom(`room:${suffix}-pod-b`, 'Project Pod B', 'workspace', 15, 1, 12, 9),
      createRuntimeOverflowRoom(
        `room:${suffix}-war-room`,
        'Runtime War Room',
        'runtime',
        1,
        12,
        26,
        9
      ),
      createRuntimeOverflowRoom(
        `room:${suffix}-focus-room`,
        'Focus Room',
        'workspace',
        29,
        1,
        12,
        9
      ),
      createRuntimeOverflowRoom(
        `room:${suffix}-pantry`,
        'Overflow Pantry',
        'commons',
        29,
        12,
        12,
        9
      ),
    ],
    objects: [
      createRuntimeOverflowObject(
        `object:${suffix}-pod-a-whiteboard`,
        reviewedFurnitureAssetIds.planningWhiteboard,
        `room:${suffix}-pod-a`,
        3,
        3,
        2,
        3,
        true
      ),
      createRuntimeOverflowObject(
        `object:${suffix}-pod-b-whiteboard`,
        reviewedFurnitureAssetIds.planningWhiteboard,
        `room:${suffix}-pod-b`,
        17,
        3,
        2,
        3,
        true
      ),
      createRuntimeOverflowObject(
        `object:${suffix}-war-room-screens`,
        'decor:runtime-screens',
        `room:${suffix}-war-room`,
        11,
        14,
        4,
        3,
        true
      ),
      createRuntimeOverflowObject(
        `object:${suffix}-focus-desk`,
        reviewedFurnitureAssetIds.workstation,
        `room:${suffix}-focus-room`,
        33,
        5,
        2,
        3,
        true
      ),
      createRuntimeOverflowObject(
        `object:${suffix}-pantry-coffee`,
        'decor:coffee-loop',
        `room:${suffix}-pantry`,
        34,
        16,
        1,
        2,
        false
      ),
    ],
    agents: [],
  };
}

function createRuntimeOverflowRoom(
  id: string,
  name: string,
  kind: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number]['kind'],
  x: number,
  y: number,
  width: number,
  height: number
) {
  return {
    bounds: { height, width, x, y },
    floorAssetId: 'floor:office-blue',
    id,
    kind,
    name,
    wallAssetId: 'wall:office-partition',
  };
}

function createRuntimeOverflowObject(
  id: string,
  assetId: string,
  roomId: string,
  x: number,
  y: number,
  width: number,
  height: number,
  blocksMovement: boolean
) {
  return {
    assetId,
    blocksMovement,
    id,
    position: { x, y },
    roomId,
    size: { height, width },
  };
}

export function selectObservatoryLayoutMap(
  layout: ObservatoryLayoutDocument,
  mapId: string | null | undefined
) {
  const selectedMap = layout.world.maps.find((map) => map.id === mapId) ?? layout.world.maps[0];

  if (!selectedMap) {
    return layout;
  }

  const nextLayout = cloneObservatoryLayout(layout);
  const nextMap = cloneObservatoryLayout({
    ...layout,
    world: { ...layout.world, maps: [selectedMap] },
  }).world.maps[0];

  if (!nextMap) {
    return nextLayout;
  }

  return {
    ...nextLayout,
    world: {
      ...nextLayout.world,
      grid: {
        ...nextLayout.world.grid,
        size: { ...selectedMap.size },
      },
      maps: [nextMap],
    },
  };
}

export function isTerminalRunStatus(status: RunSessionSummary['status']) {
  return status === 'cancelled' || status === 'completed' || status === 'failed';
}

export function compareRuntimeRunPriority(left: RunSessionSummary, right: RunSessionSummary) {
  const priorityDelta =
    runtimeRunStatusPriority(left.status) - runtimeRunStatusPriority(right.status);
  if (priorityDelta !== 0) {
    return priorityDelta;
  }

  return (right.updatedAt ?? right.createdAt ?? '').localeCompare(
    left.updatedAt ?? left.createdAt ?? ''
  );
}

function runtimeRunStatusPriority(status: RunSessionSummary['status']) {
  switch (status) {
    case 'running':
      return 0;
    case 'waiting_for_approval':
      return 1;
    case 'queued':
    case 'created':
      return 2;
    case 'paused':
    case 'cancelling':
      return 3;
    case 'failed':
    case 'cancelled':
      return 4;
    case 'completed':
      return 5;
    default:
      return 6;
  }
}
