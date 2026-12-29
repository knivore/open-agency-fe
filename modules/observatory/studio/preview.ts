import type { AssetIndex } from '../engine/world/setupCapture';
import type { ObservatoryObject as Piece } from '../engine/world/layoutTypes';
import type { Stop } from './inspect';
import { officeSeatPose } from '../engine/rendering/seatPose';

export function preview(
  objects: Piece[],
  assets: AssetIndex,
  tile: number,
  stop: Stop | undefined,
  ms: number
) {
  const parts: Piece[] = [],
    frames = new Map<string, number>();
  const frame = (a: { startFrame: number; endFrame: number; frameRate?: number }) =>
    a.startFrame + (Math.floor((ms * (a.frameRate ?? 6)) / 1000) % (a.endFrame - a.startFrame + 1));
  for (const part of objects) {
    const asset = assets.get(part.assetId);
    if (!asset) continue;

    if (asset.animation) frames.set(part.id, frame(asset.animation));
    parts.push(part);
  }
  const slot = stop?.slot,
    actor = assets.get('human:atlas');
  if (slot && actor) {
    const actions = actor.characterActions ?? [];
    const pose =
      actions.find((a) => a.direction === slot.direction && a.action === slot.action) ??
      actions.find((a) => a.action === 'idle' && a.direction === slot.direction);
    const id = 'preview:visitor';
    const foot = slot.cushionPx ?? {
      x: (slot.point.x + 0.5) * tile + slot.offsetPx.x,
      y: (slot.point.y + 0.5) * tile + slot.offsetPx.y,
    };
    const desk = objects.find((o) => o.id === slot.objectId);
    // Match the scene's foot anchor, moving chair and seated torso crop.
    const seating = slot.seatId ? officeSeatPose(slot.direction, tile) : undefined;
    const standalone = slot.seatId === slot.objectId;
    const above = seating && !standalone && slot.direction === 'down';
    const width = tile * (seating?.scale ?? 1);
    if (seating && standalone) {
      seating.travelY = 0;
      seating.visibleFraction = 0.9;
      seating.spriteY = slot.cushionPx ? 2 * width * (1 - seating.visibleFraction) : -tile / 8;
    }
    if (seating?.travelY) {
      const index = parts.findIndex((p) => p.id === slot.seatId);
      if (index >= 0) {
        const chair = parts[index],
          offset = chair.render?.offsetPx ?? { x: 0, y: 0 };
        parts[index] = {
          ...chair,
          render: { ...chair.render, offsetPx: { ...offset, y: offset.y + seating.travelY } },
        };
      }
    }
    parts.push({
      id,
      assetId: actor.id,
      position: { x: 0, y: 0 },
      roomId: stop.object.roomId,
      render: {
        depth: above ? (desk?.render?.depth ?? 18) - 0.5 : 28,
        sourceCrop: {
          x: 0,
          y: 0,
          width: actor.source.frameWidth ?? 48,
          height: (actor.source.frameHeight ?? 96) * (seating?.visibleFraction ?? 1),
        },
        sizePx: { width, height: 2 * width },
        offsetPx: {
          x: foot.x - width * 0.5 + (seating?.spriteX ?? 0),
          y: foot.y - 2 * width + (seating?.spriteY ?? 0) + (seating?.travelY ?? 0),
        },
      },
    });
    frames.set(id, pose ? frame(pose) : (actor.frame ?? 0));
  }
  return { parts, frames };
}
