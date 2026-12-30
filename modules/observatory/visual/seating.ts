import type Phaser from 'phaser';
import { isObservatorySeat } from '../engine/rendering/agentBehaviorTargets';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { bounds } from './furniture';
import { invisible } from './visibility.mjs';

type Engine = typeof Phaser;

// Empty and occupied chairs are different poses. Compare against the occupied
// scene minus one layer, keeping the pulled-in chair at exactly the same depth.
export async function checkSeats(
  game: Phaser.Game,
  engine: Engine,
  scene: Phaser.Scene,
  map: ObservatoryMap,
  tile: number
) {
  const canvas = game.canvas;
  const frame = () =>
    new Uint32Array(
      canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.buffer
    );
  const original = frame();
  const missing: string[] = [];
  const nodes = scene.children.list.filter(
    (node): node is Phaser.GameObjects.Sprite | Phaser.GameObjects.Image =>
      node instanceof engine.GameObjects.Sprite || node instanceof engine.GameObjects.Image
  );
  for (const people of [true, false]) {
    const seats = map.objects.filter(isObservatorySeat);
    const keys = new Set(people ? map.agents.map((a) => a.assetId) : seats.map((s) => s.assetId));
    const layer = nodes.filter((n) => n.visible && keys.has(n.texture.key));
    const regions = seats.map((seat) => {
      const b = bounds(seat, tile);
      return {
        id: seat.id,
        x: b.x,
        y: b.y - (people ? tile : tile / 3),
        width: b.width,
        height: b.height + tile * (people ? 1 : 2 / 3),
      };
    });
    for (const item of layer) item.setVisible(false);
    await new Promise<void>((done) => game.events.once('postrender', () => done()));
    const ids = invisible(original, frame(), canvas.width, regions);
    for (const id of ids) missing.push((people ? 'Agent' : 'Chair') + ' hidden at ' + id);
    for (const item of layer) item.setVisible(true);
  }
  return missing;
}
