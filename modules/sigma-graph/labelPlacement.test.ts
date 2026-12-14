import { describe, expect, it } from 'vitest';
import { createLabelPlacement } from './labelPlacement';

describe('constellation label placement', () => {
  it('reserves both sides of a cluster before suppressing overlapping text', () => {
    const place = createLabelPlacement(800, 480);
    expect(place(400, 40, 4, 220, 14)).toBe(412);
    expect(place(400, 45, 4, 220, 14)).toBe(168);
    expect(place(400, 50, 4, 220, 14)).toBeUndefined();
    expect(place(400, 80, 4, 220, 14)).toBe(412);
  });

  it('places labels around the graph controls without changing their bounds', () => {
    const obstacles = [{ left: 310, top: 12, right: 590, bottom: 80 }];
    const place = createLabelPlacement(600, 400, obstacles);
    expect(place(300, 50, 4, 180, 14)).toBe(108);
    expect(place(300, 120, 4, 180, 14)).toBe(312);
    expect(obstacles).toHaveLength(1);
  });

  it('avoids clipped labels and releases their space on the next frame', () => {
    const place = createLabelPlacement(320, 200);
    expect(place(300, 100, 5, 150, 12)).toBe(137);
    expect(place(300, 100, 5, 150, 12)).toBeUndefined();
    expect(place(200, 1, 5, 150, 12)).toBeUndefined();
    expect(createLabelPlacement(320, 200)(300, 100, 5, 150, 12)).toBe(137);
  });
});
