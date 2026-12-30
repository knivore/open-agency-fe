import { it, expect } from 'vitest';
import { cameraProjection } from './cameraProjection';

it.each([0.5, 1, 1.75])('round-trips grid drops and the overlay at zoom %s', (zoom) => {
  const camera = { scrollX: 12, scrollY: -14, zoom };
  for (const view of [camera, { ...camera, viewX: 0, viewY: 108.5 }]) {
    const p = cameraProjection(view, 48);
    const left = p.left(5),
      top = p.top(2);
    expect(p.toGrid(left + 0.1, top + 0.1)).toEqual({ x: 5, y: 2 });
    expect(p.toGrid(left - 0.1, top - 0.1)).toEqual({ x: 4, y: 1 });
    expect(p.unit).toBe(zoom * 48);
    expect(left).toBe((240 - ('viewX' in view ? Number(view.viewX) : 12)) * zoom);
  }
});
