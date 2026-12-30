import { hashString } from '@/lib/hashString';
import { officeEquipment } from './officeEquipment';
import {
  createOfficeWalkthroughStops,
  resolveOfficeWalkthroughStop,
  type OfficeWalkthroughProgress,
} from './officeWalkthrough';
import type Phaser from 'phaser';
import { roomOutline, pointInRoom } from '../world/roomShape';
import { strideMs, seatApproach } from './stride';
import { officeSeatPose } from './seatPose';
import { receptionistAsset, receptionSeat } from '../assets/assetUsage';
import { showFurnitureEffect } from './furnitureEffects';
import { arrangeNameplates } from './liveCameraGeometry';
import {
  doorSide,
  getRoomPerimeterSides,
  getRoomWallCellKind,
  isRoomWallSideOpen,
} from '../world/roomWalls';
import { observatoryObjectVisibleBounds } from '../world/objectGeometry';

import {
  createObservatoryCharacterActionAnimationKey,
  OBSERVATORY_FALLBACK_TEXTURE_KEY,
  type ObservatoryAssetDefinition,
  type ObservatoryCharacterActionDefinition,
  type ObservatoryCharacterActionName,
  type ObservatoryCharacterDirection,
  type ObservatoryValidatedAssetRegistry,
} from '@/modules/observatory/engine/assets/assetRegistry';
import {
  directionFromGridDelta,
  gridRectToWorldRect,
  gridToWorld,
  gridToWorldCenter,
  type ObservatoryGridConfig,
  type ObservatoryGridRect,
  worldToGrid,
} from '@/modules/observatory/engine/world/grid';
import type {
  ObservatoryAgent,
  ObservatoryAgentStatus,
  ObservatoryMap,
  ObservatoryObject,
  ObservatoryRoom,
  ObservatoryRoomKind,
  ObservatoryRoomWallSide,
} from '@/modules/observatory/engine/world/layoutTypes';
import type {
  ObservatoryAgentVisualState,
  ObservatoryRoomVisualState,
} from '@/modules/observatory/engine/rendering/agentVisualState';
import {
  isObservatoryGridWalkable,
  isObservatorySeat,
  observatorySeatContact,
  pickObservatoryAgentBehaviorTargetPoint,
  resolveObservatoryGridPath,
  resolvePassingPath,
  resolveObservatoryObjectInteraction,
  resolveObservatoryAgentBehaviorInteraction,
  type ObservatoryObjectInteraction,
} from '@/modules/observatory/engine/rendering/agentBehaviorTargets';
import {
  resolveA4WallSolidFaceQuadrants,
  resolveObservatoryFloorAutotileFrame,
  RPG_MAKER_A4_WALL_BRICK_BLOCK_INDEX,
  RpgMakerA4WallAutotileRenderer,
} from '@/modules/observatory/engine/rendering/rpgMakerAutotiles';

export interface ObservatoryOfficeMapRendererOptions {
  activeWallEditRoomId?: string | null;
  activeWallEditTool?: 'door' | 'floor' | 'opening' | 'paint' | 'tile';
  activeWallEditWallAssetId?: string | null;
  assetRegistry?: ObservatoryValidatedAssetRegistry;
  debugGrid?: boolean;
  liveInspection?: boolean;
  enableDirectSelection?: boolean;
  onWallEditCellClick?: (point: ObservatoryWallEditPoint) => void;
  renderAgents?: boolean;
  renderObjects?: boolean;
  showWallEditOverlay?: boolean;
  viewFilter?: ObservatoryOfficeMapViewFilter;
  onAgentSelected?: (agent: ObservatoryAgent) => void;
  onObjectSelected?: (object: ObservatoryObject) => void;
  onRoomSelected?: (room: ObservatoryRoom) => void;
}

export interface ObservatoryOfficeMapViewFilter {
  layer?: 'agents' | 'all' | 'objects';
  roomKind?: 'all' | ObservatoryRoomKind;
  search?: string;
}

export interface ObservatoryRenderedOfficeMap {
  syncTravellers(states: ObservatoryAgentVisualState[]): void;
  settledTile(id: string): { x: number; y: number } | undefined;
  landingFree(point: { x: number; y: number }): boolean;
  arrangeAgentLabels?(): void;
  frameRoomLabels?(view: { x: number; y: number; width: number; height: number }): void;
  agentFocus?(id: string): { x: number; y: number } | undefined;
  agentGroundPosition(id: string): { x: number; y: number } | undefined;
  pickAt(point: { x: number; y: number }): { kind: 'agent' | 'object'; id: string } | undefined;
  hoverAt(point: { x: number; y: number } | null): boolean;
  startOfficeWalkthrough(
    agentId: string,
    onProgress: (progress: OfficeWalkthroughProgress) => void
  ): void;
  stopOfficeWalkthrough(): void;
  applyAgentVisualStates(agentStates: ObservatoryAgentVisualState[]): void;
  applyRoomVisualStates(roomStates: ObservatoryRoomVisualState[]): void;
  getSelectedAgentId(): string | null;
  getSelectedObjectBounds(): {
    height: number;
    label: string;
    width: number;
    x: number;
    y: number;
  } | null;
  getSelectedObjectId(): string | null;
  getSelectedRoomBounds(): {
    height: number;
    label: string;
    width: number;
    x: number;
    y: number;
  } | null;
  getSelectedRoomId(): string | null;
  getObjectIdAtGrid(point: { x: number; y: number }): string | null;
  getRoomIdAtGrid(point: { x: number; y: number }): string | null;
  moveSelectedAgentToGrid(point: { x: number; y: number }): boolean;
  setWallEditHover(point: { x: number; y: number } | null): void;
  selectAgent(agentId: string | null): void;
  selectAtWorldPoint(point: { x: number; y: number }): boolean;
  selectObject(objectId: string | null): void;
  selectRoom(roomId: string | null): void;
}

interface RenderedAgentHandle {
  clearFurnitureEffect?: () => void;
  nameplateSettled?: boolean;
  restOffsetPx?: { x: number; y: number };
  center: { x: number; y: number };
  destination?: { x: number; y: number };
  seat?: {
    id: string;
    onCushion: boolean;
    direction: ObservatoryCharacterDirection;
    depth: number;
    labelOffset: number;
    pose: ReturnType<typeof officeSeatPose>;
    shiftX: number;
    shiftY: number;
  };
  agent: ObservatoryAgent;
  asset?: ObservatoryAssetDefinition;
  attention?: ObservatoryAgentVisualState['attention'];
  attentionSprite?: Phaser.GameObjects.Sprite;
  badge: Phaser.GameObjects.Arc;
  currentAction?: ObservatoryCharacterActionName;
  currentDirection?: ObservatoryCharacterDirection;
  hitZone: Phaser.GameObjects.Zone;
  label: Phaser.GameObjects.Text;
  movementKey?: string;
  liveIntent?: ObservatoryAgentVisualState;
  route?: { x: number; y: number }[];
  movementTween?: Phaser.Tweens.Tween;
  pendingSpeechMessage?: string;
  pendingSpeechKey?: string;
  pendingSpeechDurationMs?: number;
  pendingSpeechTone?: ObservatoryAgentVisualState['speechTone'];
  progressBackground?: Phaser.GameObjects.Rectangle;
  progressFill?: Phaser.GameObjects.Rectangle;
  progressLabel?: Phaser.GameObjects.Text;
  taskEffectKey?: string;
  speechKey?: string;
  speechBubble?: Phaser.GameObjects.Text;
  speechTimer?: Phaser.Time.TimerEvent;
  sprite: Phaser.GameObjects.Sprite;
}

interface RenderedRoomHandle {
  label: Phaser.GameObjects.Text;
  highlight: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Polygon;
  hitZone: Phaser.GameObjects.Zone;
  nodes: Phaser.GameObjects.GameObject[];
  room: ObservatoryRoom;
}

interface RenderedObjectHandle {
  hitZone: Phaser.GameObjects.Zone;
  nodes: Phaser.GameObjects.GameObject[];
  object: ObservatoryObject;
  setSeatShift?: (shiftY: number, animate: boolean) => void;
}

interface RoomWallBlitterLayers {
  faceLayer: Phaser.GameObjects.Blitter;
}

interface RoomWallFaceAnchor {
  asset: ObservatoryAssetDefinition;
  assetId: string;
  blockIndex: number;
  faceHeight: number;
  point: { x: number; y: number };
  renderer: RpgMakerA4WallAutotileRenderer;
  rendererCacheKey: string;
  textureKey: string;
}

interface ObservatoryWallEditPoint {
  wallSide?: ObservatoryRoomWallSide;
  x: number;
  y: number;
}

interface RoomWallEditTarget {
  point: { x: number; y: number };
  side: ObservatoryRoomWallSide;
}

const roomKindTint: Record<ObservatoryRoom['kind'], number> = {
  commons: 0xfacc15,
  runtime: 0x38bdf8,
  workspace: 0x86efac,
};

const agentStatusTint: Record<ObservatoryAgentStatus, number> = {
  blocked: 0xf97316,
  complete: 0x22c55e,
  error: 0xef4444,
  idle: 0x94a3b8,
  working: 0x38bdf8,
};

const roomWallBorderStripDepth = 5.75;
const roomWallStripColor = 0xffffff;
const roomWallStripSize = 5;

const attentionEmoteAnimationKeys: Record<
  NonNullable<ObservatoryAgentVisualState['attention']>,
  string
> = {
  approval: 'decor:thinking-emote:approval',
  error: 'decor:thinking-emote:error',
  thinking: 'decor:thinking-emote:thinking',
};

const agentWalkTileDurationMs = 540;

export function renderObservatoryOfficeMap(
  scene: Phaser.Scene,
  map: ObservatoryMap,
  grid: ObservatoryGridConfig,
  options: ObservatoryOfficeMapRendererOptions = {}
): ObservatoryRenderedOfficeMap {
  const roomSelectionOutline = scene.add.graphics().setDepth(40);
  const hoverOutline = scene.add.graphics().setDepth(39);
  const objectSelectionOutline = scene.add.graphics().setDepth(41);
  const agentSelectionOutline = scene.add.graphics().setDepth(42);
  const objectSelectionLabel = scene.add
    .text(0, 0, '', {
      backgroundColor: '#0f172a',
      color: '#f8fafc',
      fontFamily: 'monospace',
      fontSize: '11px',
      padding: { x: 8, y: 4 },
    })
    .setDepth(43)
    .setVisible(false);
  const wallEditOverlay = scene.add.graphics().setDepth(39);
  let wallEditPreviewNodes: Phaser.GameObjects.GameObject[] = [];

  const agentHandles = new Map<string, RenderedAgentHandle>();
  const objectHandles = new Map<string, RenderedObjectHandle>();
  const roomHandles = new Map<string, RenderedRoomHandle>();
  const assetsById = new Map(options.assetRegistry?.assets.map((asset) => [asset.id, asset]) ?? []);
  const viewFilter = normalizeViewFilter(options.viewFilter);
  const directSelectionEnabled = options.enableDirectSelection ?? true;
  let selectedAgentId: string | null = null;
  let selectedObjectId: string | null = null;
  let selectedRoomId: string | null = null;
  let objectSelectionPulseTween: Phaser.Tweens.Tween | null = null;
  let wallEditHoverPoint: { x: number; y: number } | null = null;

  renderMapBackdrop(scene, map, grid);

  for (const room of map.rooms) {
    const nodes = [
      ...renderRoomFloor(scene, map, room, grid, assetsById),
      ...renderRoomWalls(scene, map, room, grid, assetsById),
      ...renderRoomWallDoors(scene, room, grid),
    ];
    const highlight = renderRoomHighlight(scene, room, grid);
    const label = renderRoomLabel(scene, room, grid);
    const hitZone = addRoomHitArea(scene, room, grid, () => {
      selectRoom(room.id);
      options.onRoomSelected?.(room);
    });
    roomHandles.set(room.id, { highlight, label, hitZone, nodes: [...nodes, label, hitZone], room });
  }

  if (options.debugGrid) {
    renderDebugGrid(scene, map, grid);
  }

  if (options.renderObjects !== false) {
    const welcome = options.renderAgents === false ? undefined : receptionSeat(map);
    for (const object of map.objects) {
      const objectHandle = renderObject(scene, object, grid, assetsById, () => {
        selectObject(object.id);
        options.onObjectSelected?.(object);
      }, object === welcome);
      objectHandles.set(object.id, objectHandle);
    }
  }

  // Visible bounds can extend far above the collision tile. Cache them in paint
  // order once per layout so hovering a desk can pick the monitor on top.
  const targets = Array.from(objectHandles.values())
    .reverse()
    .sort((a, b) => (b.object.render?.depth ?? 18) - (a.object.render?.depth ?? 18))
    .map(({ object }) => {
      const asset = assetsById.get(object.assetId);
      const bounds = object.render?.sizePx || object.render?.quarterTurns
        ? observatoryObjectVisibleBounds(object, asset, grid.tileSize)
        : objectBoundsToWorldRect(object, grid, asset);
      return { id: object.id, bounds };
    });

  // Keep the saved grid and chair artwork unchanged. Only rendered handles
  // move when the occupant pulls the chair in or stands to leave.
  function leaveSeat(handle: RenderedAgentHandle) {
    const seat = handle.seat;
    if (!seat) return;
    scene.tweens.killTweensOf(seat);
    objectHandles.get(seat.id)?.setSeatShift?.(0, !handle.liveIntent?.visit?.reducedMotion);
    handle.seat = undefined;
    handle.sprite.setCrop().setDisplaySize(grid.tileSize * 0.92, grid.tileSize * 1.84);
    handle.hitZone.setSize(getAgentHitZoneWidth(grid), getAgentHitZoneHeight(grid));
    placeAgentHandleAtCenter(handle, handle.center);
  }

  function restAtInteraction(
    handle: RenderedAgentHandle,
    interaction: ObservatoryObjectInteraction,
    animate = false
  ) {
    if (handle.seat && handle.seat.id === interaction.seatId) return;
    leaveSeat(handle);
    const center = gridToWorldCenter(interaction.point, grid);
    const foot = { x: center.x + interaction.offsetPx.x, y: center.y + interaction.offsetPx.y };
    if (interaction.seatId) {
      const { seatId, direction, cushionPx } = interaction;
      const standalone = seatId === interaction.objectId;
      const pose = officeSeatPose(direction, grid.tileSize);
      if (standalone) {
        // The foot tile remains in the aisle. Align the cropped torso with
        // the cushion while the sofa and its collision rectangle stay fixed.
        pose.travelY = 0;
        pose.visibleFraction = 0.9;
        pose.spriteY = cushionPx
          ? cushionPx.y - foot.y + grid.tileSize * pose.scale * 2 * (1 - pose.visibleFraction)
          : -grid.tileSize / 8;
        if (cushionPx) pose.spriteX = cushionPx.x - foot.x;
      }
      const desk = objectHandles.get(interaction.objectId)?.object;
      const surface =
        desk && observatoryObjectVisibleBounds(desk, assetsById.get(desk.assetId), grid.tileSize);
      // Far occupants go behind the desk edge. The near-side crop ends at
      // the raised chair back, in front of the keyboard and the seat cushion.
      const deskDepth = desk?.render?.depth ?? 18;
      const smooth = animate && !handle.liveIntent?.visit?.reducedMotion;
      const seat = {
        id: seatId,
        onCushion: Boolean(cushionPx),
        direction,
        depth: direction === 'down' && !standalone ? deskDepth - 0.5 : 28,
        pose,
        ...seatApproach(pose, !!cushionPx, smooth),
        labelOffset:
          cushionPx && surface ? surface.y + surface.height - foot.y :
          direction === 'down' && surface && !standalone
            ? Math.max(0, surface.y + surface.height - foot.y)
            : pose.travelY,
      };
      handle.seat = seat;
      handle.hitZone.setSize(grid.tileSize, grid.tileSize);
      const width = grid.tileSize * pose.scale;
      handle.sprite.setDisplaySize(width, width * 2);
      if (pose.visibleFraction < 1) {
        handle.sprite.setCrop(
          0,
          0,
          handle.sprite.width,
          Math.round(handle.sprite.height * pose.visibleFraction)
        );
      }
      objectHandles.get(seatId)?.setSeatShift?.(pose.travelY, smooth);
      if (smooth && (cushionPx || pose.travelY)) {
        scene.tweens.add({
          targets: seat,
          shiftX: 0,
          shiftY: pose.travelY,
          duration: cushionPx ? 280 : 180,
          ease: 'Sine.easeOut',
          onUpdate: () => placeAgentHandleAtCenter(handle, foot),
          onComplete: () => {
            if (selectedAgentId === handle.agent.id) selectAgent(selectedAgentId);
          },
        });
      }
    }
    handle.restOffsetPx = interaction.offsetPx;
    placeAgentHandleAtCenter(handle, foot);
  }

  if (options.renderAgents !== false) {
    for (const agent of map.agents) {
      const agentHandle = renderAgent(scene, agent, grid, assetsById, () => {
        selectAgent(agent.id);
        options.onAgentSelected?.(agent);
      });
      const initialTarget = map.objects.find(
        (object) => object.id === agent.runtime?.targetObjectId
      );
      const interaction =
        initialTarget &&
        resolveObservatoryObjectInteraction(map, initialTarget, {
          assetsById,
          fromPoint: agent.position,
          tileSize: grid.tileSize,
        });
      if (interaction && isSameGridPoint(agent.position, interaction.point)) {
        restAtInteraction(agentHandle, interaction);
        playAgentAction(agentHandle, interaction.action, interaction.direction);
      }
      agentHandles.set(agent.id, agentHandle);
    }
  }

  applyViewFilter();
  let nameplates = [...agentHandles.values()].filter((h) => h.agent.runtime?.showNameplate);
  const residents = new Map(map.agents.map((a) => [a.id, a]));
  function landingFree(point: { x: number; y: number }) {
    return ![...agentHandles.values()].some(
      (h) =>
        isSameGridPoint(h.agent.position, point) ||
        (h.route?.[0] && isSameGridPoint(h.route[0], point))
    );
  }

  // Rebuilding the scene on a crossing would reset every neighbour's walk,
  // pulled chair and camera position. Change only the affected sprites.
  function syncTravellers(states: ObservatoryAgentVisualState[]) {
    if (!map.stairs?.length) return;
    const present = new Set(states.map((s) => s.agentId));
    let changed = false;
    for (const [id, h] of agentHandles) {
      if (present.has(id)) continue;
      changed = true;
      if (selectedAgentId === id) selectAgent(null);
      h.movementTween?.stop();
      h.clearFurnitureEffect?.();
      h.speechTimer?.remove(false);
      leaveSeat(h);
      for (const node of [
        h.sprite, h.hitZone, h.label, h.badge, h.speechBubble, h.attentionSprite,
        h.progressFill, h.progressLabel, h.progressBackground,
      ]) node?.destroy();
      agentHandles.delete(id);
    }
    for (const state of states) {
      const id = state.agentId;
      const existing = agentHandles.get(id);
      if (existing) {
        // A newly mounted floor places all residents at desks. Resume
        // travellers once, then keep the renderer's actual position.
        if (!existing.liveIntent && state.entry)
          moveAgentHandleToGrid(existing, state.entry.position, false);
        continue;
      }
      const agent = state.entry ?? residents.get(id);
      if (!agent) continue;
      // A slow walker can still be clearing the landing on the next pulse.
      // Retry only this arrival, including when its tile is in mid-tween.
      if (state.entry && !landingFree(agent.position)) continue;
      const h = renderAgent(scene, agent, grid, assetsById, () => selectAgent(id));
      h.hitZone.disableInteractive();
      agentHandles.set(id, h);
      changed = true;
    }
    if (changed) {
      map.agents = [...agentHandles.values()].map((h) => h.agent);
      nameplates = [...agentHandles.values()];
      for (const h of nameplates) h.nameplateSettled = false;
    }
  }
  renderWallEditOverlay(true);

  function selectRoom(roomId: string | null) {
    roomSelectionOutline.clear();
    objectSelectionOutline.clear();
    objectSelectionLabel.setVisible(false);
    agentSelectionOutline.clear();
    objectSelectionPulseTween?.stop();
    objectSelectionPulseTween = null;
    objectSelectionOutline.setAlpha(1);
    selectedObjectId = null;
    selectedRoomId = roomId;
    selectedAgentId = null;

    if (!roomId) {
      return;
    }

    const room = map.rooms.find((candidate) => candidate.id === roomId);

    if (!room) {
      return;
    }

    const bounds = gridRectToWorldRect(room.bounds, grid);
    roomSelectionOutline.lineStyle(4, roomKindTint[room.kind], 0.95);
    if (room.recess) {
      const corners = roomOutline(room).map(([x, y]) => ({
        x: bounds.x + x * grid.tileSize,
        y: bounds.y + y * grid.tileSize,
      }));
      roomSelectionOutline.beginPath().moveTo(corners[0].x, corners[0].y);
      for (const { x, y } of corners.slice(1))
        roomSelectionOutline.lineTo(x, y);
      roomSelectionOutline.closePath().strokePath();
      return;
    }
    roomSelectionOutline.strokeRect(
      bounds.x + 2,
      bounds.y + 2,
      bounds.width - 4,
      bounds.height - 4
    );
  }

  function selectObject(objectId: string | null) {
    if (objectId && selectedObjectId === objectId) {
      return;
    }

    roomSelectionOutline.clear();
    objectSelectionOutline.clear();
    objectSelectionLabel.setVisible(false);
    agentSelectionOutline.clear();
    selectedObjectId = objectId;
    selectedRoomId = null;
    selectedAgentId = null;
    objectSelectionPulseTween?.stop();
    objectSelectionPulseTween = null;
    objectSelectionOutline.setAlpha(1);

    if (!objectId) {
      return;
    }

    const object = map.objects.find((candidate) => candidate.id === objectId);

    if (!object) {
      return;
    }

    if (options.liveInspection) {
      const target = targets.find((entry) => entry.id === object.id);
      if (target) drawFrame(objectSelectionOutline, target.bounds, true);
      return;
    }
    const bounds = objectCollisionBoundsToWorldRect(object, grid, assetsById.get(object.assetId));
    objectSelectionOutline.fillStyle(0xfacc15, 0.12);
    objectSelectionOutline.fillRoundedRect(
      bounds.x - 4,
      bounds.y - 4,
      bounds.width + 8,
      bounds.height + 8,
      12
    );
    objectSelectionOutline.lineStyle(3, 0xfacc15, 0.95);
    objectSelectionOutline.strokeRoundedRect(
      bounds.x - 3,
      bounds.y - 3,
      bounds.width + 6,
      bounds.height + 6,
      12
    );
    objectSelectionOutline.lineStyle(1, 0xfffbeb, 0.85);
    objectSelectionOutline.strokeRoundedRect(
      bounds.x + 1,
      bounds.y + 1,
      bounds.width - 2,
      bounds.height - 2,
      8
    );
    drawObjectCollisionTileGrid(objectSelectionOutline, bounds, grid);
    objectSelectionLabel
      .setText(assetsById.get(object.assetId)?.label ?? object.assetId)
      .setPosition(
        bounds.x + bounds.width / 2 - objectSelectionLabel.width / 2,
        Math.max(8, bounds.y - objectSelectionLabel.height - 10)
      )
      .setVisible(true);
    objectSelectionPulseTween = scene.tweens.add({
      alpha: { from: 1, to: 0.72 },
      duration: 680,
      repeat: -1,
      targets: objectSelectionOutline,
      yoyo: true,
    });
  }

  function selectAgent(agentId: string | null) {
    roomSelectionOutline.clear();
    objectSelectionOutline.clear();
    objectSelectionLabel.setVisible(false);
    agentSelectionOutline.clear();
    objectSelectionPulseTween?.stop();
    objectSelectionPulseTween = null;
    objectSelectionOutline.setAlpha(1);
    selectedObjectId = null;
    selectedRoomId = null;

    if (!agentId) {
      selectedAgentId = null;
      return;
    }

    // Travellers can enter after the floor snapshot was constructed.
    const agent = agentHandles.get(agentId)?.agent ?? map.agents.find((candidate) => candidate.id === agentId);

    if (!agent) {
      return;
    }

    const center = gridToWorldCenter(agent.position, grid);
    const handle = agentHandles.get(agent.id);

    if (handle) {
      const width = handle.sprite.displayWidth + 10;
      const visibleHeight = handle.sprite.displayHeight * (handle.seat?.pose.visibleFraction ?? 1);
      const height = visibleHeight + 10;
      const x = handle.sprite.x - width / 2;
      const y = handle.sprite.y - visibleHeight - 5;
      agentSelectionOutline.fillStyle(0x22d3ee, 0.12);
      agentSelectionOutline.fillRoundedRect(x, y, width, height, 8);
      agentSelectionOutline.lineStyle(3, 0x22d3ee, 0.95);
      agentSelectionOutline.strokeRoundedRect(x, y, width, height, 8);
    } else {
      agentSelectionOutline.lineStyle(3, 0x22d3ee, 0.95);
      agentSelectionOutline.strokeCircle(center.x, center.y, grid.tileSize * 0.58);
    }

    selectedAgentId = agent.id;
  }

  function getSelectedAgentId() {
    return selectedAgentId;
  }

  function getSelectedObjectId() {
    return selectedObjectId;
  }

  function getSelectedObjectBounds() {
    if (!selectedObjectId) {
      return null;
    }

    const object = map.objects.find((candidate) => candidate.id === selectedObjectId);
    if (!object) {
      return null;
    }

    const visible = options.liveInspection && targets.find((entry) => entry.id === object.id);
    const bounds = visible
      ? visible.bounds
      : objectCollisionBoundsToWorldRect(object, grid, assetsById.get(object.assetId));
    return {
      height: bounds.height,
      label: assetsById.get(object.assetId)?.label ?? object.assetId,
      width: bounds.width,
      x: bounds.x,
      y: bounds.y,
    };
  }

  function getSelectedRoomId() {
    return selectedRoomId;
  }

  function getSelectedRoomBounds() {
    if (!selectedRoomId) {
      return null;
    }

    const room = map.rooms.find((candidate) => candidate.id === selectedRoomId);
    if (!room) {
      return null;
    }

    const bounds = gridRectToWorldRect(room.bounds, grid);
    return {
      height: bounds.height,
      label: room.name,
      width: bounds.width,
      x: bounds.x,
      y: bounds.y,
    };
  }

  // Keep pointer targets alive between hover and click. The scene owns
  // them for the lifetime of this room edit.
  function renderWallEditOverlay(installTargets: boolean) {
    wallEditOverlay.clear();
    wallEditPreviewNodes.forEach((node) => node.destroy());
    wallEditPreviewNodes = [];

    if (!options.showWallEditOverlay || !options.activeWallEditRoomId) {
      return;
    }

    const room = map.rooms.find((candidate) => candidate.id === options.activeWallEditRoomId);
    if (!room) {
      return;
    }

    if (options.activeWallEditTool === 'floor') {
      for (let y = room.bounds.y; y < room.bounds.y + room.bounds.height; y += 1) {
        for (let x = room.bounds.x; x < room.bounds.x + room.bounds.width; x += 1) {
          const point = { x, y };
          if (!pointInRoom(point, room)) continue;
          const world = gridToWorld(point, grid);
          const isHover = wallEditHoverPoint?.x === x && wallEditHoverPoint?.y === y;
          if (installTargets) {
            scene.add
              .zone(world.x, world.y, grid.tileSize, grid.tileSize)
              .setOrigin(0)
              .setDepth(38.8)
              .setInteractive()
              .on('pointerdown', () => {
                options.onWallEditCellClick?.(point);
              });
          }

          if (!isHover) {
            continue;
          }

          if (options.activeWallEditWallAssetId) {
            wallEditPreviewNodes.push(
              ...renderFloorEditPreviewCell(
                scene,
                map,
                room,
                point,
                grid,
                assetsById,
                options.activeWallEditWallAssetId
              )
            );
          }
          wallEditOverlay.fillStyle(0x38bdf8, 0.18);
          wallEditOverlay.fillRect(world.x + 3, world.y + 3, grid.tileSize - 6, grid.tileSize - 6);
          wallEditOverlay.lineStyle(3, 0x38bdf8, 1);
          wallEditOverlay.strokeRect(
            world.x + 1,
            world.y + 1,
            grid.tileSize - 2,
            grid.tileSize - 2
          );
        }
      }
      return;
    }

    const doors = new Set((room.wallDoors ?? []).map((door) => `${door.x}:${door.y}`));
    const overlayColor = 0xf59e0b;
    const openingColor = 0x22c55e;
    const doorColor = 0x8b5cf6;
    const tileColor = 0x14b8a6;
    const hoverColor = options.activeWallEditTool === 'paint' ? 0x38bdf8 : 0x0ea5e9;

    for (let y = room.bounds.y; y < room.bounds.y + room.bounds.height; y += 1) {
      for (let x = room.bounds.x; x < room.bounds.x + room.bounds.width; x += 1) {
        const point = { x, y };
        const editTargets = resolveRoomWallEditTargets(room, point).filter(
          (target) => options.activeWallEditTool !== 'tile' || target.side === 'north'
        );

        if (editTargets.length === 0) {
          continue;
        }

        const world = gridToWorld(point, grid);
        const isHover = wallEditHoverPoint?.x === x && wallEditHoverPoint?.y === y;

        for (const editTarget of editTargets) {
          const editTargetPoint = { ...editTarget.point, wallSide: editTarget.side };
          const key = `${editTarget.point.x}:${editTarget.point.y}`;
          const cellKind = getRoomWallCellKind(room, editTargetPoint);
          const isOpening = cellKind === 'opening';
          const isDoor = doors.has(key) && cellKind === 'door';
          const isTileHidden =
            options.activeWallEditTool === 'tile' &&
            isRoomWallTileHidden(room, editTarget.point, editTarget.side);
          const isGeneratedTopFaceCell = editTarget.point.x !== x || editTarget.point.y !== y;
          const cellColor = isDoor
            ? doorColor
            : isTileHidden
              ? tileColor
              : isOpening
                ? openingColor
                : overlayColor;
          const zoneRect = resolveWallEditTargetZone(room, point, editTarget, grid);
          if (installTargets) {
            scene.add
              .zone(zoneRect.x, zoneRect.y, zoneRect.width, zoneRect.height)
              .setOrigin(0)
              .setDepth(38.8)
              .setInteractive()
              .on('pointerdown', () => {
                options.onWallEditCellClick?.(editTargetPoint);
              });
          }
          wallEditOverlay.fillStyle(cellColor, isOpening || isTileHidden ? 0.34 : 0.16);
          wallEditOverlay.fillRect(
            zoneRect.x + 2,
            zoneRect.y + 2,
            Math.max(1, zoneRect.width - 4),
            Math.max(1, zoneRect.height - 4)
          );
          wallEditOverlay.lineStyle(2, cellColor, 0.95);
          wallEditOverlay.strokeRect(
            zoneRect.x + 2,
            zoneRect.y + 2,
            Math.max(1, zoneRect.width - 4),
            Math.max(1, zoneRect.height - 4)
          );

          if (isDoor && !isGeneratedTopFaceCell) {
            drawDoorGlyph(wallEditOverlay, room, point, world.x, world.y, grid.tileSize, doorColor);
          }

          if (isHover) {
            if (options.activeWallEditTool === 'paint' && options.activeWallEditWallAssetId) {
              wallEditPreviewNodes.push(
                ...renderWallEditPreviewCell(
                  scene,
                  room,
                  editTargetPoint,
                  grid,
                  assetsById,
                  options.activeWallEditWallAssetId
                )
              );
            }
            wallEditOverlay.fillStyle(hoverColor, 0.18);
            wallEditOverlay.fillRect(
              zoneRect.x + 4,
              zoneRect.y + 4,
              Math.max(1, zoneRect.width - 8),
              Math.max(1, zoneRect.height - 8)
            );
            wallEditOverlay.lineStyle(3, hoverColor, 1);
            wallEditOverlay.strokeRect(
              zoneRect.x + 1,
              zoneRect.y + 1,
              Math.max(1, zoneRect.width - 2),
              Math.max(1, zoneRect.height - 2)
            );
          }
        }
      }
    }
  }

  function setWallEditHover(point: { x: number; y: number } | null) {
    if (wallEditHoverPoint?.x === point?.x && wallEditHoverPoint?.y === point?.y) {
      return;
    }
    wallEditHoverPoint = point;
    renderWallEditOverlay(false);
  }

  function getObjectIdAtGrid(point: { x: number; y: number }) {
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
        return object.id;
      }
    }

    return null;
  }

  function getRoomIdAtGrid(point: { x: number; y: number }) {
    if (getObjectIdAtGrid(point)) {
      return null;
    }

    for (let index = map.rooms.length - 1; index >= 0; index -= 1) {
      const room = map.rooms[index]!;
      if (pointInRoom(point, room)) {
        return room.id;
      }
    }

    return null;
  }

  let walkthrough: {
    agentId: string;
    timer?: Phaser.Time.TimerEvent;
    progress: OfficeWalkthroughProgress;
    notify: (progress: OfficeWalkthroughProgress) => void;
  } | null = null;
  function stopOfficeWalkthrough(notify = true) {
    if (!walkthrough) return;
    const current = walkthrough;
    walkthrough = null;
    current.timer?.remove(false);
    const handle = agentHandles.get(current.agentId);
    if (handle) {
      handle.movementTween?.stop();
      handle.movementTween = undefined;
      handle.restOffsetPx = undefined;
      handle.destination = undefined;
      leaveSeat(handle);
      placeAgentHandleAtCenter(handle, gridToWorldCenter(handle.agent.position, grid));
      playAgentAction(handle, 'idle', handle.currentDirection);
    }
    if (notify) current.notify({ ...current.progress, status: 'stopped' });
  }
  function startOfficeWalkthrough(
    agentId: string,
    onProgress: (progress: OfficeWalkthroughProgress) => void
  ) {
    stopOfficeWalkthrough(false);
    const handle = agentHandles.get(agentId);
    const stops = createOfficeWalkthroughStops(map);
    if (!handle || !stops.length) {
      onProgress({
        agentId,
        status: 'blocked',
        completed: 0,
        total: stops.length,
        label: 'Add an agent and rooms before testing movement.',
      });
      return;
    }
    // Take control before resolving the first stop, including when the agent
    // starts on that stop mid-roam and would otherwise finish a stale tween.
    handle.movementTween?.stop();
    handle.movementTween = undefined;
    handle.destination = undefined;
    handle.pendingSpeechMessage = undefined;
    const current = {
      agentId,
      progress: {
        agentId,
        status: 'walking' as OfficeWalkthroughProgress['status'],
        completed: 0,
        total: stops.length,
        label: '',
      } as OfficeWalkthroughProgress,
      notify: onProgress,
      timer: undefined as Phaser.Time.TimerEvent | undefined,
    };
    walkthrough = current;
    const advance = (index: number) => {
      if (walkthrough !== current || !isSceneWritable(scene)) return;
      if (index >= stops.length) {
        current.notify({
          ...current.progress,
          status: 'complete',
          completed: stops.length,
          label: 'All rooms, workstations and shared facilities visited.',
        });
        walkthrough = null;
        return;
      }
      const stop = stops[index];
      const occupied = reservedPositions(handle);
      const interaction = resolveOfficeWalkthroughStop(
        map,
        stop,
        handle.agent.position,
        assetsById,
        grid.tileSize,
        occupied,
        [...agentHandles.values()].filter((other) => other !== handle).map(getAgentHandleCenter)
      );
      current.progress = {
        agentId,
        status: 'walking',
        completed: index,
        total: stops.length,
        label: stop.label,
        point: interaction?.point,
      };
      current.notify(current.progress);
      if (!interaction) {
        current.notify({
          ...current.progress,
          status: 'blocked',
          label: `No reachable interaction point: ${stop.label}`,
        });
        walkthrough = null;
        return;
      }
      const arrive = () => {
        if (walkthrough !== current) return;
        restAtInteraction(handle, interaction, true);
        current.progress = { ...current.progress, status: 'interacting', completed: index + 1 };
        current.notify(current.progress);
        current.timer = scene.time.delayedCall(700, () => advance(index + 1));
      };
      if (isSameGridPoint(handle.agent.position, interaction.point)) {
        arrive();
        playAgentAction(handle, interaction.action, interaction.direction);
      } else if (
        !moveAgentHandleToGrid(
          handle,
          interaction.point,
          true,
          interaction.action,
          interaction.direction,
          undefined,
          undefined,
          undefined,
          undefined,
          interaction.offsetPx,
          arrive
        )
      ) {
        current.notify({
          ...current.progress,
          status: 'blocked',
          label: `Blocked path: ${stop.label}`,
        });
        walkthrough = null;
      }
    };
    advance(0);
  }
  scene.events.once('shutdown', () => stopOfficeWalkthrough(false));

  // Live visits use preassigned seats. Re-resolving here can silently put two agents
  // on one side of a table or redirect a visitor to a doorway.
  function applyVisit(
    handle: RenderedAgentHandle,
    state: ObservatoryAgentVisualState,
    groupReady: boolean
  ) {
    const visit = state.visit;
    const point = state.targetPoint;
    if (!visit || !point) return;
    const previous = handle.liveIntent;
    handle.liveIntent = state;
    if (previous?.speechKey !== state.speechKey) {
      handle.nameplateSettled = false;
      handle.clearFurnitureEffect?.();
      handle.clearFurnitureEffect = undefined;
      handle.speechTimer?.remove(false);
      handle.speechBubble?.destroy();
      handle.speechBubble = undefined;
      handle.speechTimer = undefined;
    }
    if (state.status && handle.agent.status !== state.status) {
      handle.agent.status = state.status;
      handle.badge.setFillStyle(agentStatusTint[state.status], 1);
      applyAgentStatusVisuals(handle, state.status);
      if (!visit.reducedMotion)
        showAgentStatusTransitionEffect(
          scene,
          handle,
          grid,
          state.status,
          state.attention
        );
    }
    // Live visits bypass the walkthrough's task effects.
    if (!visit.reducedMotion && state.taskOutcome && state.taskEffectKey &&
        handle.taskEffectKey !== state.taskEffectKey) {
      handle.taskEffectKey = state.taskEffectKey;
      showAgentTaskOutcomeEffect(scene, handle, grid, state.taskOutcome);
    }
    if (handle.attention !== state.attention || previous?.visit?.reducedMotion !== visit.reducedMotion)
      updateAgentAttention(scene, handle, state.attention);
    if (visit.reducedMotion && handle.movementTween) {
      handle.movementTween.stop();
      handle.movementTween = undefined;
      handle.destination = undefined;
      handle.route = undefined;
    }
    if (handle.movementTween) return;
    const interaction = visit.interaction;
    if (visit.reducedMotion || isSameGridPoint(handle.agent.position, point)) {
      if (
        visit.reducedMotion &&
        (previous?.visit?.reducedMotion !== true ||
          !isSameGridPoint(handle.agent.position, point))
      ) {
        moveAgentHandleToGrid(handle, point, false);
      }
      if (interaction) restAtInteraction(handle, interaction);
      playAgentAction(handle, state.action ?? 'idle', state.direction);
      handle.movementKey = state.movementKey;
      if (
        groupReady &&
        state.speechMessage &&
        state.speechKey !== handle.speechKey
      ) {
        // A casual visit to the rack or printer must never look like a live
        // workload change or a completed run. The guest still uses the prop.
        const action = interaction?.furniture;
        const effect = action?.id === 'server' || action?.id === 'print' ? undefined : action?.effect;
        const object = state.targetObjectId && objectHandles.get(state.targetObjectId)?.object;
        if (effect && object && !visit.reducedMotion) {
          const bounds = observatoryObjectVisibleBounds(object, assetsById.get(object.assetId), grid.tileSize);
          // The brewer is the left appliance in the shared kitchenette image.
          const source = object.assetId === 'decor:pantry-kitchenette' && effect === 'steam'
            ? { ...bounds, width: bounds.width / 3, height: bounds.height / 2 }
            : bounds;
          handle.clearFurnitureEffect = showFurnitureEffect(scene, effect, source, grid.tileSize);
        }
        showAgentSpeechBubble(
          scene,
          handle,
          state.speechMessage,
          state.speechKey,
          state.speechDurationMs,
          state.speechTone
        );
      }
      return;
    }
    handle.movementKey = state.movementKey;
    // A concurrent route can temporarily close a single-width passage. Leave the
    // agent where it is and retry on the next simulation pulse instead of phasing through.
    moveAgentHandleToGrid(
      handle,
      point,
      true,
      state.action,
      state.direction,
      undefined,
      undefined,
      undefined,
      undefined,
      interaction?.offsetPx,
      interaction
        ? () => restAtInteraction(handle, interaction, true)
        : undefined
    );
  }

  let equipment: ReturnType<typeof officeEquipment> | undefined;
  function applyAgentVisualStates(agentStates: ObservatoryAgentVisualState[]) {
    if (!isSceneWritable(scene)) {
      return;
    }

    if (!equipment && agentStates.some((s) => s.visit))
      equipment = officeEquipment(scene, map, assetsById, grid.tileSize);
    equipment?.(agentStates, (state) => {
      const actor = agentHandles.get(state.agentId);
      return !!actor && !actor.movementTween && !!state.targetPoint &&
        isSameGridPoint(actor.agent.position, state.targetPoint);
    });
    const speechGroupReadiness = createSpeechGroupReadiness(agentStates, agentHandles);

    for (const incomingState of agentStates) {
      const handle = agentHandles.get(incomingState.agentId);
      if (walkthrough?.agentId === incomingState.agentId) continue;
      if (handle && incomingState.visit) {
        applyVisit(handle, incomingState, isSpeechGroupReady(incomingState, speechGroupReadiness));
        continue;
      }
      const targetObject = incomingState.targetObjectId
        ? map.objects.find((object) => object.id === incomingState.targetObjectId)
        : undefined;
      const interactionOptions = handle
        ? {
            assetsById,
            fromPoint: handle.agent.position,
            tileSize: grid.tileSize,
            occupiedPoints: reservedPositions(handle),
            occupiedFootPositions: [...agentHandles.values()]
              .filter((other) => other !== handle)
              .map(getAgentHandleCenter),
          }
        : null;
      const interaction =
        interactionOptions && targetObject
          ? resolveObservatoryObjectInteraction(map, targetObject, interactionOptions)
          : interactionOptions && incomingState.targetRoomId && !incomingState.targetPoint
            ? resolveObservatoryAgentBehaviorInteraction(map, {
                ...interactionOptions,
                agentId: incomingState.agentId,
                targetRoomId: incomingState.targetRoomId,
                seed: incomingState.movementKey,
              })
            : null;
      const agentState = interaction
        ? {
            ...incomingState,
            targetPoint: interaction.point,
            direction: interaction.direction,
            action:
              interaction.action === 'sit' ||
              incomingState.status === 'working' ||
              map.objects.find((object) => object.id === interaction.objectId)?.runtime?.role ===
                'workstation'
                ? interaction.action
                : incomingState.action,
          }
        : targetObject || (incomingState.targetRoomId && !incomingState.targetPoint)
          ? {
              ...incomingState,
              targetPoint: undefined,
              targetRoomId: undefined,
              movementKey: undefined,
              action: 'idle' as const,
            }
          : incomingState;
      if (
        handle &&
        interaction &&
        !handle.movementTween &&
        isSameGridPoint(handle.agent.position, interaction.point)
      ) {
        restAtInteraction(handle, interaction);
      }
      let speechDeferredUntilMovementEnds = false;
      const speechKey = agentState.speechMessage
        ? (agentState.speechKey ??
          (agentState.movementKey
            ? `${agentState.movementKey}:${agentState.speechMessage}`
            : `${agentState.agentId}:${agentState.speechMessage}`))
        : undefined;

      if (!handle) {
        continue;
      }

      const speechGroupReady = isSpeechGroupReady(agentState, speechGroupReadiness);
      const speechTargetReached =
        !agentState.targetPoint || isSameGridPoint(handle.agent.position, agentState.targetPoint);
      const speechActive = Boolean(handle.speechBubble && handle.speechTimer);

      if (agentState.speechMessage && handle.movementTween) {
        if (speechGroupReady) {
          handle.pendingSpeechMessage = agentState.speechMessage;
          handle.pendingSpeechKey = speechKey;
          handle.pendingSpeechDurationMs = agentState.speechDurationMs;
          handle.pendingSpeechTone = agentState.speechTone;
        }
        speechDeferredUntilMovementEnds = true;
      } else if (agentState.speechMessage && !speechTargetReached) {
        handle.pendingSpeechMessage = undefined;
        handle.pendingSpeechKey = undefined;
        handle.pendingSpeechDurationMs = undefined;
        handle.pendingSpeechTone = undefined;
        speechDeferredUntilMovementEnds = true;
      }

      if (agentState.status) {
        const previousStatus = handle.agent.status;
        handle.agent.status = agentState.status;
        handle.badge.setFillStyle(agentStatusTint[agentState.status], 1);
        applyAgentStatusVisuals(handle, agentState.status);
        if (previousStatus !== agentState.status) {
          showAgentStatusTransitionEffect(scene, handle, grid, agentState.status, agentState.attention);
        }
      }

      if (!handle.movementTween) {
        playAgentAction(
          handle,
          agentState.action ?? actionForStatus(handle.agent.status),
          agentState.direction ?? handle.currentDirection ?? 'down'
        );
      }

      updateAgentAttention(scene, handle, agentState.attention);

      if (
        (agentState.targetPoint || agentState.targetRoomId) &&
        agentState.movementKey &&
        handle.movementKey !== agentState.movementKey
      ) {
        if (!handle.movementTween && !speechActive) {
          const currentRoomId = getRoomIdAtGrid(handle.agent.position);
          const targetPoint =
            agentState.targetPoint ??
            (agentState.targetRoomId
              ? pickObservatoryAgentBehaviorTargetPoint(map, {
                  agentId: agentState.agentId,
                  assetsById,
                  fromPoint: handle.agent.position,
                  seed: agentState.movementKey,
                  targetRoomId: agentState.targetRoomId,
                })
              : null);
          let moved = false;

          if (targetPoint && !isSameGridPoint(targetPoint, handle.agent.position)) {
            moved = moveAgentHandleToGrid(
              handle,
              targetPoint,
              true,
              agentState.action,
              agentState.direction,
              speechGroupReady ? agentState.speechMessage : undefined,
              speechGroupReady ? speechKey : undefined,
              speechGroupReady ? agentState.speechDurationMs : undefined,
              speechGroupReady ? agentState.speechTone : undefined,
              interaction?.offsetPx,
              interaction ? () => restAtInteraction(handle, interaction, true) : undefined
            );
            speechDeferredUntilMovementEnds = moved && Boolean(agentState.speechMessage);
            handle.movementKey = agentState.movementKey;
          }

          if (!moved && agentState.targetRoomId && !agentState.targetPoint) {
            for (const fallbackRoom of pickFallbackMovementRooms(
              map,
              currentRoomId,
              agentState.targetRoomId,
              agentState.movementKey
            )) {
              const fallbackPoint = pickObservatoryAgentBehaviorTargetPoint(map, {
                agentId: agentState.agentId,
                assetsById,
                fromPoint: handle.agent.position,
                seed: `${agentState.movementKey}:${fallbackRoom.id}`,
                targetRoomId: fallbackRoom.id,
              });

              if (
                fallbackPoint &&
                !isSameGridPoint(fallbackPoint, handle.agent.position) &&
                moveAgentHandleToGrid(
                  handle,
                  fallbackPoint,
                  true,
                  agentState.action,
                  agentState.direction,
                  speechGroupReady ? agentState.speechMessage : undefined,
                  speechGroupReady ? speechKey : undefined,
                  speechGroupReady ? agentState.speechDurationMs : undefined,
                  speechGroupReady ? agentState.speechTone : undefined
                )
              ) {
                moved = true;
                speechDeferredUntilMovementEnds = Boolean(agentState.speechMessage);
                handle.movementKey = agentState.movementKey;
                break;
              }
            }
          }

          if (!moved) {
            handle.movementKey = agentState.movementKey;
            if (agentState.action === 'walk') {
              playAgentAction(
                handle,
                'idle',
                agentState.direction ?? handle.currentDirection ?? 'down'
              );
            }
          }
        } else if (speechActive && !handle.movementTween) {
          playAgentAction(
            handle,
            'idle',
            agentState.direction ?? handle.currentDirection ?? 'down'
          );
        }
      }

      updateAgentTaskProgress(
        scene,
        handle,
        agentState.taskProgress,
        agentState.taskTitle,
        agentState.status
      );

      if (
        agentState.taskEffectKey &&
        handle.taskEffectKey !== agentState.taskEffectKey &&
        agentState.taskOutcome
      ) {
        showAgentTaskOutcomeEffect(scene, handle, grid, agentState.taskOutcome);
        handle.taskEffectKey = agentState.taskEffectKey;
      }

      if (
        agentState.speechMessage &&
        speechGroupReady &&
        speechTargetReached &&
        !speechActive &&
        !speechDeferredUntilMovementEnds &&
        handle.speechKey !== speechKey
      ) {
        showAgentSpeechBubble(
          scene,
          handle,
          agentState.speechMessage,
          speechKey,
          agentState.speechDurationMs,
          agentState.speechTone
        );
      }
    }
  }

  function applyRoomVisualStates(roomStates: ObservatoryRoomVisualState[]) {
    if (!isSceneWritable(scene)) {
      return;
    }

    const activeRoomIds = new Set(roomStates.map((roomState) => roomState.roomId));

    for (const [roomId, handle] of roomHandles) {
      if (!activeRoomIds.has(roomId)) {
        handle.highlight.setVisible(false);
      }
    }

    for (const roomState of roomStates) {
      const handle = roomHandles.get(roomState.roomId);
      if (!handle) {
        continue;
      }

      handle.highlight
        .setFillStyle(
          agentStatusTint[roomState.status],
          roomState.status === 'complete' ? 0.14 : 0.2
        )
        .setStrokeStyle(2, agentStatusTint[roomState.status], 0.9)
        .setVisible(true);
    }
  }

  function applyViewFilter() {
    const roomMatches = new Map<string, boolean>();
    const objectMatches = new Map<string, boolean>();
    const agentMatches = new Map<string, boolean>();

    for (const room of map.rooms) {
      roomMatches.set(room.id, roomMatchesViewFilter(room, map, viewFilter));
    }

    for (const object of map.objects) {
      objectMatches.set(object.id, objectMatchesViewFilter(object, map, viewFilter));
    }

    for (const agent of map.agents) {
      agentMatches.set(agent.id, agentMatchesViewFilter(agent, map, viewFilter));
    }

    for (const [roomId, handle] of roomHandles) {
      const hasMatchingAgent = map.agents.some(
        (agent) => agent.roomId === roomId && agentMatches.get(agent.id)
      );
      const hasMatchingObject = map.objects.some(
        (object) => object.roomId === roomId && objectMatches.get(object.id)
      );
      const isMatch = Boolean(roomMatches.get(roomId) || hasMatchingAgent || hasMatchingObject);
      setNodesAlpha(handle.nodes, isMatch ? 1 : 0.24);
      setHitZoneEnabled(
        handle.hitZone,
        directSelectionEnabled && isMatch && !options.showWallEditOverlay
      );
    }

    for (const [objectId, handle] of objectHandles) {
      const isLayerVisible = viewFilter.layer === 'all' || viewFilter.layer === 'objects';
      const isMatch = Boolean(isLayerVisible && objectMatches.get(objectId));
      setNodesAlpha(handle.nodes, isMatch ? 1 : 0.16);
      setHitZoneEnabled(
        handle.hitZone,
        directSelectionEnabled && isMatch && !options.showWallEditOverlay
      );
    }

    for (const [agentId, handle] of agentHandles) {
      const isLayerVisible = viewFilter.layer === 'all' || viewFilter.layer === 'agents';
      const isMatch = Boolean(isLayerVisible && agentMatches.get(agentId));
      setAgentHandleAlpha(handle, isMatch ? 1 : 0.16);
      setHitZoneEnabled(
        handle.hitZone,
        directSelectionEnabled && isMatch && !options.showWallEditOverlay
      );
    }
  }

  function moveSelectedAgentToGrid(point: { x: number; y: number }) {
    if (!selectedAgentId || !canMoveAgentToGrid(map, point, assetsById)) {
      return false;
    }

    const handle = agentHandles.get(selectedAgentId);

    if (!handle) {
      return false;
    }

    // A manual route to a chair should finish with the same seated pose as
    // a workstation visit. Never redirect a click to a different free chair.
    const seat = map.objects.find(
      (object) =>
        isObservatorySeat(object) &&
        isSameGridPoint(observatorySeatContact(object, assetsById, grid.tileSize).point, point)
    );
    const target =
      seat &&
      resolveObservatoryObjectInteraction(map, seat, {
        assetsById,
        tileSize: grid.tileSize,
        fromPoint: handle.agent.position,
        occupiedPoints: reservedPositions(handle),
      });
    if (seat && target?.seatId !== seat.id) return false;
    if (target && isSameGridPoint(handle.agent.position, target.point) && !handle.movementTween) {
      restAtInteraction(handle, target, true);
      playAgentAction(handle, target.action, target.direction);
      return true;
    }
    const moved = target
      ? moveAgentHandleToGrid(
          handle,
          point,
          true,
          target.action,
          target.direction,
          undefined,
          undefined,
          undefined,
          undefined,
          target.offsetPx,
          () => restAtInteraction(handle, target, true)
        )
      : moveAgentHandleToGrid(handle, point, true);
    selectAgent(selectedAgentId);
    return moved;
  }

  function drawFrame(
    outline: Phaser.GameObjects.Graphics,
    { x, y, width, height }: ObservatoryGridRect,
    selected: boolean
  ) {
    const pad = 3;
    const color = selected ? 0x22d3ee : 0xffffff;
    outline.fillStyle(color, selected ? 0.15 : 0.1);
    outline.fillRoundedRect(x - pad, y - pad, width + 6, height + 6, 6);
    outline.lineStyle(selected ? 5 : 4, 0x0f172a, 0.6);
    outline.strokeRoundedRect(x - pad, y - pad, width + 6, height + 6, 6);
    outline.lineStyle(selected ? 3 : 2, color, 1);
    outline.strokeRoundedRect(x - pad, y - pad, width + 6, height + 6, 6);
  }

  function pickAt(point: { x: number; y: number }) {
    for (const handle of Array.from(agentHandles.values()).reverse()) {
      if (
        pointInWorldRect(point, getAgentHitZoneBounds(handle)) ||
        (handle.label.visible && handle.label.getBounds().contains(point.x, point.y)) ||
        handle.sprite.getBounds().contains(point.x, point.y)
      ) {
        const { sprite, seat } = handle;
        const height = sprite.displayHeight * (seat?.pose.visibleFraction ?? 1);
        const width = sprite.displayWidth;
        const bounds = { x: sprite.x - width / 2, y: sprite.y - height, width, height };
        return { kind: 'agent' as const, id: handle.agent.id, bounds };
      }
    }
    const target = targets.find(({ bounds }) => pointInWorldRect(point, bounds));
    if (target) return { kind: 'object' as const, ...target };
  }

  function hoverAt(point: { x: number; y: number } | null) {
    hoverOutline.clear();
    const hit = point && pickAt(point);
    if (!hit) return false;
    if (hit.id !== (hit.kind === 'agent' ? selectedAgentId : selectedObjectId)) {
      drawFrame(hoverOutline, hit.bounds, false);
    }
    return true;
  }

  function selectAtWorldPoint(point: { x: number; y: number }) {
    const hit = pickAt(point);
    if (hit?.kind === 'agent') {
      selectAgent(hit.id);
      options.onAgentSelected?.(agentHandles.get(hit.id)!.agent);
      return true;
    }
    if (hit?.kind === 'object') {
      selectObject(hit.id);
      options.onObjectSelected?.(objectHandles.get(hit.id)!.object);
      return true;
    }

    for (const handle of Array.from(roomHandles.values()).reverse()) {
      if (pointInRoom(worldToGrid(point, grid), handle.room)) {
        selectRoom(handle.room.id);
        options.onRoomSelected?.(handle.room);
        return true;
      }
    }

    return false;
  }

  // Two agents choosing a chair on the same tick must not both pull it in.
  function reservedPositions(handle: RenderedAgentHandle) {
    return [...agentHandles.values()]
      .filter((other) => other !== handle)
      .flatMap((other) =>
        other.destination ? [other.agent.position, other.destination] : [other.agent.position]
      );
  }

  // A sofa reserves a cushion, not the approach aisle. A second guest
  // must be able to walk past the first in a single-entry alcove.
  function onCushion(h: RenderedAgentHandle) {
    return h.seat?.onCushion;
  }

  function moveAgentHandleToGrid(
    handle: RenderedAgentHandle,
    point: { x: number; y: number },
    animate = true,
    restAction = actionForStatus(handle.agent.status),
    restDirection?: ObservatoryCharacterDirection,
    pendingSpeechMessage?: string,
    pendingSpeechKey?: string,
    pendingSpeechDurationMs?: number,
    pendingSpeechTone?: ObservatoryAgentVisualState['speechTone'],
    restOffsetPx = { x: 0, y: 0 },
    onArrival?: () => void
  ) {
    if (!animate) {
      const center = gridToWorldCenter(point, grid);
      handle.movementTween?.stop();
      handle.movementTween = undefined;
      handle.destination = undefined;
      leaveSeat(handle);
      handle.agent.position = { ...point };
      placeAgentHandleAtCenter(handle, center);
      return true;
    }

    const others = [...agentHandles.values()].filter(
      (other) => other !== handle
    );
    // Wait to stand until the person passing the cushion has cleared it.
    if (handle.seat && others.some((other) =>
      (!onCushion(other) && isSameGridPoint(other.agent.position, handle.agent.position)) ||
      (other.route?.[0] && isSameGridPoint(other.route[0], handle.agent.position))
    )) return false;
    const occupied = others.flatMap((other) => [
      ...(onCushion(other) && !isSameGridPoint(other.agent.position, point) ? [] : [other.agent.position]),
      ...(other.route?.slice(0, 1) ?? []),
    ]);
    let path = resolveObservatoryGridPath(
      map,
      handle.agent.position,
      point,
      assetsById,
      occupied,
      handle.liveIntent ? grid.tileSize : undefined
    );
    // Walkers may trail each other through a narrow corridor. Opposing traffic
    // must find a different route before entering it, or wait at the origin.
    if (handle.liveIntent && path.length) {
      const opposite = others.filter((other) =>
        other.route?.some((step, index, route) => {
          const before = index ? route[index - 1] : other.agent.position;
          return path.some(
            (p, i) =>
              isSameGridPoint(before, p) &&
              isSameGridPoint(step, i ? path[i - 1] : handle.agent.position)
          );
        })
      );
      if (opposite.length) {
        path = resolveObservatoryGridPath(
          map,
          handle.agent.position,
          point,
          assetsById,
          [...occupied, ...others.flatMap((other) => other.route ?? [])],
          grid.tileSize
        );
      }
    }

    if (handle.liveIntent && !path.length) {
      for (const peer of others) {
        const goal = peer.liveIntent?.targetPoint;
        if (!goal || peer.movementTween || isSameGridPoint(peer.agent.position, goal)) continue;
        const passing = resolvePassingPath(
          map, handle.agent.position, point, peer.agent.position, goal, assetsById,
          grid.tileSize, occupied, others.flatMap((h) => h.liveIntent?.targetPoint ?? [])
        );
        if (!passing.length) continue;
        // The detour is never a seat or a completed visit. Give the other
        // walker first use of the freed aisle before retrying our live intent.
        leaveSeat(handle);
        handle.destination = passing.at(-1);
        handle.restOffsetPx = { x: 0, y: 0 };
        moveAgentHandleAlongPath(handle, passing, 'idle', undefined, () => {
          if (agentHandles.has(peer.agent.id) && peer.liveIntent && !peer.movementTween) {
            applyVisit(peer, peer.liveIntent, false);
          }
        });
        return true;
      }
    }

    if (path.length === 0) {
      playAgentAction(
        handle,
        handle.liveIntent || restAction === 'walk' ? 'idle' : restAction,
        restDirection ?? handle.currentDirection ?? 'down'
      );
      return false;
    }

    handle.movementTween?.stop();
    leaveSeat(handle);
    handle.destination = point;
    handle.restOffsetPx = restOffsetPx;
    handle.pendingSpeechMessage = pendingSpeechMessage;
    handle.pendingSpeechKey = pendingSpeechKey;
    handle.pendingSpeechDurationMs = pendingSpeechDurationMs;
    handle.pendingSpeechTone = pendingSpeechTone;
    moveAgentHandleAlongPath(
      handle,
      path,
      restAction,
      restDirection,
      onArrival
    );
    return true;
  }

  function moveAgentHandleAlongPath(
    handle: RenderedAgentHandle,
    path: Array<{ x: number; y: number }>,
    restAction: ObservatoryCharacterActionName,
    restDirection?: ObservatoryCharacterDirection,
    onArrival?: () => void
  ) {
    const [nextPoint, ...remainingPath] = path;
    if (handle.liveIntent) {
      // Recheck crossings at each tile boundary. The first walker to commit
      // holds both ends of the step until its tween has finished.
      const blocked =
        nextPoint &&
        [...agentHandles.values()].some(
          (other) =>
            other !== handle &&
            ((!onCushion(other) || !remainingPath.length) && isSameGridPoint(other.agent.position, nextPoint) ||
              (other.route?.[0] && isSameGridPoint(other.route[0], nextPoint)))
        );
      if (blocked) {
        handle.route = undefined;
        handle.destination = undefined;
        playAgentAction(handle, 'idle', handle.currentDirection ?? 'down');
        return;
      }
      handle.route = path;
    }

    if (!nextPoint) {
      handle.destination = undefined;
      onArrival?.();
      playAgentAction(
        handle,
        restAction,
        restDirection ?? handle.currentDirection ?? 'down'
      );
      if (handle.pendingSpeechMessage) {
        showAgentSpeechBubble(
          scene,
          handle,
          handle.pendingSpeechMessage,
          handle.pendingSpeechKey,
          handle.pendingSpeechDurationMs,
          handle.pendingSpeechTone
        );
        handle.pendingSpeechMessage = undefined;
        handle.pendingSpeechKey = undefined;
        handle.pendingSpeechDurationMs = undefined;
        handle.pendingSpeechTone = undefined;
      }
      if (selectedAgentId === handle.agent.id) {
        selectAgent(selectedAgentId);
      }
      return;
    }

    const previousPosition = { ...handle.agent.position };
    const startCenter = getAgentHandleCenter(handle);
    const targetCenter = gridToWorldCenter(nextPoint, grid);
    if (remainingPath.length === 0 && handle.restOffsetPx) {
      targetCenter.x += handle.restOffsetPx.x;
      targetCenter.y += handle.restOffsetPx.y;
    }
    const tweenPoint = { ...startCenter };
    const movementDirection = directionFromGridDelta(
      previousPosition,
      nextPoint
    );
    playAgentAction(handle, 'walk', movementDirection);

    handle.movementTween = scene.tweens.add({
      duration: handle.liveIntent ? strideMs(startCenter, targetCenter, grid.tileSize) : agentWalkTileDurationMs,
      ease: 'Linear',
      targets: tweenPoint,
      x: targetCenter.x,
      y: targetCenter.y,
      onUpdate: () => {
        placeAgentHandleAtCenter(handle, tweenPoint);
        // Keep the selection ring with the sprite between tile arrivals while following.
        if (selectedAgentId === handle.agent.id) selectAgent(selectedAgentId);
      },
      onComplete: () => {
        handle.agent.position = { ...nextPoint };
        placeAgentHandleAtCenter(handle, targetCenter);
        handle.movementTween = undefined;
        if (selectedAgentId === handle.agent.id) {
          selectAgent(selectedAgentId);
        }
        if (
          handle.liveIntent &&
          handle.liveIntent.movementKey !== handle.movementKey
        ) {
          // Interrupt at a tile boundary so a fresh task can redirect a mid-walk agent
          // without snapping back, or seating it at a now obsolete destination.
          handle.route = undefined;
          handle.destination = undefined;
          applyVisit(handle, handle.liveIntent, false);
          return;
        }
        moveAgentHandleAlongPath(
          handle,
          remainingPath,
          restAction,
          restDirection,
          onArrival
        );
      },
    });
  }

  return {
    // A neighboring room can peek into the live viewport. Suppress partial labels
    // at its edges without changing the visibility filters used by the builder.
    frameRoomLabels(view) {
      const left = (view.x - view.width / 2) * grid.tileSize;
      const top = (view.y - view.height / 2) * grid.tileSize;
      const right = left + view.width * grid.tileSize;
      const bottom = top + view.height * grid.tileSize;
      for (const { label } of roomHandles.values()) {
        label.setVisible(
          label.x >= left && label.y >= top &&
          label.x + label.width <= right && label.y + label.height <= bottom
        );
      }
    },
    arrangeAgentLabels() {
      if (nameplates.every((h) => h.nameplateSettled)) return;
      const labels = nameplates.map((h) => {
        h.label.x = h.sprite.x;
        h.label.y = h.center.y + (h.seat?.labelOffset ?? 0) + 4;
        h.nameplateSettled = true;
        return h.label;
      });
      arrangeNameplates(labels, {
        width: map.size.width * grid.tileSize,
        height: map.size.height * grid.tileSize,
      });
      // Speech has a bottom-centre origin. Mirror Y to stack nearby
      // replies upwards with the same collision rules as the names.
      const speech = nameplates.flatMap((h) => {
        const bubble = h.speechBubble;
        if (!bubble) return [];
        const x = Math.max(bubble.width / 2, Math.min(h.sprite.x, map.size.width * grid.tileSize - bubble.width / 2));
        return [{ bubble, x, y: 10 + h.sprite.displayHeight - h.sprite.y, width: bubble.width, height: bubble.height }];
      });
      arrangeNameplates(speech);
      for (const {bubble, x, y} of speech) bubble.setPosition(x, -y);
    },
    // Follow the tweened sprite, including its seated offset, rather than its last grid tile.
    agentFocus(id) {
      const handle = agentHandles.get(id);
      if (!handle) return;
      const { sprite, seat } = handle;
      return { x: sprite.x, y: sprite.y - sprite.displayHeight * (seat?.pose.visibleFraction ?? 1) / 2 };
    },
    agentGroundPosition(id) {
      const handle = agentHandles.get(id);
      return handle && getAgentHandleCenter(handle);
    },
    pickAt,
    hoverAt,
    syncTravellers,
    landingFree,
    settledTile(id) {
      const handle = agentHandles.get(id);
      return handle && !handle.movementTween ? handle.agent.position : undefined;
    },
    startOfficeWalkthrough,
    stopOfficeWalkthrough,
    applyAgentVisualStates,
    applyRoomVisualStates,
    getSelectedAgentId,
    getSelectedObjectBounds,
    getSelectedObjectId,
    getSelectedRoomBounds,
    getSelectedRoomId,
    getObjectIdAtGrid,
    getRoomIdAtGrid,
    moveSelectedAgentToGrid,
    setWallEditHover,
    selectAgent,
    selectAtWorldPoint,
    selectObject,
    selectRoom,
  };
}

function pointInWorldRect(
  point: { x: number; y: number },
  rect: { height: number; width: number; x: number; y: number }
) {
  return (
    point.x >= rect.x &&
    point.y >= rect.y &&
    point.x <= rect.x + rect.width &&
    point.y <= rect.y + rect.height
  );
}

function isSameGridPoint(left: { x: number; y: number }, right: { x: number; y: number }) {
  return left.x === right.x && left.y === right.y;
}

function createSpeechGroupReadiness(
  agentStates: ObservatoryAgentVisualState[],
  agentHandles: Map<string, RenderedAgentHandle>
) {
  const readiness = new Map<string, { ready: number; total: number }>();

  for (const agentState of agentStates) {
    if (!agentState.speechGroupKey) {
      continue;
    }

    const current = readiness.get(agentState.speechGroupKey) ?? { ready: 0, total: 0 };
    const handle = agentHandles.get(agentState.agentId);
    current.total += 1;

    if (
      handle &&
      !handle.movementTween &&
      agentState.targetPoint &&
      isSameGridPoint(handle.agent.position, agentState.targetPoint)
    ) {
      current.ready += 1;
    }

    readiness.set(agentState.speechGroupKey, current);
  }

  return readiness;
}

function isSpeechGroupReady(
  agentState: ObservatoryAgentVisualState,
  readiness: Map<string, { ready: number; total: number }>
) {
  if (!agentState.speechGroupKey) {
    return true;
  }

  const group = readiness.get(agentState.speechGroupKey);
  return Boolean(group && group.total >= 2 && group.ready === group.total);
}

function pickFallbackMovementRooms(
  map: ObservatoryMap,
  currentRoomId: string | null,
  targetRoomId: string,
  seed: string
) {
  return [...map.rooms]
    .filter((room) => room.id !== currentRoomId && room.id !== targetRoomId)
    .sort(
      (left, right) =>
        hashString(`${seed}:${left.id}`) - hashString(`${seed}:${right.id}`) ||
        left.id.localeCompare(right.id)
    );
}

interface NormalizedOfficeMapViewFilter {
  layer: 'agents' | 'all' | 'objects';
  roomKind: 'all' | ObservatoryRoomKind;
  search: string;
}

function normalizeViewFilter(
  viewFilter: ObservatoryOfficeMapViewFilter | undefined
): NormalizedOfficeMapViewFilter {
  return {
    layer: viewFilter?.layer ?? 'all',
    roomKind: viewFilter?.roomKind ?? 'all',
    search: normalizeSearch(viewFilter?.search ?? ''),
  };
}

function roomMatchesViewFilter(
  room: ObservatoryRoom,
  map: ObservatoryMap,
  viewFilter: NormalizedOfficeMapViewFilter
) {
  if (viewFilter.roomKind !== 'all' && room.kind !== viewFilter.roomKind) {
    return false;
  }

  if (!viewFilter.search) {
    return true;
  }

  return textMatchesSearch(viewFilter.search, room.id, room.name, room.kind, map.name);
}

function objectMatchesViewFilter(
  object: ObservatoryObject,
  map: ObservatoryMap,
  viewFilter: NormalizedOfficeMapViewFilter
) {
  const room = object.roomId
    ? map.rooms.find((candidate) => candidate.id === object.roomId)
    : undefined;

  if (viewFilter.roomKind !== 'all' && room?.kind !== viewFilter.roomKind) {
    return false;
  }

  if (!viewFilter.search) {
    return true;
  }

  return textMatchesSearch(
    viewFilter.search,
    object.id,
    object.assetId,
    object.roomId,
    room?.id,
    room?.name,
    room?.kind
  );
}

function agentMatchesViewFilter(
  agent: ObservatoryAgent,
  map: ObservatoryMap,
  viewFilter: NormalizedOfficeMapViewFilter
) {
  const room = agent.roomId
    ? map.rooms.find((candidate) => candidate.id === agent.roomId)
    : undefined;

  if (viewFilter.roomKind !== 'all' && room?.kind !== viewFilter.roomKind) {
    return false;
  }

  if (!viewFilter.search) {
    return true;
  }

  return textMatchesSearch(
    viewFilter.search,
    agent.id,
    agent.name,
    agent.assetId,
    agent.roomId,
    agent.status,
    room?.id,
    room?.name,
    room?.kind
  );
}

function textMatchesSearch(search: string, ...values: Array<string | undefined>) {
  return values.some((value) => normalizeSearch(value ?? '').includes(search));
}

function normalizeSearch(value: string) {
  return value.trim().toLowerCase();
}

function setNodesAlpha(nodes: Phaser.GameObjects.GameObject[], alpha: number) {
  for (const node of nodes) {
    setNodeAlpha(node, alpha);
  }
}

function setAgentHandleAlpha(handle: RenderedAgentHandle, alpha: number) {
  const nodes: Phaser.GameObjects.GameObject[] = [
    handle.sprite,
    handle.badge,
    handle.label,
    handle.hitZone,
  ];

  if (handle.attentionSprite) {
    nodes.push(handle.attentionSprite);
  }

  if (handle.progressBackground) {
    nodes.push(handle.progressBackground);
  }

  if (handle.progressFill) {
    nodes.push(handle.progressFill);
  }

  if (handle.progressLabel) {
    nodes.push(handle.progressLabel);
  }

  if (handle.speechBubble) {
    nodes.push(handle.speechBubble);
  }

  setNodesAlpha(nodes, alpha);
}

function setNodeAlpha(node: Phaser.GameObjects.GameObject, alpha: number) {
  const alphaNode = node as Phaser.GameObjects.GameObject & {
    setAlpha?: (nextAlpha: number) => unknown;
  };
  alphaNode.setAlpha?.(alpha);
}

function setHitZoneEnabled(hitZone: Phaser.GameObjects.Zone, enabled: boolean) {
  if (enabled) {
    hitZone.setInteractive();
    return;
  }

  hitZone.disableInteractive();
}

function renderMapBackdrop(scene: Phaser.Scene, map: ObservatoryMap, grid: ObservatoryGridConfig) {
  scene.add
    .rectangle(0, 0, map.size.width * grid.tileSize, map.size.height * grid.tileSize, 0xeaf4f8)
    .setOrigin(0)
    .setDepth(0);
}

function renderRoomFloor(
  scene: Phaser.Scene,
  map: ObservatoryMap,
  room: ObservatoryRoom,
  grid: ObservatoryGridConfig,
  assetsById: Map<string, ObservatoryAssetDefinition>
): Phaser.GameObjects.GameObject[] {
  const nodes: Phaser.GameObjects.GameObject[] = [];
  const minX = room.bounds.x;
  const maxX = room.bounds.x + room.bounds.width;
  const minY = room.bounds.y;
  const maxY = room.bounds.y + room.bounds.height;

  for (let y = minY; y < maxY; y += 1) {
    for (let x = minX; x < maxX; x += 1) {
      const point = { x, y };

      if (!isRoomFloorCellVisible(room, point)) {
        continue;
      }

      const assetId = getRoomFloorAssetId(map, room, point);
      const asset = assetsById.get(assetId);
      const textureKey = resolveTextureKey(scene, assetId);
      const fallbackFrame = resolveTextureFrame(assetsById, assetId);
      const world = gridToWorld({ x, y }, grid);
      const frame = resolveObservatoryFloorAutotileFrame(asset, room, point, fallbackFrame);
      nodes.push(
        scene.add
          .image(world.x, world.y, textureKey, frame)
          .setOrigin(0)
          .setDisplaySize(grid.tileSize, grid.tileSize)
          .setDepth(1)
      );
    }
  }

  return nodes;
}

function isRoomFloorCellVisible(room: ObservatoryRoom, point: { x: number; y: number }) {
  // White perimeter strips overlay the floor. The north wall is different:
  // it is a two-row Section B face strip, so both occupied grid cells must
  // suppress the room floor underneath.
  return pointInRoom(point, room) && !isRoomWallFaceStackCell(room, point);
}

function isRoomWallFaceStackCell(room: ObservatoryRoom, point: { x: number; y: number }) {
  const topWallPoint = { x: point.x, y: room.bounds.y };

  if (
    !isVisibleRoomWallSide(room, topWallPoint, 'north') ||
    isRoomWallTileHidden(room, topWallPoint, 'north')
  ) {
    return false;
  }

  return point.y === topWallPoint.y || point.y === topWallPoint.y + 1;
}

function renderRoomWalls(
  scene: Phaser.Scene,
  map: ObservatoryMap,
  room: ObservatoryRoom,
  grid: ObservatoryGridConfig,
  assetsById: Map<string, ObservatoryAssetDefinition>
): Phaser.GameObjects.GameObject[] {
  const nodes: Phaser.GameObjects.GameObject[] = [];
  const wallBounds = gridRectToWorldRect(room.bounds, grid);
  const mapSize = map.size ?? resolveMapSizeFromRooms(map.rooms);
  const wallAutotileRenderers = new Map<string, RpgMakerA4WallAutotileRenderer>();
  const wallBlitterLayers = new Map<string, RoomWallBlitterLayers>();

  const getWallAutotileRenderer = (
    textureKey: string,
    rendererOptions: ReturnType<typeof RpgMakerA4WallAutotileRenderer.optionsForAsset>
  ) => {
    const cacheKey = JSON.stringify([textureKey, rendererOptions]);
    const cached = wallAutotileRenderers.get(cacheKey);
    if (cached) {
      return cached;
    }

    const renderer = new RpgMakerA4WallAutotileRenderer(scene, textureKey, rendererOptions);
    wallAutotileRenderers.set(cacheKey, renderer);
    return renderer;
  };

  const getWallBlitterLayers = (
    cacheKey: string,
    renderer: RpgMakerA4WallAutotileRenderer
  ): RoomWallBlitterLayers => {
    const cached = wallBlitterLayers.get(cacheKey);
    if (cached) {
      return cached;
    }

    const textureKey = renderer.getPreparedTextureKey();
    const layers = {
      faceLayer: scene.add
        .blitter(wallBounds.x, wallBounds.y, textureKey)
        .setName('WallFaceBlitterLayer')
        .setDepth(5),
    };
    nodes.push(layers.faceLayer);
    wallBlitterLayers.set(cacheKey, layers);
    return layers;
  };

  const faceAnchors: RoomWallFaceAnchor[] = [];

  for (let y = room.bounds.y; y < room.bounds.y + room.bounds.height; y += 1) {
    for (let x = room.bounds.x; x < room.bounds.x + room.bounds.width; x += 1) {
      const point = { x, y };

      if (!isVisibleRoomWallCell(room, point)) {
        continue;
      }

      const wallAssetId = getRoomWallAssetId(room, point);
      const asset = wallAssetId ? assetsById.get(wallAssetId) : undefined;
      const textureKey = resolveTextureKey(scene, wallAssetId ?? '');

      if (!wallAssetId || !textureKey) {
        continue;
      }

      if (
        asset?.autotile?.kind !== 'rpgmaker-a4-wall' ||
        textureKey === OBSERVATORY_FALLBACK_TEXTURE_KEY
      ) {
        const fallbackFrame = resolveTextureFrame(assetsById, wallAssetId);
        const world = gridToWorld(point, grid);
        nodes.push(
          scene.add
            .image(world.x, world.y, textureKey, fallbackFrame)
            .setOrigin(0)
            .setDisplaySize(grid.tileSize, grid.tileSize)
            .setDepth(5)
        );
        continue;
      }

      const rendererOptions = RpgMakerA4WallAutotileRenderer.optionsForAsset(asset);
      const rendererCacheKey = JSON.stringify([textureKey, rendererOptions]);
      const anchor: RoomWallFaceAnchor = {
        asset,
        assetId: wallAssetId,
        blockIndex: RpgMakerA4WallAutotileRenderer.blockIndexForAsset(asset),
        faceHeight: getRoomWallHeight(room, point, asset),
        point,
        renderer: getWallAutotileRenderer(textureKey, rendererOptions),
        rendererCacheKey,
        textureKey,
      };

      if (
        isRoomWallTopEdge(room, point) &&
        isVisibleRoomWallSide(room, point, 'north') &&
        !isRoomWallTileHidden(room, point, 'north')
      ) {
        const faceHeight = Math.min(2, Math.max(0, mapSize.height - point.y));

        if (faceHeight > 0) {
          faceAnchors.push({
            ...anchor,
            faceHeight,
            point,
          });
        }
      }
    }
  }

  // Pass 1: the north/top wall is rendered as a full 48x96 Section B strip.
  // This consumes the room's top perimeter row and the row immediately below
  // it. Section A is intentionally not stamped anywhere in this renderer.
  for (const anchor of faceAnchors) {
    const blitterLayers = getWallBlitterLayers(anchor.rendererCacheKey, anchor.renderer);
    const world = gridToWorld(anchor.point, grid);

    for (let faceIndex = 0; faceIndex < anchor.faceHeight; faceIndex += 1) {
      anchor.renderer.stampQuadrantsToBlitter(
        blitterLayers.faceLayer,
        resolveA4WallSolidFaceQuadrants(faceIndex),
        world.x - wallBounds.x,
        world.y - wallBounds.y + faceIndex * grid.tileSize,
        anchor.blockIndex
      );
    }
  }

  const borderStrips = renderRoomWallBorderStrips(scene, room, grid);
  if (borderStrips) {
    nodes.push(borderStrips);
  }

  return nodes;
}

function renderRoomWallBorderStrips(
  scene: Phaser.Scene,
  room: ObservatoryRoom,
  grid: ObservatoryGridConfig
) {
  const graphics = scene.add.graphics().setDepth(roomWallBorderStripDepth);
  let hasStrips = false;

  for (let y = room.bounds.y; y < room.bounds.y + room.bounds.height; y += 1) {
    for (let x = room.bounds.x; x < room.bounds.x + room.bounds.width; x += 1) {
      const point = { x, y };

      if (!isVisibleRoomWallCell(room, point)) {
        continue;
      }

      drawRoomWallBorderStripCell(graphics, room, point, grid, 1);
      hasStrips = true;
    }
  }

  if (!hasStrips) {
    graphics.destroy();
    return null;
  }

  return graphics;
}

function renderRoomWallBorderStripPreview(
  scene: Phaser.Scene,
  room: ObservatoryRoom,
  point: { x: number; y: number },
  grid: ObservatoryGridConfig,
  side?: ObservatoryRoomWallSide
) {
  const graphics = scene.add.graphics().setDepth(39.65);
  drawRoomWallBorderStripCell(graphics, room, point, grid, 0.72, side ? [side] : undefined);
  return graphics;
}

function drawRoomWallBorderStripCell(
  graphics: Phaser.GameObjects.Graphics,
  room: ObservatoryRoom,
  point: { x: number; y: number },
  grid: ObservatoryGridConfig,
  alpha: number,
  sides?: ObservatoryRoomWallSide[]
) {
  const world = gridToWorld(point, grid);
  const tileSize = grid.tileSize;
  const targetSides =
    sides ??
    getRoomPerimeterSides(room, point).filter((side) => isVisibleRoomWallSide(room, point, side));

  if (targetSides.includes('north')) {
    graphics.fillStyle(roomWallStripColor, alpha);
    graphics.fillRect(world.x, world.y, tileSize, roomWallStripSize);
  }

  if (targetSides.includes('east')) {
    const stripX = world.x + tileSize - roomWallStripSize;
    graphics.fillStyle(roomWallStripColor, alpha);
    graphics.fillRect(stripX, world.y, roomWallStripSize, tileSize);
  }

  if (targetSides.includes('west')) {
    graphics.fillStyle(roomWallStripColor, alpha);
    graphics.fillRect(world.x, world.y, roomWallStripSize, tileSize);
  }

  if (targetSides.includes('south')) {
    const stripY = world.y + tileSize - roomWallStripSize;
    graphics.fillStyle(roomWallStripColor, alpha);
    graphics.fillRect(world.x, stripY, tileSize, roomWallStripSize);
  }
}

function resolveRoomWallEditTargets(
  room: ObservatoryRoom,
  point: { x: number; y: number }
): RoomWallEditTarget[] {
  const targets = getRoomPerimeterSides(room, point).map((side) => ({
    point,
    side,
  }));
  const topWallPoint = { x: point.x, y: room.bounds.y };

  if (point.y === room.bounds.y + 1 && isVisibleRoomWallSide(room, topWallPoint, 'north')) {
    targets.push({ point: topWallPoint, side: 'north' });
  }

  const deduped = new Map<string, RoomWallEditTarget>();
  for (const target of targets) {
    deduped.set(`${target.point.x}:${target.point.y}:${target.side}`, target);
  }

  return [...deduped.values()];
}

function resolveWallEditTargetZone(
  room: ObservatoryRoom,
  displayPoint: { x: number; y: number },
  target: RoomWallEditTarget,
  grid: ObservatoryGridConfig
) {
  const world = gridToWorld(displayPoint, grid);
  const tileSize = grid.tileSize;
  const halfTile = tileSize / 2;
  const isGeneratedTopFaceCell =
    target.point.x !== displayPoint.x || target.point.y !== displayPoint.y;

  if (isGeneratedTopFaceCell) {
    return {
      height: tileSize,
      width: tileSize,
      x: world.x,
      y: world.y,
    };
  }

  if (target.side === 'north') {
    return {
      height: halfTile,
      width: tileSize,
      x: world.x,
      y: world.y,
    };
  }

  if (target.side === 'south') {
    return {
      height: halfTile,
      width: tileSize,
      x: world.x,
      y: world.y + halfTile,
    };
  }

  const sides = getRoomPerimeterSides(room, target.point);
  const trimTop = sides.includes('north') ? halfTile : 0;
  const trimBottom = sides.includes('south') ? halfTile : 0;
  const height = Math.max(1, tileSize - trimTop - trimBottom);

  return {
    height,
    width: halfTile,
    x: target.side === 'east' ? world.x + halfTile : world.x,
    y: world.y + trimTop,
  };
}

function renderRoomWallDoors(
  scene: Phaser.Scene,
  room: ObservatoryRoom,
  grid: ObservatoryGridConfig
): Phaser.GameObjects.GameObject[] {
  if (!room.wallDoors || room.wallDoors.length === 0) {
    return [];
  }

  const graphics = scene.add.graphics().setDepth(6);
  for (const door of room.wallDoors) {
    if (!pointInRoom(door, room)) {
      continue;
    }

    const world = gridToWorld(door, grid);
    drawDoorGlyph(graphics, room, door, world.x, world.y, grid.tileSize, 0x7c3aed);
  }

  return [graphics];
}

function renderWallEditPreviewCell(
  scene: Phaser.Scene,
  room: ObservatoryRoom,
  point: ObservatoryWallEditPoint,
  grid: ObservatoryGridConfig,
  assetsById: Map<string, ObservatoryAssetDefinition>,
  wallAssetId: string
) {
  const asset = assetsById.get(wallAssetId);
  const textureKey = resolveTextureKey(scene, wallAssetId);
  const fallbackFrame = resolveTextureFrame(assetsById, wallAssetId);
  const world = gridToWorld(point, grid);
  const nodes: Phaser.GameObjects.GameObject[] = [];

  if (!textureKey) {
    return nodes;
  }

  if (
    asset?.autotile?.kind === 'rpgmaker-a4-wall' &&
    textureKey !== OBSERVATORY_FALLBACK_TEXTURE_KEY
  ) {
    if (point.wallSide === 'north' && isRoomWallTopEdge(room, point)) {
      const renderer = new RpgMakerA4WallAutotileRenderer(
        scene,
        textureKey,
        RpgMakerA4WallAutotileRenderer.optionsForAsset(asset)
      );
      const blockIndex = RpgMakerA4WallAutotileRenderer.blockIndexForAsset(asset);
      const renderTexture = scene.add
        .renderTexture(world.x, world.y, grid.tileSize, grid.tileSize * 2)
        .setOrigin(0)
        .setDepth(39.5)
        .setAlpha(0.72);

      for (let faceIndex = 0; faceIndex < 2; faceIndex += 1) {
        renderer.stampQuadrants(
          renderTexture,
          resolveA4WallSolidFaceQuadrants(faceIndex),
          0,
          faceIndex * grid.tileSize,
          blockIndex,
          grid.tileSize
        );
      }

      (renderTexture as { render?: () => void }).render?.();
      nodes.push(renderTexture);
    }

    nodes.push(renderRoomWallBorderStripPreview(scene, room, point, grid, point.wallSide));
    return nodes;
  }

  nodes.push(
    scene.add
      .image(world.x, world.y, textureKey, fallbackFrame)
      .setOrigin(0)
      .setDisplaySize(grid.tileSize, grid.tileSize)
      .setDepth(39.5)
      .setAlpha(0.72)
  );
  return nodes;
}

function renderFloorEditPreviewCell(
  scene: Phaser.Scene,
  _map: ObservatoryMap,
  room: ObservatoryRoom,
  point: { x: number; y: number },
  grid: ObservatoryGridConfig,
  assetsById: Map<string, ObservatoryAssetDefinition>,
  floorAssetId: string
) {
  const asset = assetsById.get(floorAssetId);
  const textureKey = resolveTextureKey(scene, floorAssetId);
  const fallbackFrame = resolveTextureFrame(assetsById, floorAssetId);
  const world = gridToWorld(point, grid);
  const nodes: Phaser.GameObjects.GameObject[] = [];

  if (!textureKey) {
    return nodes;
  }

  const frame = resolveObservatoryFloorAutotileFrame(asset, room, point, fallbackFrame);
  nodes.push(
    scene.add
      .image(world.x, world.y, textureKey, frame)
      .setOrigin(0)
      .setDisplaySize(grid.tileSize, grid.tileSize)
      .setDepth(39.5)
      .setAlpha(0.72)
  );

  return nodes;
}

function renderRoomLabel(scene: Phaser.Scene, room: ObservatoryRoom, grid: ObservatoryGridConfig) {
  const bounds = gridRectToWorldRect(room.bounds, grid);
  const labelY = room.bounds.y > 0 ? Math.max(8, bounds.y - 22) : bounds.y + 10;
  return scene.add
    .text(bounds.x + 10, labelY, room.name, {
      backgroundColor: '#0f172a',
      color: '#ecfeff',
      fontFamily: 'monospace',
      fontSize: '12px',
      padding: { x: 6, y: 4 },
    })
    .setDepth(20);
}

function renderRoomHighlight(
  scene: Phaser.Scene,
  room: ObservatoryRoom,
  grid: ObservatoryGridConfig
) {
  const bounds = gridRectToWorldRect(room.bounds, grid);
  if (room.recess) {
    const vertices = roomOutline(room).map(([x, y]) => ({
      x: x * grid.tileSize,
      y: y * grid.tileSize,
    }));
    return scene.add
      .polygon(bounds.x, bounds.y, vertices, 0x38bdf8, 0)
      .setOrigin(0)
      .setDepth(13)
      .setVisible(false);
  }
  return scene.add
    .rectangle(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
      bounds.width - 10,
      bounds.height - 10,
      0x38bdf8,
      0
    )
    .setDepth(13)
    .setVisible(false);
}

function addRoomHitArea(
  scene: Phaser.Scene,
  room: ObservatoryRoom,
  grid: ObservatoryGridConfig,
  onSelect: () => void
) {
  const bounds = gridRectToWorldRect(room.bounds, grid);
  const hit = scene.add
    .zone(bounds.x, bounds.y, bounds.width, bounds.height)
    .setOrigin(0)
    .setDepth(30)
    .on('pointerdown', onSelect);
  // Pointer coordinates on a zone are relative to its own origin.
  if (!room.recess) return hit.setInteractive();
  return hit.setInteractive(bounds, (_shape: unknown, x: number, y: number) =>
    pointInRoom(worldToGrid({ x: x + bounds.x, y: y + bounds.y }, grid), room)
  );
}

function renderObject(
  scene: Phaser.Scene,
  object: ObservatoryObject,
  grid: ObservatoryGridConfig,
  assetsById: Map<string, ObservatoryAssetDefinition>,
  onSelect: () => void,
  staffed: boolean
): RenderedObjectHandle {
  const asset = assetsById.get(object.assetId);
  const bounds = objectBoundsToWorldRect(object, grid, asset);
  const hitBounds = objectCollisionBoundsToWorldRect(object, grid, asset);
  // Older layouts gave the front-facing chair the same depth as its rear
  // counterpart. Keep the cushion behind the occupant even for those saves.
  const depth =
    isObservatorySeat(object) && asset?.tags?.includes('south-facing')
      ? Math.min(17, object.render?.depth ?? 17)
      : (object.render?.depth ?? 18);
  const textureKey = resolveTextureKey(scene, object.assetId);
  const anchor = asset?.anchor ?? { x: 0, y: 0 };
  const x = bounds.x + bounds.width * anchor.x;
  const y = bounds.y + bounds.height * anchor.y;
  const nodes: Phaser.GameObjects.GameObject[] = [];

  if (asset?.animation) {
    nodes.push(
      scene.add
        .sprite(x, y, textureKey, asset.frame ?? 0)
        .setOrigin(anchor.x, anchor.y)
        .setDisplaySize(bounds.width, bounds.height)
        .setDepth(depth)
        .play(asset.animation.key)
    );
  } else {
    nodes.push(
      ...renderStaticObjectImages(scene, textureKey, asset, bounds, anchor, depth, {
        hasExplicitSize: object.render?.sizePx !== undefined,
        sourceCrop: object.render?.sourceCrop,
      })
    );
  }

  if (object.render?.quarterTurns) {
    // Rotate all sprite fragments around the cropped artwork, including tiled assets.
    const cx = hitBounds.x + hitBounds.width / 2;
    const cy = hitBounds.y + hitBounds.height / 2;
    for (const node of nodes) {
      const image = node as Phaser.GameObjects.Image;
      for (let turn = 0; turn < object.render.quarterTurns; turn++) {
        image.setPosition(cx - (image.y - cy), cy + (image.x - cx));
      }
      image.setAngle(object.render.quarterTurns * 90);
    }
  }
  const hitZone = scene.add
    .zone(hitBounds.x, hitBounds.y, hitBounds.width, hitBounds.height)
    .setOrigin(0)
    .setInteractive()
    // A rug must not intercept selection of the furniture arranged on it.
    .setDepth(asset?.tags?.includes('floor-covering') ? depth : 35)
    .on('pointerdown', onSelect);

  const chair = isObservatorySeat(object) ? (nodes[0] as Phaser.GameObjects.Image) : undefined;
  const emptyY = chair?.y ?? 0;
  nodes.push(hitZone);
  if (!chair) return { hitZone, nodes, object };
  // Reuse the seated idle pose without creating a second person in chat,
  // work queues or seat assignments. An actual occupant takes precedence.
  const greeter = staffed && renderReceptionist(scene, object, grid, assetsById, depth);
  if (greeter) nodes.push(greeter);
  return {
    hitZone,
    nodes,
    object,
    setSeatShift(shiftY, animate) {
      if (greeter) greeter.setVisible(shiftY === 0);
      scene.tweens.killTweensOf(chair);
      const y = emptyY + shiftY;
      if (animate && y !== chair.y) {
        scene.tweens.add({ targets: chair, y, duration: 180, ease: 'Sine.easeOut' });
      } else chair.setY(y);
    },
  };
}

function renderReceptionist(
  scene: Phaser.Scene,
  chair: ObservatoryObject,
  grid: ObservatoryGridConfig,
  assets: Map<string, ObservatoryAssetDefinition>,
  depth: number
) {
  const { point, offsetPx } = observatorySeatContact(chair, assets, grid.tileSize);
  const center = gridToWorldCenter(point, grid);
  const pose = officeSeatPose('down', grid.tileSize);
  const width = grid.tileSize * pose.scale;
  const sprite = scene.add
    .sprite(
      center.x + offsetPx.x,
      center.y + offsetPx.y + pose.spriteY,
      receptionistAsset,
      resolveAgentInitialFrame(assets.get(receptionistAsset))
    )
    .setOrigin(0.5, 1)
    .setDisplaySize(width, width * 2)
    .setDepth(depth + 0.5);
  // The counter masks the lower body. The chair stays in its resting position.
  const idle = createObservatoryCharacterActionAnimationKey(receptionistAsset, 'idle', 'down');
  if (scene.anims.exists(idle)) sprite.play(idle);
  return sprite;
}

function renderStaticObjectImages(
  scene: Phaser.Scene,
  textureKey: string,
  asset: ObservatoryAssetDefinition | undefined,
  bounds: { height: number; width: number; x: number; y: number },
  anchor: { x: number; y: number },
  depth: number,
  renderOptions: {
    hasExplicitSize?: boolean;
    sourceCrop?: { height: number; width: number; x: number; y: number };
  } = {}
): Phaser.GameObjects.Image[] {
  const sourceCrop = renderOptions.sourceCrop;

  if (sourceCrop) {
    return [
      scene.add
        .image(bounds.x + bounds.width * anchor.x, bounds.y + bounds.height * anchor.y, textureKey)
        .setOrigin(anchor.x, anchor.y)
        .setCrop(sourceCrop.x, sourceCrop.y, sourceCrop.width, sourceCrop.height)
        .setDisplaySize(bounds.width, bounds.height)
        .setDepth(depth),
    ];
  }

  const frameWidth = asset?.source.frameWidth;
  const frameHeight = asset?.source.frameHeight;
  const sourceWidth = getTextureSourceWidth(scene, textureKey);
  const columns = frameWidth && sourceWidth ? Math.floor(sourceWidth / frameWidth) : 0;
  const objectColumns =
    frameWidth && asset?.width ? Math.max(1, Math.round(asset.width / frameWidth)) : 1;
  const objectRows =
    frameHeight && asset?.height ? Math.max(1, Math.round(asset.height / frameHeight)) : 1;
  const canCompose = Boolean(
    asset?.source.kind === 'spritesheet' &&
    asset.tags?.includes('compose-adjacent') &&
    asset.frame !== undefined &&
    columns > 0 &&
    objectColumns * objectRows > 1 &&
    anchor.x === 0 &&
    anchor.y === 0
  );

  if (!canCompose) {
    const displaySize =
      asset?.source.kind === 'image' &&
      !renderOptions.hasExplicitSize &&
      asset.width !== undefined &&
      asset.height !== undefined
        ? { height: asset.height, width: asset.width }
        : { height: bounds.height, width: bounds.width };

    return [
      scene.add
        .image(
          bounds.x + bounds.width * anchor.x,
          bounds.y + bounds.height * anchor.y,
          textureKey,
          asset?.frame
        )
        .setOrigin(anchor.x, anchor.y)
        .setDisplaySize(displaySize.width, displaySize.height)
        .setDepth(depth),
    ];
  }

  const cellWidth = bounds.width / objectColumns;
  const cellHeight = bounds.height / objectRows;
  const nodes: Phaser.GameObjects.Image[] = [];

  for (let row = 0; row < objectRows; row += 1) {
    for (let column = 0; column < objectColumns; column += 1) {
      nodes.push(
        scene.add
          .image(
            bounds.x + column * cellWidth,
            bounds.y + row * cellHeight,
            textureKey,
            asset!.frame! + row * columns + column
          )
          .setOrigin(0)
          .setDisplaySize(cellWidth, cellHeight)
          .setDepth(depth)
      );
    }
  }

  return nodes;
}

function isVisibleRoomWallCell(room: ObservatoryRoom, point: { x: number; y: number }) {
  return getRoomPerimeterSides(room, point).some((side) =>
    isVisibleRoomWallSide(room, point, side)
  );
}

function isVisibleRoomWallSide(
  room: ObservatoryRoom,
  point: { x: number; y: number },
  side: ObservatoryRoomWallSide
) {
  if (!getRoomPerimeterSides(room, point).includes(side)) {
    return false;
  }

  return !isRoomWallSideOpen(room, point, side);
}

function isRoomWallTileHidden(
  room: ObservatoryRoom,
  point: { x: number; y: number },
  side: ObservatoryRoomWallSide
) {
  return (room.wallTileOpenings ?? []).some(
    (opening) => opening.point.x === point.x && opening.point.y === point.y && opening.side === side
  );
}

function resolveMapSizeFromRooms(rooms: ObservatoryRoom[]) {
  return rooms.reduce(
    (size, room) => ({
      height: Math.max(size.height, room.bounds.y + room.bounds.height),
      width: Math.max(size.width, room.bounds.x + room.bounds.width),
    }),
    { height: 0, width: 0 }
  );
}

function isRoomWallTopEdge(room: ObservatoryRoom, point: { x: number; y: number }) {
  return point.y === room.bounds.y;
}

function getRoomWallAssetId(room: ObservatoryRoom, point: { x: number; y: number }) {
  const override = room.wallAssetOverrides?.find(
    (candidate) => candidate.point.x === point.x && candidate.point.y === point.y
  );
  return override?.assetId ?? room.wallAssetId;
}

function getRoomWallHeight(
  room: ObservatoryRoom,
  point: { x: number; y: number },
  asset: ObservatoryAssetDefinition | undefined
) {
  const override = room.wallAssetOverrides?.find(
    (candidate) => candidate.point.x === point.x && candidate.point.y === point.y
  );
  return Math.max(
    1,
    Math.floor(override?.height ?? room.wallHeight ?? getDefaultA4WallHeightForAsset(asset))
  );
}

function getDefaultA4WallHeightForAsset(asset: ObservatoryAssetDefinition | undefined) {
  if (asset?.autotile?.kind !== 'rpgmaker-a4-wall') {
    return 1;
  }

  return RpgMakerA4WallAutotileRenderer.blockIndexForAsset(asset) ===
    RPG_MAKER_A4_WALL_BRICK_BLOCK_INDEX
    ? 2
    : 1;
}

function getRoomFloorAssetId(
  map: ObservatoryMap,
  room: ObservatoryRoom,
  point: { x: number; y: number }
) {
  const override = room.floorAssetOverrides?.find(
    (candidate) => candidate.point.x === point.x && candidate.point.y === point.y
  );
  return override?.assetId ?? room.floorAssetId ?? map.defaultFloorAssetId;
}

function drawDoorGlyph(
  graphics: Phaser.GameObjects.Graphics,
  room: ObservatoryRoom,
  point: { x: number; y: number },
  worldX: number,
  worldY: number,
  tileSize: number,
  color: number
) {
  const kind = resolveWallDoorOrientation(room, point);
  const thickness = Math.max(10, Math.floor(tileSize * 0.2));
  const span = Math.max(20, Math.floor(tileSize * 0.62));
  const x =
    kind === 'horizontal' ? worldX + (tileSize - span) / 2 : worldX + (tileSize - thickness) / 2;
  const y =
    kind === 'horizontal' ? worldY + (tileSize - thickness) / 2 : worldY + (tileSize - span) / 2;
  const width = kind === 'horizontal' ? span : thickness;
  const height = kind === 'horizontal' ? thickness : span;

  graphics.fillStyle(0xffffff, 0.92);
  graphics.lineStyle(2, color, 0.98);
  graphics.fillRoundedRect(x, y, width, height, 6);
  graphics.strokeRoundedRect(x, y, width, height, 6);
}

function resolveWallDoorOrientation(room: ObservatoryRoom, point: { x: number; y: number }) {
  const side = doorSide(room, point);
  return side === 'east' || side === 'west' ? 'vertical' : 'horizontal';
}

function getTextureSourceWidth(scene: Phaser.Scene, textureKey: string) {
  const sourceImage = scene.textures.get(textureKey)?.getSourceImage() as
    | { width?: number }
    | undefined;
  return sourceImage?.width;
}

function renderAgent(
  scene: Phaser.Scene,
  agent: ObservatoryAgent,
  grid: ObservatoryGridConfig,
  assetsById: Map<string, ObservatoryAssetDefinition>,
  onSelect: () => void
): RenderedAgentHandle {
  const center = gridToWorldCenter(agent.position, grid);
  const textureKey = resolveTextureKey(scene, agent.assetId);
  const asset = assetsById.get(agent.assetId);
  const badgeTint = agentStatusTint[agent.status];

  const sprite = scene.add
    .sprite(center.x, center.y, textureKey, resolveAgentInitialFrame(asset))
    .setOrigin(0.5, 1)
    .setDisplaySize(grid.tileSize * 0.92, grid.tileSize * 1.84)
    .setDepth(28);

  const badge = scene.add
    .circle(center.x + 10, center.y - 12, 5, badgeTint, 1)
    .setStrokeStyle(1, 0x0f172a, 0.9)
    .setDepth(32)
    .setVisible(false);

  // A fitted dashboard floor is often drawn at less than half the builder scale.
  const nameplate = agent.runtime?.showNameplate;
  const label = scene.add
    .text(center.x, center.y + 18, nameplate && agent.name.length > 14 ? agent.name.slice(0, 13) + '…' : agent.name, {
      color: '#ecfeff',
      fontFamily: nameplate ? 'Arial, sans-serif' : 'monospace',
      fontSize: nameplate ? '19px' : '10px',
      ...(nameplate ? {
        backgroundColor: '#13253e',
        fontStyle: 'bold',
        padding: { x: 7, y: 4 },
      } : {}),
    })
    .setOrigin(0.5, 0)
    .setDepth(32);

  const hitZone = scene.add
    .zone(
      center.x - getAgentHitZoneWidth(grid) / 2,
      center.y - getAgentHitZoneHeight(grid) / 2,
      getAgentHitZoneWidth(grid),
      getAgentHitZoneHeight(grid)
    )
    .setOrigin(0)
    .setInteractive()
    .setDepth(45)
    .on('pointerdown', onSelect);

  const handle: RenderedAgentHandle = {
    agent: { ...agent, position: { ...agent.position } },
    center,
    asset,
    badge,
    hitZone,
    label,
    sprite,
  };

  applyAgentStatusVisuals(handle, agent.status);
  placeAgentHandleAtCenter(handle, center);
  playAgentAction(handle, actionForStatus(agent.status), 'down');

  return handle;
}

function playAgentAction(
  handle: RenderedAgentHandle,
  action: ObservatoryCharacterActionName,
  direction?: ObservatoryCharacterDirection
) {
  if (handle.seat) {
    direction = handle.seat.direction;
    action = direction === 'left' || direction === 'right' ? 'sit' : 'idle';
  }
  const directionToUse = resolveAvailableActionDirection(handle.asset, action, direction);
  const animationKey = createObservatoryCharacterActionAnimationKey(
    handle.agent.assetId,
    action,
    directionToUse
  );
  const actionDefinition = findCharacterActionDefinition(handle.asset, action, directionToUse);

  if (!actionDefinition) {
    return;
  }

  if (handle.currentAction === action && handle.currentDirection === directionToUse) {
    return;
  }

  if (!handle.sprite.scene.anims.exists(animationKey)) {
    handle.sprite.setFrame(actionDefinition.loopStartFrame ?? actionDefinition.startFrame);
    handle.currentAction = action;
    handle.currentDirection = directionToUse;
    return;
  }

  handle.sprite.play(animationKey);
  handle.currentAction = action;
  handle.currentDirection = directionToUse;
}

function resolveAgentInitialFrame(asset: ObservatoryAssetDefinition | undefined) {
  return findCharacterActionDefinition(asset, 'face', 'down')?.startFrame ?? asset?.frame ?? 0;
}

function findCharacterActionDefinition(
  asset: ObservatoryAssetDefinition | undefined,
  action: ObservatoryCharacterActionName,
  direction: ObservatoryCharacterDirection | undefined
): ObservatoryCharacterActionDefinition | undefined {
  return asset?.characterActions?.find(
    (candidate) => candidate.action === action && candidate.direction === direction
  );
}

function resolveAvailableActionDirection(
  asset: ObservatoryAssetDefinition | undefined,
  action: ObservatoryCharacterActionName,
  direction: ObservatoryCharacterDirection | undefined
) {
  const availableActions =
    asset?.characterActions?.filter((candidate) => candidate.action === action) ?? [];

  if (availableActions.some((candidate) => candidate.direction === direction)) {
    return direction;
  }

  if (availableActions.some((candidate) => candidate.direction === 'down')) {
    return 'down';
  }

  return availableActions[0]?.direction;
}

function actionForStatus(status: ObservatoryAgentStatus): ObservatoryCharacterActionName {
  if (status === 'working') {
    return 'phone';
  }

  if (status === 'blocked') {
    return 'reading';
  }

  if (status === 'error') {
    return 'hurt';
  }

  return 'idle';
}

function applyAgentStatusVisuals(handle: RenderedAgentHandle, status: ObservatoryAgentStatus) {
  const statusLabelColor: Record<ObservatoryAgentStatus, string> = {
    blocked: '#fdba74',
    complete: '#86efac',
    error: '#fca5a5',
    idle: '#cbd5e1',
    working: '#7dd3fc',
  };

  handle.sprite.clearTint().setAlpha(1);
  handle.label.setColor(statusLabelColor[status]);
  if (handle.agent.runtime?.showNameplate) {
    handle.label.setBackgroundColor(status === 'blocked' ? '#733a0f' : status === 'working' ? '#075443' : '#13253e');
    handle.label.setColor('#ffffff');
  }
}

function showAgentSpeechBubble(
  scene: Phaser.Scene,
  handle: RenderedAgentHandle,
  message: string,
  speechKey?: string,
  durationMs = 7_500,
  tone: ObservatoryAgentVisualState['speechTone'] = 'chat'
) {
  if (!isSceneWritable(scene)) {
    return;
  }

  if (speechKey && handle.speechKey === speechKey) {
    return;
  }

  const center = handle.sprite;
  const speechText = message.length > 80 ? `${message.slice(0, 79)}…` : message;
  const speechStyle = resolveSpeechBubbleStyle(tone);
  handle.speechKey = speechKey;
  handle.nameplateSettled = false;

  if (handle.speechBubble) {
    handle.speechBubble.destroy();
  }

  handle.speechTimer?.remove(false);

  handle.speechBubble = scene.add
    .text(center.x, center.y - handle.sprite.displayHeight - 10, speechText, {
      backgroundColor: speechStyle.backgroundColor,
      color: speechStyle.color,
      fixedWidth: handle.liveIntent ? 0 : 172,
      fontFamily: 'monospace',
      fontSize: handle.liveIntent ? '13px' : '10px',
      padding: { x: 6, y: 5 },
      wordWrap: { width: 160 },
    })
    .setOrigin(0.5, 1)
    .setDepth(55);

  handle.speechTimer = scene.time.delayedCall(durationMs, () => {
    handle.nameplateSettled = false;
    handle.speechBubble?.destroy();
    handle.speechBubble = undefined;
    handle.speechTimer = undefined;
  });
}

function resolveSpeechBubbleStyle(tone: ObservatoryAgentVisualState['speechTone'] = 'chat') {
  const styles: Record<
    NonNullable<ObservatoryAgentVisualState['speechTone']>,
    { backgroundColor: string; color: string }
  > = {
    chat: { backgroundColor: '#f8fafc', color: '#0f172a' },
    computer: { backgroundColor: '#ecfeff', color: '#155e75' },
    pantry: { backgroundColor: '#fff7ed', color: '#7c2d12' },
    planning: { backgroundColor: '#fefce8', color: '#713f12' },
    runtime: { backgroundColor: '#eff6ff', color: '#1e3a8a' },
    storage: { backgroundColor: '#f5f3ff', color: '#4c1d95' },
  };

  return styles[tone ?? 'chat'];
}

function showAgentTaskOutcomeEffect(
  scene: Phaser.Scene,
  handle: RenderedAgentHandle,
  grid: ObservatoryGridConfig,
  outcome: 'complete' | 'error'
) {
  const center = gridToWorldCenter(handle.agent.position, grid);
  if (outcome === 'complete' && handle.liveIntent) {
    const check = scene.add.graphics().setDepth(58).setScale(grid.tileSize / 48)
      .setPosition(handle.sprite.x, handle.sprite.y - handle.sprite.displayHeight);
    check.fillStyle(0x20434e).fillRect(-12, -11, 24, 20);
    check.fillStyle(0x79efc2);
    for (const [x, y] of [[-8, -2], [-5, 1], [-2, -2], [1, -5], [4, -8]])
      check.fillRect(x, y, 4, 4);
    check.fillStyle(0xffd072).fillRect(-18, -6, 4, 4).fillRect(15, -10, 4, 4);
    // A handoff can finish on the walk home. Keep the check with its owner.
    const rise = { offset: 0 };
    scene.tweens.add({
      targets: rise,
      offset: grid.tileSize * 0.42,
      duration: 1050,
      ease: 'Sine.easeOut',
      onUpdate: () => {
        if (!handle.sprite.scene) return check.destroy();
        check.setPosition(handle.sprite.x, handle.sprite.y - handle.sprite.displayHeight - rise.offset);
      },
      onComplete: () => check.destroy(),
    });
    return;
  }
  const color = outcome === 'complete' ? 0x22c55e : 0xef4444;
  const ring = scene.add
    .circle(center.x, center.y, grid.tileSize * 0.6, color, 0.16)
    .setStrokeStyle(3, color, 0.95)
    .setDepth(54);

  scene.tweens.add({
    alpha: 0,
    duration: 700,
    ease: 'Sine.easeOut',
    onComplete: () => ring.destroy(),
    scale: 1.7,
    targets: ring,
  });
}

function showAgentStatusTransitionEffect(
  scene: Phaser.Scene,
  handle: RenderedAgentHandle,
  grid: ObservatoryGridConfig,
  status: ObservatoryAgentStatus,
  attention?: ObservatoryAgentVisualState['attention']
) {
  if (status === 'idle' || status === 'working') {
    return;
  }

  const center = gridToWorldCenter(handle.agent.position, grid);
  const color = agentStatusTint[status];
  const label = status === 'blocked'
    ? attention === 'approval' ? 'APPROVAL' : 'WAITING'
    : status === 'complete' ? 'DONE' : 'ERROR';
  const ring = scene.add
    .circle(center.x, center.y, grid.tileSize * 0.52, color, 0.12)
    .setStrokeStyle(2, color, 0.9)
    .setDepth(54);
  const text = scene.add
    .text(center.x, center.y - 42, label, {
      backgroundColor: '#0f172a',
      color: '#f8fafc',
      fontFamily: 'monospace',
      fontSize: '9px',
      padding: { x: 5, y: 3 },
    })
    .setOrigin(0.5, 1)
    .setDepth(57);

  scene.tweens.add({
    alpha: 0,
    duration: 900,
    ease: 'Sine.easeOut',
    onComplete: () => {
      ring.destroy();
      text.destroy();
    },
    scale: 1.8,
    targets: ring,
  });
  scene.tweens.add({
    alpha: 0,
    duration: 900,
    ease: 'Sine.easeOut',
    y: text.y - 10,
    targets: text,
  });
}

function placeAgentHandleAtCenter(handle: RenderedAgentHandle, center: { x: number; y: number }) {
  // Preserve the unshifted foot contact for routing, occupancy and departure.
  // The visual pose can overlap a table without putting the agent inside it.
  handle.center = center;
  const footY = center.y;
  const seat = handle.seat;
  const spriteY = footY + (seat ? seat.pose.spriteY + seat.shiftY : 0);
  const depth = seat?.depth ?? 28 + footY / 100000;
  handle.sprite.setPosition(center.x + (seat ? seat.pose.spriteX + seat.shiftX : 0), spriteY).setDepth(depth);
  handle.badge.setPosition(center.x + 10, spriteY - handle.sprite.displayHeight + 12);
  const labelY = footY + (handle.seat?.labelOffset ?? 0);
  handle.label.setPosition(handle.sprite.x, labelY + 4);
  handle.nameplateSettled = false;
  handle.hitZone.setPosition(
    handle.sprite.x - handle.hitZone.width / 2,
    seat
      ? spriteY - handle.sprite.displayHeight * seat.pose.visibleFraction
      : center.y - handle.hitZone.height / 2
  );
  handle.progressBackground?.setPosition(center.x, labelY + 21);
  handle.progressFill?.setPosition(center.x - 18, labelY + 21);
  handle.progressLabel?.setPosition(center.x, labelY + 26);
  handle.speechBubble?.setPosition(handle.sprite.x, spriteY - handle.sprite.displayHeight - 10);
  handle.attentionSprite?.setPosition(center.x + 18, spriteY - handle.sprite.displayHeight + 2);
}

function getAgentHitZoneWidth(grid: ObservatoryGridConfig) {
  return grid.tileSize * 1.35;
}

function getAgentHitZoneHeight(grid: ObservatoryGridConfig) {
  return grid.tileSize * 2.35;
}

function getAgentHitZoneBounds(handle: RenderedAgentHandle) {
  return {
    height: handle.hitZone.height,
    width: handle.hitZone.width,
    x: handle.hitZone.x,
    y: handle.hitZone.y,
  };
}

function getAgentHandleCenter(handle: RenderedAgentHandle) {
  return { ...handle.center };
}

function updateAgentAttention(
  scene: Phaser.Scene,
  handle: RenderedAgentHandle,
  attention: ObservatoryAgentVisualState['attention']
) {
  if (!attention) {
    handle.attentionSprite?.setVisible(false);
    handle.attention = undefined;
    return;
  }

  // Attention updates can arrive mid-step or while seated off-center. Snapping
  // the whole handle back to the grid here moves agents off their chairs.
  const center = handle.sprite;

  if (!handle.attentionSprite) {
    handle.attentionSprite = scene.add
      .sprite(center.x + 18, center.y - handle.sprite.displayHeight + 2, 'decor:thinking-emote', 0)
      .setDisplaySize(24, 24)
      .setDepth(56);
  }

  handle.attention = attention;
  handle.attentionSprite.clearTint().setVisible(true);

  const animationKey = attentionEmoteAnimationKeys[attention];
  if (handle.liveIntent?.visit?.reducedMotion) {
    handle.attentionSprite.stop().setFrame(0);
    return;
  }
  if (scene.anims.exists(animationKey)) {
    handle.attentionSprite.play(animationKey, true);
  } else {
    handle.attentionSprite.setFrame(0);
  }
}

function updateAgentTaskProgress(
  scene: Phaser.Scene,
  handle: RenderedAgentHandle,
  progress: number | undefined,
  taskTitle: string | undefined,
  status: ObservatoryAgentStatus | undefined
) {
  if (progress === undefined && !taskTitle) {
    return;
  }

  const center = getAgentHandleCenter(handle);
  center.y += handle.seat?.labelOffset ?? 0;
  const safeProgress = Math.max(0, Math.min(1, progress ?? 0));
  const fillColor = status === 'complete' ? 0x22c55e : status === 'error' ? 0xef4444 : 0x38bdf8;

  if (!handle.progressBackground) {
    handle.progressBackground = scene.add
      .rectangle(center.x, center.y + 21, 40, 5, 0x0f172a, 0.9)
      .setStrokeStyle(1, 0xe2e8f0, 0.55)
      .setDepth(33);
  }

  if (!handle.progressFill) {
    handle.progressFill = scene.add
      .rectangle(center.x - 18, center.y + 21, 1, 3, fillColor, 1)
      .setOrigin(0, 0.5)
      .setDepth(34);
  }

  if (!handle.progressLabel) {
    handle.progressLabel = scene.add
      .text(center.x, center.y + 26, '', {
        color: '#e0f2fe',
        fontFamily: 'monospace',
        fontSize: '9px',
      })
      .setOrigin(0.5, 0)
      .setDepth(34);
  }

  handle.progressFill.setFillStyle(fillColor, 1).setDisplaySize(Math.max(1, 36 * safeProgress), 3);
  handle.progressLabel.setText(`${taskTitle ?? 'Task'} ${Math.round(safeProgress * 100)}%`);
}

function objectBoundsToWorldRect(
  object: ObservatoryObject,
  grid: ObservatoryGridConfig,
  asset?: ObservatoryAssetDefinition
) {
  const baseBounds = objectIntrinsicBoundsToWorldRect(object, grid, asset);

  return {
    height: object.render?.sizePx?.height ?? baseBounds.height,
    width: object.render?.sizePx?.width ?? baseBounds.width,
    x: baseBounds.x + (object.render?.offsetPx?.x ?? 0),
    y: baseBounds.y + (object.render?.offsetPx?.y ?? 0),
  };
}

function objectIntrinsicBoundsToWorldRect(
  object: ObservatoryObject,
  grid: ObservatoryGridConfig,
  asset?: ObservatoryAssetDefinition
) {
  const intrinsicWidth = asset?.width ?? asset?.source.frameWidth ?? 48;
  const intrinsicHeight = asset?.height ?? asset?.source.frameHeight ?? 48;

  return gridRectToWorldRect(
    {
      x: object.position.x,
      y: object.position.y,
      width: object.size?.width ?? Math.max(1, Math.ceil(intrinsicWidth / grid.tileSize)),
      height: object.size?.height ?? Math.max(1, Math.ceil(intrinsicHeight / grid.tileSize)),
    },
    grid
  );
}

function objectCollisionBoundsToWorldRect(
  object: ObservatoryObject,
  grid: ObservatoryGridConfig,
  asset?: ObservatoryAssetDefinition
) {
  if (object.render?.quarterTurns) return observatoryObjectVisibleBounds(object, asset, grid.tileSize);
  if (isObservatorySeat(object)) {
    const bounds = observatoryObjectVisibleBounds(object, asset, grid.tileSize);
    return { ...bounds, height: Math.max(1, bounds.height - (object.render?.seatInsetPx ?? 0)) };
  }
  const sourceCrop = object.render?.sourceCrop ?? asset?.sourceCrop;

  if (sourceCrop) {
    return sourceCropToWorldRect(object, grid, sourceCrop, asset);
  }

  const collision = asset?.collision;
  const width = collision?.width ?? object.size?.width ?? 1;
  const height = collision?.height ?? object.size?.height ?? 1;
  const x = object.position.x + (collision?.offsetX ?? 0);
  const y = object.position.y + (collision?.offsetY ?? 0);
  const renderOffsetX = object.render?.offsetPx?.x ?? 0;
  const renderOffsetY = object.render?.offsetPx?.y ?? 0;
  const bounds = gridRectToWorldRect({ height, width, x, y }, grid);

  return {
    ...bounds,
    x: bounds.x + renderOffsetX,
    y: bounds.y + renderOffsetY,
  };
}

function sourceCropToWorldRect(
  object: ObservatoryObject,
  grid: ObservatoryGridConfig,
  sourceCrop: { height: number; width: number; x: number; y: number },
  asset?: ObservatoryAssetDefinition
) {
  const sourceWidth = Math.max(
    1,
    asset?.width ?? asset?.source.frameWidth ?? sourceCrop.x + sourceCrop.width
  );
  const sourceHeight = Math.max(
    1,
    asset?.height ?? asset?.source.frameHeight ?? sourceCrop.y + sourceCrop.height
  );
  const intrinsicBounds = objectIntrinsicBoundsToWorldRect(object, grid, asset);
  const renderWidth = object.render?.sizePx?.width ?? intrinsicBounds.width;
  const renderHeight = object.render?.sizePx?.height ?? intrinsicBounds.height;
  const scaleX = renderWidth / sourceWidth;
  const scaleY = renderHeight / sourceHeight;

  return {
    height: sourceCrop.height * scaleY,
    width: sourceCrop.width * scaleX,
    x: intrinsicBounds.x + (object.render?.offsetPx?.x ?? 0) + sourceCrop.x * scaleX,
    y: intrinsicBounds.y + (object.render?.offsetPx?.y ?? 0) + sourceCrop.y * scaleY,
  };
}

function drawObjectCollisionTileGrid(
  graphics: Phaser.GameObjects.Graphics,
  bounds: { height: number; width: number; x: number; y: number },
  grid: ObservatoryGridConfig
) {
  if (bounds.width <= grid.tileSize && bounds.height <= grid.tileSize) {
    return;
  }

  graphics.lineStyle(1, 0xfffbeb, 0.45);

  for (let x = bounds.x + grid.tileSize; x < bounds.x + bounds.width; x += grid.tileSize) {
    graphics.lineBetween(x, bounds.y + 2, x, bounds.y + bounds.height - 2);
  }

  for (let y = bounds.y + grid.tileSize; y < bounds.y + bounds.height; y += grid.tileSize) {
    graphics.lineBetween(bounds.x + 2, y, bounds.x + bounds.width - 2, y);
  }
}

function renderDebugGrid(scene: Phaser.Scene, map: ObservatoryMap, grid: ObservatoryGridConfig) {
  const graphics = scene.add.graphics().setDepth(15);
  const width = map.size.width * grid.tileSize;
  const height = map.size.height * grid.tileSize;

  graphics.lineStyle(1, 0x94a3b8, 0.16);

  for (let x = 0; x <= width; x += grid.tileSize) {
    graphics.lineBetween(x, 0, x, height);
  }

  for (let y = 0; y <= height; y += grid.tileSize) {
    graphics.lineBetween(0, y, width, y);
  }
}

function resolveTextureKey(scene: Phaser.Scene, assetId?: string) {
  if (assetId && scene.textures.exists(assetId)) {
    return assetId;
  }

  return OBSERVATORY_FALLBACK_TEXTURE_KEY;
}

function resolveTextureFrame(
  assetsById: Map<string, ObservatoryAssetDefinition>,
  assetId?: string
) {
  return assetId ? assetsById.get(assetId)?.frame : undefined;
}

function isSceneWritable(scene: Phaser.Scene) {
  return Boolean(scene.sys?.displayList && scene.sys?.updateList);
}

function canMoveAgentToGrid(
  map: ObservatoryMap,
  point: { x: number; y: number },
  assetsById: Map<string, ObservatoryAssetDefinition>
) {
  return isObservatoryGridWalkable(map, point, assetsById);
}
