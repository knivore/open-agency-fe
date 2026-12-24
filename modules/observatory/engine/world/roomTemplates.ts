import { standingConsole, standingDeskAsset, type DeskEquipment } from './officeDisplays';
import type {
  ObservatoryGridPoint,
  ObservatoryGridSize,
} from '@/modules/observatory/engine/world/grid';
import type {
  ObservatoryObject,
  ObservatoryRoomKind,
} from '@/modules/observatory/engine/world/layoutTypes';

export type ObservatoryRoomTemplateId =
  | 'engineering-pod'
  | 'research-room'
  | 'finance-room'
  | 'audit-workspace'
  | 'meeting-room'
  | 'ops-center'
  | 'approval-room';

export interface ObservatoryRoomTemplateObject {
  assetId: string;
  standingDesk?: DeskEquipment;
  blocksMovement?: boolean;
  offset: ObservatoryGridPoint;
  size?: ObservatoryGridSize;
}

export interface ObservatoryRoomTemplate {
  defaultName: string;
  id: ObservatoryRoomTemplateId;
  kind: ObservatoryRoomKind;
  label: string;
  objects: ObservatoryRoomTemplateObject[];
  size: ObservatoryGridSize;
  wallAssetId?: string;
}

export interface ObservatoryPlacedRoomTemplate {
  objectIds: string[];
  roomId: string;
}

export const observatoryRoomTemplates = [
  {
    defaultName: 'Engineering Pod',
    id: 'engineering-pod',
    kind: 'workspace',
    label: 'Engineering pod',
    objects: [workstation({ x: 1, y: 2 }), workstation({ x: 4, y: 2 }), screens({ x: 1, y: 0 })],
    size: { height: 4, width: 7 },
    wallAssetId: 'wall:office-partition',
  },
  {
    defaultName: 'Research Room',
    id: 'research-room',
    kind: 'workspace',
    label: 'Research room',
    objects: [
      screens({ x: 1, y: 0 }),
      screens({ x: 4, y: 0 }),
      workstation({ x: 4, y: 2 }, 'desktop'),
    ],
    size: { height: 4, width: 7 },
    wallAssetId: 'wall:office-partition',
  },
  {
    defaultName: 'Finance Room',
    id: 'finance-room',
    kind: 'workspace',
    label: 'Finance room',
    objects: [
      workstation({ x: 1, y: 2 }, 'desktop'),
      workstation({ x: 4, y: 2 }, 'laptop'),
      screens({ x: 4, y: 0 }),
    ],
    size: { height: 4, width: 7 },
    wallAssetId: 'wall:office-partition',
  },
  {
    defaultName: 'Audit Workspace',
    id: 'audit-workspace',
    kind: 'runtime',
    label: 'Audit workspace',
    objects: [
      server({ x: 1, y: 2 }),
      screens({ x: 4, y: 0 }),
      workstation({ x: 4, y: 2 }, 'desktop'),
    ],
    size: { height: 4, width: 7 },
    wallAssetId: 'wall:office-partition',
  },
  {
    defaultName: 'Meeting Room',
    id: 'meeting-room',
    kind: 'commons',
    label: 'Meeting room',
    objects: [
      workstation({ x: 1, y: 2 }, 'laptop'),
      workstation({ x: 4, y: 2 }, 'laptop'),
      screens({ x: 1, y: 0 }),
    ],
    size: { height: 4, width: 7 },
    wallAssetId: 'wall:office-partition',
  },
  {
    defaultName: 'Ops Center',
    id: 'ops-center',
    kind: 'runtime',
    label: 'Ops center',
    objects: [screens({ x: 1, y: 0 }), server({ x: 5, y: 2 }), workstation({ x: 1, y: 2 })],
    size: { height: 4, width: 7 },
    wallAssetId: 'wall:office-partition',
  },
  {
    defaultName: 'Approval Room',
    id: 'approval-room',
    kind: 'workspace',
    label: 'Approval room',
    objects: [
      screens({ x: 4, y: 0 }),
      workstation({ x: 4, y: 2 }, 'laptop'),
      coffee({ x: 1, y: 2 }),
    ],
    size: { height: 4, width: 7 },
    wallAssetId: 'wall:office-partition',
  },
] satisfies ObservatoryRoomTemplate[];

export function getObservatoryRoomTemplate(
  templateId: string
): ObservatoryRoomTemplate | undefined {
  return observatoryRoomTemplates.find((template) => template.id === templateId);
}

export function createObservatoryTemplateObject(
  _template: ObservatoryRoomTemplate,
  object: ObservatoryRoomTemplateObject,
  roomId: string,
  objectId: string,
  origin: ObservatoryGridPoint,
  tileSize = 48
): ObservatoryObject {
  return createTemplateAssembly(object, roomId, objectId, origin, tileSize)[0];
}

export function createTemplateAssembly(
  object: ObservatoryRoomTemplateObject,
  roomId: string,
  objectId: string,
  origin: ObservatoryGridPoint,
  tileSize: number
): ObservatoryObject[] {
  const position = { x: origin.x + object.offset.x, y: origin.y + object.offset.y };
  if (object.standingDesk)
    return standingConsole(position, tileSize, objectId, roomId, object.standingDesk);
  // The four-row templates reserve the back two rows for the wall. Size the
  // wall display above the standing equipment and align tall fixtures by foot.
  const wall = object.assetId === 'decor:runtime-screens';
  const server = object.assetId === 'decor:runtime-server';
  const height = wall ? 1.25 : server ? 2.7 : 2;
  return [
    {
      assetId: object.assetId,
      blocksMovement: object.blocksMovement ?? true,
      id: objectId,
      position,
      roomId,
      size: object.size,
      ...(wall || server || object.assetId === 'decor:coffee-loop'
        ? {
            render: {
              sizePx: {
                width: tileSize * (wall ? 5 / 3 : server ? 0.9 : 1),
                height: tileSize * height,
              },
              offsetPx: { x: wall ? tileSize / 6 : 0, y: tileSize * (wall ? 0.1 : 1 - height) },
              depth: wall ? 12 : 18,
            },
          }
        : {}),
    },
  ];
}

function workstation(
  offset: ObservatoryGridPoint,
  equipment: DeskEquipment = 'dual'
): ObservatoryRoomTemplateObject {
  return {
    assetId: standingDeskAsset(equipment),
    standingDesk: equipment,
    blocksMovement: true,
    offset,
    size: { height: 1, width: 2 },
  };
}

function screens(offset: ObservatoryGridPoint): ObservatoryRoomTemplateObject {
  return {
    assetId: 'decor:runtime-screens',
    blocksMovement: false,
    offset,
    size: { height: 1, width: 2 },
  };
}

function server(offset: ObservatoryGridPoint): ObservatoryRoomTemplateObject {
  return {
    assetId: 'decor:runtime-server',
    blocksMovement: true,
    offset,
    size: { height: 1, width: 1 },
  };
}

function coffee(offset: ObservatoryGridPoint): ObservatoryRoomTemplateObject {
  return {
    assetId: 'decor:coffee-loop',
    blocksMovement: true,
    offset,
    size: { height: 1, width: 1 },
  };
}
