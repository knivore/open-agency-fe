import type Phaser from 'phaser';
import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import { resolveObservatoryGridPath } from '../engine/rendering/agentBehaviorTargets';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { gridToWorldCenter } from '../engine/world/grid';
import { checkGesture, checkPose } from './journeyChecks';
import { itinerary, same, type Stop } from './itinerary';
import { actor, move, rehearse, strip, type Rehearsal } from './rehearsal';
import { invisible } from './visibility.mjs';

const assets = getOfficeAssets();
const stages = ['Approach', 'Contact', 'Settle', 'Action', 'Hold', 'Release'];
type Image = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
function seatImage(ctx: Rehearsal, id: string) {
  const seat = ctx.map.objects.find((o) => o.id === id)!;
  const { engine, scene, tile } = ctx;
  const nodes = scene.children.list.filter(
    (o): o is Image =>
      (o instanceof engine.GameObjects.Image || o instanceof engine.GameObjects.Sprite) &&
      o.texture.key === seat.assetId
  );
  const origin = {
    x: seat.position.x * tile + (seat.render?.offsetPx?.x ?? 0),
    y: seat.position.y * tile + (seat.render?.offsetPx?.y ?? 0),
  };
  const dist = (n: Image) =>
    Math.hypot(
      n.x - n.displayOriginX * n.scaleX - origin.x,
      n.y - n.displayOriginY * n.scaleY - origin.y
    );
  const node = nodes.sort((a, b) => dist(a) - dist(b))[0];
  if (!node || dist(node) > 1) throw Error('No chair sprite for ' + id);
  return node;
}

// Occupants may be behind the desk lip. Compare the actual composited pixels
// with just this sprite hidden so an adjacent chair cannot mask a missing pose.
function visible(ctx: Rehearsal, node: Image, label: string) {
  const { game, paint } = ctx;
  const rect = node.getBounds();
  const canvas = game.canvas.getContext('2d')!;
  const sample = () =>
    new Uint32Array(canvas.getImageData(rect.x, rect.y, rect.width, rect.height).data.buffer);
  const before = sample();
  node.setVisible(false);
  paint();
  const after = sample();
  node.setVisible(true);
  // Restore the composite before comparing the next layer. Otherwise the
  // reappearing occupant could mask a completely hidden chair.
  paint();
  const width = Math.trunc(rect.width),
    height = Math.trunc(rect.height);
  if (invisible(before, after, width, [{ x: 0, y: 0, width, height, id: label }]).length)
    throw Error('Hidden ' + label);
}

function approach(map: ObservatoryMap, tile: number, stop: Stop) {
  const p = stop.slot.point;
  // Use the last real stride from a nearby aisle, also for consecutive
  // different actions with one shared contact.
  const start = map.rooms
    .flatMap((r) => r.wallOpenings ?? r.wallDoors ?? [])
    .find((q) => !same(q, p));
  if (!start) throw Error('Missing entry for ' + stop.room);
  const path = resolveObservatoryGridPath(map, start, p, assets, [], tile);
  if (!path.length) throw Error('No path to ' + stop.room + ' ' + stop.label);
  return path.at(-2) ?? start;
}
export async function walkthrough(map: ObservatoryMap, tile: number) {
  const stops = itinerary(map, tile);
  const person = actor(approach(map, tile, stops[0]));
  const ctx = await rehearse(map, tile, [person]);
  const { office, walk, tick } = ctx;
  const image = strip(stops.length);
  const rows = [];
  const sprite = ctx.sprite(person);
  try {
    for (const [index, stop] of stops.entries()) {
      const { slot } = stop;
      const label = stop.room + ' · ' + stop.label;
      try {
        if (same(office.settledTile(person.id), slot.point))
          walk([move(person, approach(map, tile, stop))]);
        const chair = slot.seatId && !slot.cushionPx ? seatImage(ctx, slot.seatId) : undefined;
        const emptyY = chair?.y ?? 0;
        const center = gridToWorldCenter(slot.point, { tileSize: tile });
        const foot = { x: center.x + slot.offsetPx.x, y: center.y + slot.offsetPx.y };
        const focus = { x: foot.x, y: foot.y - tile * 0.92 };
        const take = (n: number) =>
          image.sample(
            ctx,
            focus,
            label + ' · ' + (n === 5 && index === stops.length - 1 ? 'Home' : stages[n])
          );
        const key = 'stop-' + index;
        const state = {
          ...move(person, slot.point),
          movementKey: key,
          targetObjectId: slot.propId ?? slot.objectId,
          visit: { interaction: slot, reducedMotion: false, purpose: 'visit' as const },
          action: slot.action,
          direction: slot.direction,
          speechMessage: slot.furniture?.label,
          speechKey: key,
        };
        const frames = new Set<string>();
        let sampled = false;
        const ticks = walk([state], ([p]) => {
          if (sprite.anims.currentAnim?.key.includes(':walk:')) {
            frames.add(sprite.frame.name);
            if (!sampled && Math.hypot(p.x - foot.x, p.y - foot.y) < tile * 1.1) {
              take(0);
              sampled = true;
            }
          }
        });
        if (!sampled || (ticks >= 7 && frames.size < 2))
          throw Error(
            'No animated walking approach ' + ticks + ' ticks ' + frames.size + ' frames'
          );
        if (!same(ctx.ground(person.id), foot)) throw Error('Off contact');
        office.applyAgentVisualStates([state]);
        take(1);
        const poses = new Set<string>();
        const animation = sprite.anims.currentAnim;
        if (!animation) throw Error('Missing animation');
        for (let k = 1; k <= 12; k++) {
          tick();
          poses.add(sprite.frame.name);
          if (k === 2) take(2);
          if (k === 6) take(3);
        }
        const [action, facing] = animation.key.split(':').slice(-2);
        checkGesture(action, slot.action, poses, animation.frames.length);
        if (slot.seatId && facing !== slot.direction)
          throw Error('Seat faces ' + facing + ' instead of ' + slot.direction);
        const travel = chair ? chair.y - emptyY : 0;
        if (chair && slot.seatId === slot.objectId) {
          if (travel !== 0 || !sprite.isCropped)
            throw Error('Freestanding chair moved or lost seated crop');
        } else if (chair) checkPose(slot.direction, travel, tile, sprite.isCropped);
        if (
          slot.cushionPx &&
          (Math.abs(sprite.x - slot.cushionPx.x) > 1 ||
            Math.abs(sprite.y - sprite.displayHeight * 0.1 - slot.cushionPx.y) > 1)
        )
          throw Error('Missed cushion');
        take(4);
        visible(ctx, sprite, 'agent');
        if (chair) visible(ctx, chair, 'chair');
        const next = stops[index + 1];
        const row = {
          label,
          home: !next,
          objectId: slot.objectId,
          seatId: slot.seatId,
          action: slot.furniture?.id,
          animation: animation.key,
          travel,
          frames: poses.size,
          ticks,
        };
        rows.push(row);
        if (!next) {
          tick(12);
          take(5);
          continue;
        }
        const path = resolveObservatoryGridPath(map, slot.point, next.slot.point, assets, [], tile);
        const exit = path[0] ?? approach(map, tile, stop);
        walk([move(person, exit)]);
        tick(16);
        if (sprite.isCropped || (chair && Math.abs(chair.y - emptyY) > 1))
          throw Error('Pose did not reset');
        take(5);
      } catch (e) {
        throw Error(label + ' ' + (slot.seatId ?? slot.objectId) + ' ' + String(e));
      }
    }
    return { ...image.finish(), rows, stages };
  } finally {
    ctx.close();
  }
}
