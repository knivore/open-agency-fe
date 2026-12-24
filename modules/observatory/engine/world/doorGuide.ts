import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import { isObservatoryGridWalkable } from '../rendering/agentBehaviorTargets';
import { doorLane, doorLaneIssue } from './doorClearance';
import type { ObservatoryGridPoint as Point } from './grid';
import type { ObservatoryMap, ObservatoryRoomWallSide as Side } from './layoutTypes';
import { applyRoomWallCellKind } from './layoutEditing';
import { getRoomPerimeterSides, getRoomWallCellKind } from './roomWalls';

export interface DoorTarget {
  roomId: string;
  point: Point;
  side: Side;
}

export interface DoorwayPlan extends DoorTarget {
  map: ObservatoryMap;
  proposed: ObservatoryMap | null;
  from: string;
  to?: string;
  existing: boolean;
  issue: string | null;
  entrance: Point;
  landing: Point;
  facing: Side;
  openOpposite: boolean;
}

/** A normal click on an existing panel still removes it. Layout checks
 * explicitly request repair, so they can never toggle a valid panel off. */
export function planDoorway(
  map: ObservatoryMap,
  target: DoorTarget,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number,
  repair = false
): DoorwayPlan | null {
  const { roomId, side, point } = target;
  const room = map.rooms.find((r) => r.id === roomId);
  if (!room || !getRoomPerimeterSides(room, point).includes(side)) return null;
  const existing = getRoomWallCellKind(room, { ...point, wallSide: side }) === 'door';
  if (existing !== repair) return null;
  const first = doorLane(map, roomId, point, side);
  const { neighbor, facing } = first;
  const plan: DoorwayPlan = {
    ...target,
    map,
    proposed: null,
    from: room.name,
    to: neighbor?.name,
    existing,
    issue: first.obstruction,
    entrance: point,
    landing: first.landing,
    facing,
    openOpposite: !!first.obstruction,
  };
  if (!neighbor || !first.hasWall || neighbor === room) {
    plan.issue = 'No adjoining room or corridor here.';
    return plan;
  }
  const straight = (lane: typeof first) => {
    const sides = getRoomPerimeterSides(room, lane.point);
    return (
      lane.neighbor === neighbor &&
      lane.hasWall &&
      sides.length === 1 &&
      sides[0] === side &&
      getRoomPerimeterSides(neighbor, lane.landing).length === 1
    );
  };
  if (!straight(first)) {
    plan.issue = 'Choose a straight section of wall away from the corner.';
    return plan;
  }

  const candidate = (lane: typeof first, relocate: boolean) => {
    // Never remove another panel, change furniture or paint over an existing opening.
    const source = structuredClone(room);
    const other = structuredClone(neighbor);
    if (relocate && existing) applyRoomWallCellKind(source, { ...point, wallSide: side }, 'wall');
    if (!existing || relocate)
      applyRoomWallCellKind(source, { ...lane.point, wallSide: side }, 'door');
    if (lane.obstruction)
      applyRoomWallCellKind(other, { ...lane.landing, wallSide: facing }, 'opening');
    const proposed = {
      ...map,
      rooms: map.rooms.map((r) => (r === room ? source : r === neighbor ? other : r)),
    };
    const updated = doorLane(proposed, roomId, lane.point, side);
    // Side openings on the second row can look walkable to the transition
    // rule even though they lead straight through the north wall artwork.
    const behindWall =
      (side === 'east' || side === 'west') &&
      [source, other].some((r) => r.bounds.height > 3 && lane.point.y < r.bounds.y + 2);
    const issue =
      doorLaneIssue(updated, map.objects, assets, tile) ??
      (behindWall ? 'Choose a row below the north wall.' : null) ??
      (updated.passage.every((p) => isObservatoryGridWalkable(proposed, p, assets))
        ? null
        : 'The approach is not walkable.');
    return {
      ...plan,
      proposed: issue ? null : proposed,
      issue,
      entrance: lane.point,
      landing: lane.landing,
      openOpposite: !!lane.obstruction,
    };
  };
  const direct = candidate(first, false);
  if (!direct.issue) return first.obstruction ? direct : null;
  if (existing && !first.obstruction) return direct;

  // Search along this contiguous shared edge only. Stop each direction at
  // a corner, a recess or a different neighbour, even if the wall resumes.
  const horizontal = side === 'north' || side === 'south';
  const directions = new Set([-1, 1]);
  for (
    let distance = 1;
    directions.size && distance < (horizontal ? room.bounds.width : room.bounds.height);
    distance++
  ) {
    for (const dir of directions) {
      const shift = distance * dir;
      const next = { x: point.x + (horizontal ? shift : 0), y: point.y + (horizontal ? 0 : shift) };
      const lane = doorLane(map, roomId, next, side);
      if (!straight(lane)) {
        directions.delete(dir);
        continue;
      }
      if (
        getRoomWallCellKind(room, { ...next, wallSide: side }) !== 'wall' ||
        getRoomWallCellKind(neighbor, { ...lane.landing, wallSide: facing }) === 'door'
      )
        continue;
      const nearby = candidate(lane, true);
      if (nearby.proposed) return { ...nearby, issue: direct.issue };
    }
  }
  return direct;
}
