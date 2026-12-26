import type Phaser from 'phaser';
import type { StairFlight } from '../world/stairs';

// Match the office's pixel grid. The flight rises above its one-row footprint,
// leaving the tile in front available as a continuous pedestrian lane.
export function drawFlight(scene: Phaser.Scene, flight: StairFlight, tile: number) {
  const up = flight.step === 1;
  const width = flight.width * 48;
  const scale = tile / 48;
  const x = flight.x * tile,
    y = flight.y * tile - 28 * scale;
  const art = scene.add.graphics().setDepth(16).setPosition(x, y).setScale(scale);
  const fill = (x: number, y: number, w: number, h: number, c: number) =>
    art.fillStyle(c).fillRect(x, y, w, h);
  const edge = 0x343649,
    trim = 0xe6a557;
  const w = width - 42;
  art.fillStyle(0x20253a, 0.25).fillRect(4, 26, width - 4, 51);
  fill(0, 4, w, 68, edge);
  fill(4, 8, w - 8, 60, 0x252b41);
  if (flight.outdoor) {
    // Paired glass doors and a paved threshold distinguish an outdoor
    // connection from stairs without changing the reserved footprint.
    fill(5, 7, w - 10, 54, 0x537974);
    for (const side of [0, 1]) {
      const left = 8 + (side * (w - 16)) / 2;
      fill(left, 12, (w - 20) / 2, 42, 0x9bd7d9);
      fill(left, 39, (w - 20) / 2, 15, 0x589e87);
      fill(left, 48, (w - 20) / 2, 6, 0x438476);
    }
    fill(w / 2 - 8, 34, 4, 10, 0xffe29d);
    fill(w / 2 + 3, 34, 4, 10, 0xffe29d);
    fill(5, 60, w - 10, 9, 0xd8c2a0);
  } else
    for (let i = 0; i < 6; i++) {
      const top = 9 + i * 10;
      const shade = up ? 5 - i : i;
      const grey = 0xdfe2de - shade * 0x131310;
      fill(9, top, w - 18, 9, grey - 0x383636);
      fill(9, top + (up ? 0 : 4), w - 18, 5, grey);
      fill(9, top + (up ? 0 : 7), w - 18, 2, grey + 0x101010);
      fill(10, top, 4, 9, 0x535266);
    }
  for (const side of [0, w - 12]) {
    fill(side, 0, 12, 72, edge);
    fill(side + 3, 3, 6, 66, 0x686781);
    fill(side + 3, 7, 3, 58, 0xb7b8c7);
    for (const top of [0, 56]) {
      fill(side - 2, top, 16, 16, edge);
      fill(side + 1, top + 3, 10, 8, trim);
      fill(side + 1, top + 3, 10, 3, 0xffdf9c);
    }
  }
  // The plate belongs to the staircase, not the screen. It pans and scales
  // with the rails and shares the same tap area.
  fill(w + 16, 40, 9, 30, edge);
  fill(w + 19, 42, 3, 24, 0xa7aabc);
  fill(w, 3, 41, 54, edge);
  fill(w + 3, 6, 35, 48, up ? 0x126966 : 0x364d83);
  fill(w + 3, 6, 35, 3, up ? 0x73d5bb : 0xa5b8f0);
  if (flight.outdoor) {
    fill(w + 18, 20, 5, 10, 0xffe2b3);
    fill(w + 12, 14, 17, 9, 0x80e2a8);
    fill(w + 16, 10, 9, 5, 0xafffa1);
  } else
    for (let i = 0; i < 5; i++)
      fill(w + 19 - i * 2, up ? 12 + i * 2 : 26 - i * 2, 4 + i * 4, 2, 0xffdfa0);
  if (!flight.outdoor) fill(w + 18, up ? 20 : 12, 6, 8, 0xffdfa0);
  scene.add
    .text(x + (w + 21) * scale, y + 41 * scale, 'L' + flight.level, {
      fontFamily: 'monospace',
      fontStyle: 'bold',
      fontSize: flight.level > 9 ? '16px' : '21px',
      color: '#fffdf2',
    })
    .setOrigin(0.5)
    .setScale(scale)
    .setDepth(17);
  return art;
}
