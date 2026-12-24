import { describe, it, expect } from 'vitest';
import bundled from '../layouts/publishedLayout.json';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { placeRoster } from './placement';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const layout = validateObservatoryLayout(bundled).layout!;
describe('live floor seats', () => {
  it('removes every example agent even in an empty workspace', () => {
    expect(placeRoster(layout, [], assets).maps.flatMap((m) => m.agents)).toEqual([]);
    expect(layout.world.maps[0].agents.length).toBeGreaterThan(0);
  });
  it('uses distinct desks across both floors, preserves names and can overflow the seated capacity', () => {
    const people = Array.from({ length: 26 }, (_, i) => ({ id: 'person_' + i, name: 'User ' + i }));
    const { maps, seats, ids } = placeRoster(layout, people, assets);
    expect(seats.size).toBe(people.length);
    for (const map of maps) {
      expect(map.agents.length).toBeGreaterThan(0);
      const desks = map.agents.map((a) => a.runtime?.targetObjectId).filter(Boolean);
      expect(new Set(desks).size).toBe(desks.length);
      expect(new Set(map.agents.map((a) => JSON.stringify(a.position))).size).toBe(
        map.agents.length
      );
      for (const agent of map.agents)
        expect(seats.get(ids.get(agent.id)!)?.agent.name).toBe(agent.name);
    }
  });
});
