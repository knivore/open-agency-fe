import type Phaser from 'phaser';
import type { FurnitureAction } from '../assets/furnitureInteractions';

// These small pixel effects are transient scene objects. Never alter the
// furniture texture, collision or saved layout while somebody is using it.
export function showFurnitureEffect(
  scene: Phaser.Scene,
  effect: NonNullable<FurnitureAction['effect']>,
  bounds: { x: number; y: number; width: number; height: number },
  tile: number
) {
  const scale = tile / 48;
  const lights = effect === 'lights';
  const x = bounds.x + bounds.width * (lights ? 0.74 : 0.5);
  const y = bounds.y + bounds.height * (lights ? 0.38 : 0.25);
  const pixels = scene.add.graphics().setPosition(x, y).setScale(scale).setDepth(30);
  const color = {
    steam: 0xfff7dc,
    water: 0x7edcff,
    chill: 0xd5faff,
    lights: 0x58ffba,
    paper: 0xffffff,
    snack: 0xffcc66,
  }[effect];
  function rect(x: number, y: number, w: number, h: number, c = color) {
    pixels.fillStyle(0x39394e, 0.85).fillRect(x - 1, y - 1, w + 2, h + 2);
    pixels.fillStyle(c).fillRect(x, y, w, h);
  }
  switch (effect) {
    case 'lights':
      for (let i = 0; i < 3; i++) rect(-6, i * 6, 9 - i * 2, 3, i === 1 ? 0x60cbff : color);
      break;
    case 'steam':
      for (const x of [-6, 1, 8]) {
        rect(x, -5, 2, 5);
        rect(x - 2, -10, 2, 4);
      }
      break;
    case 'paper':
      rect(-6, -12, 12, 14);
      for (let i = 0; i < 3; i++) pixels.fillStyle(0x6590b0).fillRect(-4, -9 + i * 3, 8, 1);
      break;
    case 'snack':
      rect(-6, -9, 12, 10);
      pixels.fillStyle(0x8f5147).fillRect(-3, -6, 3, 3).fillRect(2, -4, 2, 2);
      break;
    case 'water':
      rect(-6, -8, 12, 10, 0xf3faff);
      pixels.fillStyle(color).fillRect(-5, -4, 10, 5);
      break;
    case 'chill':
      rect(-2, -12, 4, 14);
      rect(-7, -7, 14, 4);
      pixels.fillStyle(0xffffff).fillRect(-2, -7, 4, 4);
      break;
  }
  const tween = scene.tweens.add({
    targets: pixels,
    y: lights ? y : y - (effect === 'steam' ? 22 : 14) * scale,
    x: effect === 'steam' ? x + 5 * scale : x,
    angle: effect === 'paper' ? -14 : effect === 'chill' ? 90 : 0,
    alpha: 0.22,
    yoyo: true,
    repeat: lights ? 4 : 1,
    duration: lights ? 190 : 520,
    ease: 'Sine.easeInOut',
    onComplete: () => pixels.destroy(),
  });
  return () => {
    if (!pixels.scene) return;
    tween.stop();
    pixels.destroy();
  };
}
