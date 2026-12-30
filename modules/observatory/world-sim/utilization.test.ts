import { it, expect } from 'vitest';
import { suggestFurniture } from './utilization';
const coffee = {
  id: 'a',
  label: 'Brew',
  room: 'Pantry',
  action: 'coffee',
  visits: 5,
  occupied: 42000,
  blocked: 0,
  diverted: 0,
  capacity: 1,
};
it('requires repeated pressure and favors a quieter equivalent before adding furniture', () => {
  const quiet = { ...coffee, id: 'b', room: 'Cafe', occupied: 1000, visits: 1 };
  expect(suggestFurniture([coffee], 60000)[0].advice).toContain('another');
  expect(suggestFurniture([coffee, quiet], 60000)[0].advice).toContain('Cafe');
  expect(suggestFurniture([{ ...coffee, capacity: 3 }], 60000)).toEqual([]);
  expect(suggestFurniture([{ ...coffee, visits: 1 }], 60000)).toEqual([]);
  expect(suggestFurniture([{ ...coffee, work: true }], 60000)).toEqual([]);
  expect(suggestFurniture([{ ...coffee, occupied: 500, blocked: 4 }], 60000)).toHaveLength(1);
});
it('only suggests moving demand to a genuinely quieter equivalent', () => {
  const popular = { ...coffee, occupied: 100, diverted: 4 };
  expect(
    suggestFurniture([popular, { ...popular, id: 'b', diverted: 0 }], 60000)[0].spare
  ).toBeUndefined();
  expect(suggestFurniture([popular], 60000)[0].reason).toContain('redirected');
});
