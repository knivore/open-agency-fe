import { observatoryObjectVisibleBounds } from '../engine/world/objectGeometry';
import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import { receptionistAsset, receptionSeat } from '../engine/assets/assetUsage';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { View } from '../engine/rendering/liveCameraGeometry';
import { executiveDeskId } from './stations';

export const titles = {
  directory: 'Office directory',
  phone: 'Main Agent',
  chat: 'Chat with the main agent',
  running: 'Running work',
  reviews: 'Needs attention',
  activity: 'Workflow activity',
  next: 'Up next',
  breaks: 'Breaks',
  runs: 'Runs',
  handoffs: 'Handoffs',
  browse: 'Browse office',
  agent: 'Agent details',
};
export type Display = keyof typeof titles;
type Anchor = {
  display: Display;
  x: number;
  y: number;
  objectId?: string;
  occupant?: string;
  receptionist?: ObservatoryAssetDefinition;
  fixture: { width: number; height: number; lampLeft?: boolean; nameplateOffset?: number };
};

// Dashboard roles belong to the published pieces, even after a room is rearranged.
const bindings: Record<string, Display> = {
  'object:level-1-executive-whiteboard': 'reviews',
  [executiveDeskId]: 'phone',
  'object:level-1-common-tasks': 'running',
  'object:level-1-lab-screens': 'activity',
  'object:level-1-lab-printer': 'runs',
  'object:level-1-common-printer': 'runs',
  'object:level-1-lounge-board': 'next',
  'object:level-1-pantry-coffee-loop': 'breaks',
  'object:level-2-medium-display': 'handoffs',
  'object:level-2-small-a-board': 'next',
  'object:level-2-war-phone': 'phone',
  'object:level-2-war-board': 'reviews',
  'object:level-2-war-screens': 'running',
  'object:level-2-war-telemetry': 'activity',
  'object:level-2-war-room-printer': 'runs',
  'object:level-2-pantry-coffee': 'breaks',
  'object:level-2-medium-notice': 'directory',
};
export function displayAnchors(
  floor: Pick<ObservatoryMap, 'size' | 'objects'>,
  assets: ReadonlyMap<string, ObservatoryAssetDefinition>,
  tileSize: number,
  deskOwners?: ReadonlyMap<string, string>,
  lamps: readonly { parent?: string; x: number }[] = [],
  mainId?: string
) {
  const anchors: Anchor[] = [];
  const bulbX = new Map(lamps.map((lamp) => [lamp.parent, lamp.x]));
  // Follow the same chair as Phaser. Older offices without a receptionist
  // can still use their original notice, and the upstairs sign stays put.
  const greeter = receptionSeat(floor);
  const directory = greeter?.id ?? 'object:level-1-reception-visitor-notice';
  for (const object of floor.objects) {
    // The desk always opens Main Agent controls. A different person pinned
    // here keeps their own chat shortcut on the chair, clear of the desk.
    let occupant = object.id === executiveDeskId ? undefined : deskOwners?.get(object.id);
    if (
      object.runtime?.role === 'workstation-seat' &&
      object.runtime.targetObjectId === executiveDeskId
    ) {
      const owner = deskOwners?.get(executiveDeskId);
      if (owner !== mainId) occupant = owner;
    }
    const display = occupant ? 'chat' : object.id === directory ? 'directory' : bindings[object.id];
    if (!display) continue;
    // Furniture can sit above its walkable tile. Use the renderer's visible
    // crop so the pointer, touch target and keyboard focus share the sprite.
    const box = observatoryObjectVisibleBounds(
      object,
      assets.get(object.assetId),
      tileSize
    );
    let { width, height } = box;
    let nameplateOffset: number | undefined;
    if (object === greeter) {
      // Exclude the casters tucked under the counter from the portrait's hit area.
      height -= object.render?.seatInsetPx ?? 0;
      const counter = floor.objects.find((o) => o.id === object.runtime?.targetObjectId);
      // Seated agents get a Phaser label 4px below their desk. Only supply
      // our own when the greeter has the counter to herself.
      if (counter && !deskOwners?.has(counter.id)) {
        const surface = observatoryObjectVisibleBounds(counter, assets.get(counter.assetId), tileSize);
        nameplateOffset = (surface.y + surface.height + 4 - (box.y + height)) / tileSize;
      }
    }
    let x = box.x + width / 2,
      y = box.y + height / 2;
    if (display === 'breaks' && object.assetId === 'decor:pantry-kitchenette') {
      // Only the left appliance of the 144 x 96 kitchenette brews coffee.
      // Its centre is (24,25.5). The builder rotates about the image centre.
      const turns = object.render?.quarterTurns ?? 0;
      const w = turns % 2 ? height : width,
        h = turns % 2 ? width : height;
      let dx = -w / 3,
        dy = (-22.5 * h) / 96;
      for (let i = 0; i < turns; i++) [dx, dy] = [-dy, dx];
      x += dx;
      y += dy;
      width = turns % 2 ? (33 * h) / 96 : (30 * w) / 144;
      height = turns % 2 ? (30 * w) / 144 : (33 * h) / 96;
    }
    anchors.push({
      display,
      objectId: object.id,
      receptionist: object === greeter ? assets.get(receptionistAsset) : undefined,
      occupant,
      x: x / tileSize,
      y: y / tileSize,
      fixture: {
        width: width / tileSize,
        height: height / tileSize,
        nameplateOffset,
        // Keep the shortcut opposite the rendered bulb, including on rotated desks.
        ...((bulbX.get(object.id) ?? Infinity) < x / tileSize && { lampLeft: true }),
      },
    });
  }
  // Custom and themed floors can omit any station. Their directory is an
  // ephemeral entrance sign, never a mutation of the map or its walkable grid.
  if (!anchors.some((a) => a.display === 'directory'))
    anchors.push({
      display: 'directory',
      fixture: { width: 1.35, height: 1.1 },
      x: floor.size.width / 2,
      y: floor.size.height - 1.4,
    });
  return anchors.map(({ x, y, ...anchor }) => ({
    ...anchor,
    x: Math.min(floor.size.width - 0.5, Math.max(0.5, x)),
    y: Math.min(floor.size.height - 0.5, Math.max(0.5, y)),
  }));
}

export function onScreen(point: Pick<Anchor, 'x' | 'y'>, view: View) {
  return {
    left: (0.5 + (point.x - view.x) / view.width) * 100,
    top: (0.5 + (point.y - view.y) / view.height) * 100,
  };
}

export type BoardSide = 'left' | 'right' | 'above' | 'below';
// Keep the enlarged surface in the opposite half from the open detail sheet.
// Pick the side once so it doesn't flip midway through a camera transition.
export function readBoard(
  anchor: Anchor,
  floor: ObservatoryMap['size'],
  view: View
) {
  const portrait = view.height >= view.width;
  const side: BoardSide = portrait
    ? anchor.y < floor.height / 2
      ? 'below'
      : 'above'
    : anchor.x < floor.width / 2
      ? 'right'
      : 'left';
  const zoom = Math.min(
    5,
    Math.max(
      view.zoom,
      ((portrait ? 0.52 : 0.3) * view.width * view.zoom) / anchor.fixture.width
    )
  );
  const scale = view.zoom / zoom;
  const x =
    anchor.x +
    (side === 'right' ? 1 : side === 'left' ? -1 : 0) *
      0.23 *
      view.width *
      scale;
  const y =
    anchor.y +
    (side === 'below' ? 1 : side === 'above' ? -1 : 0) *
      0.22 *
      view.height *
      scale;
  return { side, pose: { x, y, zoom } };
}
