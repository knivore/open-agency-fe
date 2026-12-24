import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import {
  isObservatorySeat,
  objectCollisionGridRect,
  observatorySeatContact,
} from '../rendering/agentBehaviorTargets';
import { pointInGridRect, type ObservatoryGridPoint as Point } from './grid';
import type {
  ObservatoryMap,
  ObservatoryObject,
  ObservatoryRoomWallSide as Side,
} from './layoutTypes';
import { observatoryObjectVisibleBounds } from './objectGeometry';
import { getRoomPerimeterSides, isRoomWallSideOpen } from './roomWalls';

import { pointInRoom } from './roomShape';

type Assets = Map<string, ObservatoryAssetDefinition>;
const opposite = { north: 'south', south: 'north', east: 'west', west: 'east' } as const;

// Use the same footprint for a prospective cut and for each tile of a joined door.
export function doorLane(map: ObservatoryMap, roomId: string, point: Point, side: Side) {
  const dx = Number(side === 'east') - Number(side === 'west');
  const dy = Number(side === 'south') - Number(side === 'north');
  const step = (distance: number) => ({ x: point.x + distance * dx, y: point.y + distance * dy });
  const landing = step(1);
  const neighbor = map.rooms.find((room) => pointInRoom(landing, room));
  const facing = opposite[side];
  const hasWall = neighbor && getRoomPerimeterSides(neighbor, landing).includes(facing);
  const obstruction = !neighbor
    ? 'No adjoining room or corridor here.'
    : hasWall && !isRoomWallSideOpen(neighbor, landing, facing)
      ? 'Open the ' + facing + ' wall of ' + neighbor.name + '.'
      : null;
  // A north wall also owns the tile below the edge. Keep the first
  // standing tile clear beyond the rendered wall on either side.
  const owner = map.rooms.find((room) => room.id === roomId);
  const passage = [step(0), landing];
  // Narrow halls may end before a full wall face. Do not reserve tiles
  // belonging to a third room across the corridor.
  if (owner && pointInRoom(step(-1), owner)) passage.push(step(-1));
  if (side === 'north' && owner && pointInRoom(step(-2), owner)) passage.push(step(-2));
  if (neighbor && hasWall) {
    if (pointInRoom(step(2), neighbor)) passage.push(step(2));
    if (facing === 'north' && pointInRoom(step(3), neighbor)) passage.push(step(3));
  }

  return { point, landing, neighbor, facing, hasWall, passage, obstruction };
}

type Lane = ReturnType<typeof doorLane>;

function blocksLane(lane: Lane, object: ObservatoryObject, assets: Assets, tile: number) {
  if (object.blocksMovement) {
    const box = objectCollisionGridRect(object, assets);
    if (lane.passage.some((p) => pointInGridRect(p, box))) return true;
  }
  if (isObservatorySeat(object)) {
    const seat = observatorySeatContact(object, assets, tile).point;
    if (lane.passage.some((p) => p.x === seat.x && p.y === seat.y)) return true;
  }
  // A cropped or rotated cabinet may cover the landing even though its
  // collision tile is elsewhere. Flat floor art is safe.
  if (
    (object.render?.depth ?? 3) <= 2 ||
    ['rug', 'floor-covering'].includes(object.runtime?.role ?? '')
  )
    return false;
  const visible = observatoryObjectVisibleBounds(object, assets.get(object.assetId), tile);
  return (
    visible.height > tile &&
    lane.passage.some((p) =>
      pointInGridRect({ x: (p.x + 0.5) * tile, y: (p.y + 0.5) * tile }, visible)
    )
  );
}

export function doorLaneIssue(
  lane: Lane,
  objects: ObservatoryObject[],
  assets: Assets,
  tile: number
) {
  if (lane.obstruction) return lane.obstruction;
  const blocker = objects.find((object) => blocksLane(lane, object, assets, tile));
  return blocker ? 'Blocked by ' + (assets.get(blocker.assetId)?.label ?? blocker.id) + '.' : null;
}
