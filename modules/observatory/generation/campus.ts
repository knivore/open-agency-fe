import type { ObservatoryMap, ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import { navigationMaps } from '../engine/world/stairs';
import type { AssetIndex } from '../engine/world/setupCapture';
import { inspectBuilding } from './redesignBuilding';

export function sites(maps: ObservatoryMap[]) {
  const result: { name: string; floors: ObservatoryMap[] }[] = [];
  for (const map of maps) {
    const name = map.building ?? 'Main';
    const site = result.at(-1);
    if (site?.name === name) site.floors.push(map);
    else result.push({ name, floors: [map] });
  }
  return result;
}

export function campusPlan(source: ObservatoryLayoutDocument, names: string[], assets: AssetIndex) {
  const stop = (message: string) => ({ layout: source, message });
  const { world } = source;
  const all = [...world.maps, ...(world.reserveFloors ?? [])];
  if (all.length !== names.length || names.some((n) => !n.trim() || n.trim().length > 36))
    return stop('Name each building using 1 to 36 characters.');
  const maps = all.map((map, i) => {
    const floor = { ...map, building: names[i].trim() };
    if (floor.building === 'Main') delete (floor as ObservatoryMap).building;
    return floor;
  });
  const groups = sites(maps);
  if (new Set(groups.map((g) => g.name.toLowerCase())).size !== groups.length)
    return stop('Keep floors of the same building together and use consistent names.');
  const active = maps.slice(0, world.maps.length);
  const tile = world.grid.tileSize;
  const checked = inspectBuilding(navigationMaps(active, assets, tile), assets, tile);
  if (checked.message) return stop(checked.message);
  const result: ObservatoryLayoutDocument = {
    ...source,
    metadata: { ...source.metadata, status: 'draft' },
    world: { ...world, maps: active, preserveHomes: true },
  };
  if (world.reserveFloors) result.world.reserveFloors = maps.slice(active.length);
  return { layout: result, message: '' };
}
