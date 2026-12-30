import type { ObservatoryOfficeMapViewFilter } from '@/modules/observatory/engine/rendering/officeMapRenderer';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';

export function createGameUpdateKey(options: {
  activeWallEditRoomId?: string | null;
  activeWallEditTool?: string | null;
  activeWallEditWallAssetId?: string | null;
  placementActive?: boolean;
  allowPan?: boolean;
  allowZoom?: boolean;
  enableAmbientAutoplay?: boolean;
  initialZoom?: number | 'fit' | null;
  layout?: ObservatoryLayoutDocument;
  selectedAgentId?: string | null;
  selectedObjectId?: string | null;
  showDebugCoordinates?: boolean;
  showWallEditOverlay?: boolean;
  viewFilter?: ObservatoryOfficeMapViewFilter;
}) {
  return JSON.stringify({
    activeWallEditRoomId: options.activeWallEditRoomId ?? null,
    activeWallEditTool: options.activeWallEditTool ?? null,
    activeWallEditWallAssetId: options.activeWallEditWallAssetId ?? null,
    placementActive: options.placementActive ?? false,
    allowPan: options.allowPan ?? true,
    allowZoom: options.allowZoom ?? true,
    enableAmbientAutoplay: options.enableAmbientAutoplay ?? false,
    initialZoom: options.initialZoom ?? null,
    layout: options.layout ? createLayoutRenderKey(options.layout) : null,
    showDebugCoordinates: options.showDebugCoordinates ?? true,
    showWallEditOverlay: options.showWallEditOverlay ?? false,
    viewFilter: options.viewFilter ?? null,
  });
}

function createRuntimeRenderKey(
  runtime:
    | NonNullable<ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']>
    | undefined
) {
  if (!runtime) {
    return null;
  }

  return {
    behavior: runtime.behavior ?? null,
    runId: runtime.runId ?? null,
    targetObjectId: runtime.targetObjectId ?? null,
    workflowId: runtime.workflowId ?? null,
  };
}

function createLayoutRenderKey(layout: ObservatoryLayoutDocument) {
  return {
    schemaVersion: layout.schemaVersion,
    world: {
      grid: layout.world.grid,
      id: layout.world.id,
      maps: layout.world.maps.map((map) => ({
        agents: map.agents.map((agent) => ({
          assetId: agent.assetId,
          id: agent.id,
          name: agent.name,
          position: agent.position,
          roomId: agent.roomId ?? null,
          runtime: createRuntimeRenderKey(agent.runtime),
          status: agent.status,
        })),
        defaultFloorAssetId: map.defaultFloorAssetId,
        id: map.id,
        name: map.name,
        stairs: map.stairs,
        objects: map.objects.map((object) => ({
          assetId: object.assetId,
          blocksMovement: object.blocksMovement ?? null,
          collisionOverride: object.collisionOverride,
          id: object.id,
          position: object.position,
          render: object.render ?? null,
          roomId: object.roomId ?? null,
          runtime: createRuntimeRenderKey(object.runtime),
          size: object.size ?? null,
        })),
        rooms: map.rooms.map((room) => ({
          bounds: room.bounds,
          floorAssetId: room.floorAssetId ?? null,
          floorAssetOverrides: room.floorAssetOverrides ?? null,
          id: room.id,
          kind: room.kind,
          name: room.name,
          runtime: createRuntimeRenderKey(room.runtime),
          wallAssetId: room.wallAssetId ?? null,
          wallAssetOverrides: room.wallAssetOverrides ?? null,
          wallDoors: room.wallDoors ?? null,
          wallEdgeOpenings: room.wallEdgeOpenings ?? null,
          wallHeight: room.wallHeight ?? null,
          wallOpenings: room.wallOpenings ?? null,
          wallTileOpenings: room.wallTileOpenings ?? null,
        })),
        size: map.size,
      })),
      name: layout.world.name,
    },
  };
}
