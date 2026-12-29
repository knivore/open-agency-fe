import { it, expect } from 'vitest';
import { draft, assets } from './fixtures';
import { inspectBuilding } from './inspect';
import { preview } from './preview';

it('keeps the chair and uses only one actor frame at its real contact point', () => {
  const report = inspectBuilding(draft(), assets);
  const f = report.floors[0],
    stop = f.stops.find((s) => s.work && s.slot?.seatId)!;
  const scene = preview(f.map.objects, assets, report.tile, stop, 400);
  expect(scene.parts.some((o) => o.id === stop.slot!.seatId)).toBe(true);
  expect(scene.parts.at(-1)?.assetId).toBe('human:atlas');
  expect(scene.parts.at(-1)?.render?.sourceCrop?.height).toBe(72);
  expect(scene.parts.find((p) => p.id === stop.slot?.seatId)?.render?.offsetPx?.y).not.toBe(
    f.map.objects.find((p) => p.id === stop.slot?.seatId)?.render?.offsetPx?.y
  );
  expect(scene.frames.get('preview:visitor')).toBeGreaterThanOrEqual(0);
});
