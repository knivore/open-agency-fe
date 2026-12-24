import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import type { ObservatoryGridPoint } from './grid';
import type { ObservatoryObject } from './layoutTypes';

const office = 'furniture:1-modern-office-singles-48x48:';

// These four files each combine the front and reverse view of an angled
// display. The export's bounding box includes the connecting cable and both
// views. Select the upper view for the palette and all new placements.
const stacked = new Map(
  [
    ['modern-office-multi-monitor-control-station', 'Graphite monitor angled right'],
    ['modern-office-multi-monitor-station-with-base', 'White monitor angled right'],
    ['operator-chair-with-monitor-left', 'Graphite monitor angled left'],
    ['operator-chair-with-monitor-right', 'White monitor angled left'],
  ].map(([key, label]) => [office + key, label] as const)
);

export function officeMonitorView(asset: ObservatoryAssetDefinition) {
  const label = stacked.get(asset.id);
  const crop = asset.sourceCrop;
  if (!label || !crop) return;
  return { label, crop: { ...crop, height: 45 } };
}

export const vendingMachineId = office + 'tall-network-server-rack';
// Contact points are measured from the visible back-left corner of the
// 96px desk. Standing and seated workstations share the same surface.
export const deskEquipment = {
  dual: [
    {
      name: 'dual-monitor-workstation-wide',
      x: 10,
      y: -18,
      scale: 0.79,
      crop: { x: 0, y: 54, width: 96, height: 69 },
    },
  ],
  laptop: [
    {
      name: 'tower-terminal-front',
      x: 31,
      y: -5,
      scale: 0.875,
      crop: { x: 6, y: 72, width: 39, height: 48 },
    },
  ],
  desktop: [
    {
      name: 'blue-screen-monitor-front',
      x: 28,
      y: -10,
      scale: 5 / 6,
      crop: { x: 0, y: 102, width: 48, height: 42 },
    },
    {
      name: 'low-keyboard-dark',
      x: 32,
      y: 27,
      scale: 2 / 3,
      crop: { x: 0, y: 123, width: 48, height: 15 },
    },
  ],
} as const;

export type DeskEquipment = keyof typeof deskEquipment;

export function standingDeskAsset(equipment: DeskEquipment, half: 'desk' | 'platform' = 'desk') {
  // The plain beige surface pairs with the drawer export. The other
  // beige platform is the patterned half of a different table.
  if (equipment === 'laptop' && half === 'platform')
    return office + 'modern-office-wide-beige-platform-with-drawer';
  const finish = equipment === 'laptop' ? 'beige' : equipment === 'desktop' ? 'white' : 'gray';
  return office + `modern-office-wide-${finish}-${half}-front`;
}

// The small prompt templates have only one usable row between walls. Use
// standing desks and reserve only their feet, leaving the centre aisle clear.
// All measurements are from the same 48px exports as the seated presets.
export function standingConsole(
  position: ObservatoryGridPoint,
  tile: number,
  id: string,
  roomId: string,
  equipment: DeskEquipment
) {
  const scale = tile / 48;
  const piece = (
    assetId: string,
    suffix: string,
    crop: { x: number; y: number; width: number; height: number },
    y: number,
    depth: number,
    factor = 1,
    x = 0
  ): ObservatoryObject => ({
    assetId,
    id: id + suffix,
    roomId,
    position: { ...position },
    blocksMovement: !suffix,
    size: { width: 2, height: 1 },
    render: {
      sourceCrop: crop,
      depth,
      sizePx: { width: 96 * factor * scale, height: 144 * factor * scale },
      offsetPx: { x: (x - crop.x * factor) * scale, y: (y - crop.y * factor) * scale },
    },
    runtime: suffix
      ? { ...(suffix === ':edge' && { role: 'surface-trim' }), targetObjectId: id }
      : { role: 'workstation' },
  });
  return [
    piece(standingDeskAsset(equipment), '', { x: 0, y: 48, width: 96, height: 57 }, -9, 18),
    piece(
      standingDeskAsset(equipment, 'platform'),
      ':edge',
      { x: 48, y: 48, width: 48, height: 57 },
      -9,
      18.01,
      1,
      48
    ),
    ...deskEquipment[equipment].map((item, index) =>
      piece(
        office + item.name,
        index ? ':keyboard' : ':screens',
        item.crop,
        item.y - 9,
        26,
        item.scale,
        item.x
      )
    ),
  ];
}
