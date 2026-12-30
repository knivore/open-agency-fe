import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import {
  assetActions,
  furnitureActions,
  type FurnitureAction,
} from '../assets/furnitureInteractions';
import type { ObservatoryMap, ObservatoryObject } from '../world/layoutTypes';
import type { ObservatoryGridPoint, ObservatoryGridRect } from '../world/grid';
import { observatoryObjectVisibleBounds } from '../world/objectGeometry';
import type { ObservatoryObjectInteraction as Slot } from './agentBehaviorTargets';

type Option = { action: FurnitureAction; prop?: ObservatoryObject };
type Assets = Map<string, ObservatoryAssetDefinition>;

// A side sofa has a row per cushion instead of a column. Use the same
// aisle contacts for live visits, builder checks and furnishing proposals.
export function cushionApproaches(object: ObservatoryObject, action?: FurnitureAction) {
  const side = action?.facing === 'left' || action?.facing === 'right';
  const span = side ? object.size?.height : object.size?.width;
  if (!action?.anchor || !action.extraAnchors || (span ?? 1) < 2) return [undefined];
  return [action.anchor, ...action.extraAnchors].map((anchor) => ({
    ...anchor,
    accepts(point: ObservatoryGridPoint, bounds: ObservatoryGridRect) {
      if (!side) return point.x === bounds.x + Math.floor(anchor.x * bounds.width);
      const aisle = action.facing === 'left' ? bounds.x - 1 : bounds.x + bounds.width;
      return point.x === aisle && point.y === bounds.y + Math.floor(anchor.y * bounds.height);
    },
  }));
}

// Compile once per floor. A mug on a table borrows that table's approach and
// chairs. Assigning the table as someone's desk reserves the mug as well.
export function furnitureOnFloor(map: ObservatoryMap, assets: Assets) {
  const children = new Map<string, ObservatoryObject[]>();
  for (const o of map.objects) {
    const parent = o.runtime?.targetObjectId;
    if (!parent) continue;
    const list = children.get(parent) ?? [];
    list.push(o);
    children.set(parent, list);
  }
  function actions(o: ObservatoryObject) {
    const asset = assets.get(o.assetId);
    return asset
      ? assetActions(asset, o.runtime?.role)
      : furnitureActions(o.assetId, undefined, o.runtime?.role);
  }
  return (object: ObservatoryObject) => {
    const props: Option[] = [];
    for (const child of children.get(object.id) ?? []) {
      if (child.roomId !== object.roomId) continue;
      for (const action of actions(child)) {
        if (action.contact === 'prop') props.push({ action, prop: child });
      }
    }
    return [...props, ...actions(object).map((action): Option => ({ action }))];
  };
}

export function furnitureContact(
  slot: Slot,
  object: ObservatoryObject,
  option: Option,
  assets: Assets,
  tile: number,
  cushion?: { x: number; y: number }
): Slot | undefined {
  const { action: furniture, prop } = option;
  const contact = { ...slot, furniture, propId: prop?.id };
  // A linked tray belongs to the whole table, but only nearby seats can
  // reach it. Compare the torso and visible prop after all sub-tile nudges.
  if (prop && slot.seatId) {
    const bounds = observatoryObjectVisibleBounds(prop, assets.get(prop.assetId), tile);
    const dx = (slot.point.x + 0.5) * tile + slot.offsetPx.x - (bounds.x + bounds.width / 2);
    const dy = (slot.point.y + 0.1) * tile + slot.offsetPx.y - (bounds.y + bounds.height / 2);
    if (Math.abs(dx) > 1.65 * tile || Math.abs(dy) > tile) return;
  }
  // A seat has its own facing and pose. Only standing visitors play the full
  // body gesture. The effect on the prop is independent of the actor sheet.
  if (slot.seatId) return contact;
  if (furniture.contact !== 'cushion' || !furniture.anchor) {
    return { ...contact, action: furniture.animation };
  }
  const visible = observatoryObjectVisibleBounds(object, assets.get(object.assetId), tile);
  const direction = furniture.facing ?? 'down';
  return {
    ...contact,
    seatId: object.id,
    direction,
    action: direction === 'left' || direction === 'right' ? 'sit' : 'idle',
    // The solid sofa stays out of the navigation graph. Shift only the seated
    // sprite onto the visible cushion, even if the aisle is behind the sofa.
    cushionPx: {
      x: visible.x + visible.width * (cushion ?? furniture.anchor).x,
      y: visible.y + visible.height * (cushion ?? furniture.anchor).y,
    },
  };
}
