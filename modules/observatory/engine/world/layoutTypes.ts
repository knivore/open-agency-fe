import type {
  ObservatoryGridPoint,
  ObservatoryGridRect,
  ObservatoryGridSize,
} from '@/modules/observatory/engine/world/grid';

export const OBSERVATORY_LAYOUT_SCHEMA_VERSION = 1;

export type ObservatoryRoomKind = 'workspace' | 'runtime' | 'commons';
export type ObservatoryRoomWallCellKind = 'door' | 'opening' | 'wall';
export type ObservatoryRoomWallSide = 'east' | 'north' | 'south' | 'west';

export interface ObservatoryRoomWallEdgeOpening {
  point: ObservatoryGridPoint;
  side: ObservatoryRoomWallSide;
}

export interface ObservatoryRoomFloorAssetOverride {
  assetId: string;
  point: ObservatoryGridPoint;
}

export interface ObservatoryRoomWallAssetOverride {
  assetId: string;
  height?: number;
  point: ObservatoryGridPoint;
}

export type ObservatoryAgentStatus = 'idle' | 'working' | 'blocked' | 'complete' | 'error';

export interface ObservatoryWorld {
  /** Expansion keeps valid shared homes when a new department room opens. */
  preserveHomes?: boolean;
  grounds?: import('../../world-sim/grounds').Grounds;
  /** Whole upper levels kept out of active routing, in restoration order. */
  reserveFloors?: ObservatoryMap[];
  id: string;
  name: string;
  grid: {
    tileSize: number;
    size: ObservatoryGridSize;
  };
  maps: ObservatoryMap[];
}

export interface ObservatoryMap {
  /** Consecutive floors with the same name share stairs. Boundaries open onto campus paths. */
  building?: string;
  /** Derived for navigation and builder previews. Never persist links in the draft. */
  stairs?: import('./stairs').StairFlight[];
  visitorAssetIds?: string[];
  id: string;
  name: string;
  size: ObservatoryGridSize;
  defaultFloorAssetId: string;
  rooms: ObservatoryRoom[];
  objects: ObservatoryObject[];
  agents: ObservatoryAgent[];
}

export interface ObservatoryRoom {
  id: string;
  name: string;
  kind: ObservatoryRoomKind;
  bounds: ObservatoryGridRect;
  /** Cut out lower corners while retaining one continuous north wall. */
  recess?: { side: 'west' | 'east' | 'both'; width: number; depth: number };
  floorAssetId?: string;
  floorAssetOverrides?: ObservatoryRoomFloorAssetOverride[];
  runtime?: ObservatoryRuntimeLayoutMetadata;
  wallAssetId?: string;
  wallAssetOverrides?: ObservatoryRoomWallAssetOverride[];
  wallDoors?: ObservatoryGridPoint[];
  wallEdgeOpenings?: ObservatoryRoomWallEdgeOpening[];
  wallHeight?: number;
  wallOpenings?: ObservatoryGridPoint[];
  wallTileOpenings?: ObservatoryRoomWallEdgeOpening[];
}

export interface ObservatoryObject {
  id: string;
  assetId: string;
  roomId?: string;
  position: ObservatoryGridPoint;
  size?: ObservatoryGridSize;
  blocksMovement?: boolean;
  /** The editor explicitly sized this footprint independently of the pack collision box. */
  collisionOverride?: boolean;
  render?: ObservatoryObjectRenderOptions;
  runtime?: ObservatoryRuntimeLayoutMetadata;
}

export interface ObservatoryObjectRenderOptions {
  /** Clockwise visual rotation. Navigation and seat contacts use the separate grid footprint. */
  quarterTurns?: 0 | 1 | 2 | 3;
  /** Part of an empty chair tucked under a desk, outside its walkable tile. */
  seatInsetPx?: number;
  depth?: number;
  offsetPx?: {
    x: number;
    y: number;
  };
  sizePx?: {
    height: number;
    width: number;
  };
  sourceCrop?: {
    height: number;
    width: number;
    x: number;
    y: number;
  };
}

export interface ObservatoryAgent {
  id: string;
  name: string;
  assetId: string;
  roomId?: string;
  position: ObservatoryGridPoint;
  runtime?: ObservatoryRuntimeLayoutMetadata;
  status: ObservatoryAgentStatus;
}

export interface ObservatoryRuntimeLayoutMetadata {
  /** Editor group only. Several fixtures in a setup can be used independently. */
  setupId?: string;
  showNameplate?: boolean;
  assignedWorkflows?: Array<{
    id: string;
    name?: string | null;
  }>;
  behavior?: 'ambient' | 'approval' | 'executing' | 'planning' | 'working';
  description?: string;
  logs?: string[];
  recentEvents?: string[];
  /** Stable home for a team even when the builder renames the room. */
  department?: string;
  role?: string | null;
  runId?: string;
  targetObjectId?: string;
  workflowId?: string;
}

export interface ObservatoryLayoutDocument {
  metadata?: {
    id?: string;
    name?: string;
    notes?: string;
    publishedBy?: string;
    status?: 'draft' | 'published';
    createdAt?: string;
    updatedAt?: string;
    publishedAt?: string;
    version?: number;
  };
  schemaVersion: number;
  world: ObservatoryWorld;
}

export interface ObservatoryLayoutIssue {
  path: string;
  reason: string;
}

export interface ObservatoryValidatedLayout {
  layout?: ObservatoryLayoutDocument;
  issues: ObservatoryLayoutIssue[];
}
