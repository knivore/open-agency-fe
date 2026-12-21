import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import type { ObservatoryMap } from '../world/layoutTypes';
import {
  pickObservatoryRoomRoamPoint,
  resolveObservatoryObjectInteraction,
  type ObservatoryObjectInteraction,
} from './agentBehaviorTargets';

export interface OfficeWalkthroughProgress {
  status: 'walking' | 'interacting' | 'complete' | 'stopped' | 'blocked';
  completed: number;
  total: number;
  label: string;
  agentId: string;
  point?: { x: number; y: number };
}
interface OfficeWalkthroughStop {
  roomId: string;
  objectId?: string;
  label: string;
}

const walkthroughFixtures = new Map([
  ['planning-surface', 'meeting table'],
  ['break-table', 'break table'],
  ['pantry-counter', 'coffee counter'],
  ['visitor-desk', 'visitor sign-in'],
  ['server-rack', 'server rack'],
  ['repair-bench', 'repair bench'],
  ['presentation', 'presentation display'],
  ['project-board', 'project board'],
]);

export function createOfficeWalkthroughStops(map: ObservatoryMap) {
  return map.rooms.flatMap<OfficeWalkthroughStop>((room) => {
    let station = 0;
    const stops = map.objects.flatMap((object) => {
      if (object.roomId !== room.id) return [];
      const role = object.runtime?.role ?? '';
      const fixture =
        role === 'workstation' ? `workstation ${++station}` : walkthroughFixtures.get(role);
      return fixture
        ? [{ roomId: room.id, objectId: object.id, label: `${room.name} · ${fixture}` }]
        : [];
    });
    // Corridors still get a waypoint even when they contain only floor markings.
    return stops.length ? stops : [{ roomId: room.id, objectId: undefined, label: room.name }];
  });
}

export function resolveOfficeWalkthroughStop(
  map: ObservatoryMap,
  stop: OfficeWalkthroughStop,
  from: { x: number; y: number },
  assets: Map<string, ObservatoryAssetDefinition>,
  tileSize: number,
  occupiedPoints: Array<{ x: number; y: number }> = [],
  occupiedFootPositions: Array<{ x: number; y: number }> = []
): ObservatoryObjectInteraction | null {
  const object = map.objects.find((candidate) => candidate.id === stop.objectId);
  if (object)
    return resolveObservatoryObjectInteraction(map, object, {
      assetsById: assets,
      fromPoint: from,
      tileSize,
      occupiedPoints,
      occupiedFootPositions,
    });
  const room = map.rooms.find((candidate) => candidate.id === stop.roomId);
  const point =
    room &&
    pickObservatoryRoomRoamPoint(map, room, {
      assetsById: assets,
      fromPoint: from,
      seed: stop.roomId,
      occupiedPoints,
      occupiedFootPositions,
      tileSize,
    });
  return point
    ? {
        point,
        direction: 'down' as const,
        action: 'idle' as const,
        offsetPx: { x: 0, y: 0 },
        objectId: '',
      }
    : null;
}
