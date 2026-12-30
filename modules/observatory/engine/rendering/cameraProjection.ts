import type { ObservatoryCameraState } from '../scenes/OfficeScene';

// Phaser's visible origin can differ from scroll when zooming around the centre.
// The drag hit test must invert the exact transform used to draw the preview.
export function cameraProjection(view: ObservatoryCameraState, tile: number) {
  const x = view.viewX ?? view.scrollX,
    y = view.viewY ?? view.scrollY;
  const pixelLeft = (px: number) => (px - x) * view.zoom;
  const pixelTop = (px: number) => (px - y) * view.zoom;
  return {
    pixelLeft,
    pixelTop,
    left: (column: number) => pixelLeft(column * tile),
    top: (row: number) => pixelTop(row * tile),
    unit: tile * view.zoom,
    toGrid: (left: number, top: number) => ({
      x: Math.floor((left / view.zoom + x) / tile),
      y: Math.floor((top / view.zoom + y) / tile),
    }),
  };
}
