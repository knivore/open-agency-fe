import { it, expect } from 'vitest';
import { snapshot, share, readBrief } from './observationBrief';
import { createUsage } from './usage';
import published from '../layouts/publishedLayout.json';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
it('shares only aggregates for the same layout and signed-in viewer for ten minutes', () => {
  const layout = validateObservatoryLayout(published).layout!;
  const floor = layout.world.maps[0],
    room = floor.rooms[0];
  const store = createUsage();
  for (let i = 0; i <= 32; i++)
    store.sample(
      floor,
      new Map([['hidden agent', { x: room.bounds.x + 1 + (i % 2), y: room.bounds.y + 1 }]]),
      i * 1000
    );
  const note = snapshot(layout, store);
  expect(note).toContainEqual({
    key: JSON.stringify([floor.id, room.id]),
    elapsed: 32000,
    personMs: 32000,
    entries: 32,
  });
  expect(share(layout, 'a', note, 10)).toBe(true);
  expect(JSON.stringify(sessionStorage)).not.toContain('hidden agent');
  expect(readBrief(layout, 'b', 11)).toEqual([]);
  expect(readBrief(layout, 'a', 11)).toEqual(note);
  const changed = structuredClone(layout);
  changed.world.maps[0].objects.pop();
  expect(readBrief(changed, 'a', 12)).toEqual([]);
  expect(readBrief(layout, 'a', 600011)).toEqual([]);
});
