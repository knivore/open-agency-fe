import { describe, expect, it } from 'vitest';
import { arrangeNameplates, cameraGeometry, readFocus } from './liveCameraGeometry';

it('keeps crossing names readable without moving horizontally separate labels', () => {
  const seated = { x: 642, y: 370, width: 196, height: 37 };
  const walking = { x: 517, y: 389, width: 86, height: 37 };
  const neighbour = { x: 880, y: 370, width: 135, height: 37 };
  const third = { x: 500, y: 428, width: 98, height: 37 };
  arrangeNameplates([walking, seated, third, neighbour]);
  expect([seated.y, walking.y, third.y, neighbour.y]).toEqual([370, 410, 450, 370]);
});

it('keeps a visiting pair readable at the bottom table without clipping the second label', () => {
  const guest = { x: 828, y: 1010, width: 156, height: 30 };
  const host = { x: 920, y: 1010, width: 98, height: 30 };
  arrangeNameplates([guest, host], { width: 1296, height: 1056 });
  expect(host.x - guest.x).toBeGreaterThanOrEqual((guest.width + host.width) / 2 + 3);
  expect(host.y).toBe(guest.y);
});

const size = { width: 27, height: 22 };
const geometry = cameraGeometry(size, { width: 810, height: 660 });
describe('live office camera', () => {
  it('keeps the entire floor visible and centered when the viewport is wider than the office', () => {
    const wide = cameraGeometry(size, { width: 900, height: 440 });
    expect(wide.view({ x: 3, y: 10, zoom: 0 })).toEqual({
      x: 13.5,
      y: 11,
      zoom: 1,
      width: 45,
      height: 22,
    });
  });
  it('frames a room at the edge without panning past the floor', () => {
    const frame = geometry.room({ x: 20, y: 0, width: 7, height: 9 });
    expect(frame.x + frame.width / 2).toBeCloseTo(27);
    expect(frame.y - frame.height / 2).toBeCloseTo(0);
    expect(frame.height).toBeGreaterThan(9);
    expect(frame.width).toBeGreaterThan(7);
  });
  it('includes the name above an interior room in a close view', () => {
    const frame = geometry.room({ x: 10, y: 8, width: 6, height: 8 });
    expect(frame.y - frame.height / 2).toBeLessThan(7.4);
    expect(frame.y + frame.height / 2).toBeGreaterThan(16);
  });
  it('keeps the pointed tile under a moving pinch midpoint', () => {
    const start = geometry.view(geometry.floor);
    const from = { x: 0.1, y: -0.15 },
      to = { x: 0.15, y: -0.05 };
    const end = geometry.gesture(start, from, to, 2);
    expect(end.zoom).toBe(2);
    expect(end.x + end.width * to.x).toBeCloseTo(start.x + start.width * from.x);
    expect(end.y + end.height * to.y).toBeCloseTo(start.y + start.height * from.y);
  });
  it('clamps overscroll and zoom when a stored view is restored on a smaller screen', () => {
    const phone = cameraGeometry(size, { width: 320, height: 280 });
    const view = phone.view({ x: -300, y: 400, zoom: 99 });
    expect(view.zoom).toBe(5);
    expect(view.x - view.width / 2).toBeCloseTo(0);
    expect(view.y + view.height / 2).toBeCloseTo(22);
  });
  it.each([
    null,
    'broken',
    '{}',
    '{"kind":"agent","id":4}',
    '{"kind":"free","pose":{"x":1,"y":2}}',
  ])('ignores invalid saved mode %s', (value) => {
    expect(readFocus(value)).toBeUndefined();
  });
  it('restores a free pan without rounding grid coordinates', () => {
    const focus = { kind: 'free', pose: { x: 10.41, y: 11.55, zoom: 2.6 } };
    expect(readFocus(JSON.stringify(focus))).toEqual(focus);
  });
});

it('frames both participants with breathing room and slows long directed moves', () => {
  for (const viewport of [
    { width: 810, height: 660 },
    { width: 340, height: 480 },
  ]) {
    const g = cameraGeometry(size, viewport);
    const a = { x: 5, y: 7 },
      b = { x: 19, y: 16 };
    const pair = g.subject(a, 'handoff', b);
    for (const p of [a, b]) {
      expect(Math.abs(p.x - pair.x)).toBeLessThanOrEqual(pair.width / 2 - 1);
      expect(Math.abs(p.y - pair.y)).toBeLessThanOrEqual(pair.height / 2 - 1);
    }
    expect(g.subject(a, 'review').zoom).toBeGreaterThan(g.subject(a, 'overview').zoom);
    expect(g.subject(a).zoom).toBe(3.1);
    expect(g.duration(g.view(g.floor), g.subject(b, 'review'))).toBeGreaterThan(
      g.duration(pair, pair)
    );
    expect(g.duration(pair, g.subject(b, 'review'))).toBeLessThanOrEqual(950);
  }
});
