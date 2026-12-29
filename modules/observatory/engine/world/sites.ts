import type { ObservatoryMap } from './layoutTypes';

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
