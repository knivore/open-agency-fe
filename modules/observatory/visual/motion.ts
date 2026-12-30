import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import { navigationMaps } from '../engine/world/stairs';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { floors, office, tileFor } from './stage';
import { extraFloors } from './matrix';
import { doorway, stairway } from './traffic';
import { walkthrough } from './walkthrough';
export { officeVersion } from './stage';

const pairs: Record<string, ObservatoryMap[]> = {};
for (let i = 1; i < office.length; i++)
  pairs['office-' + i + '-stairs'] = office.slice(i - 1, i + 1);
// Single-floor presets have no permanent stairs. Link temporary pairs using
// the same safe flight allocator as the builder without editing a layout.
const extras = Object.keys(extraFloors);
for (let i = 0; i < extras.length; i += 2) {
  const keys = [extras[i], extras[(i + 1) % extras.length]];
  pairs['stairs-' + keys.join('-')] = navigationMaps(
    keys.map((key, n) => ({ ...floors[key], id: 'review-' + n, name: key, agents: [] })),
    getOfficeAssets(),
    48
  );
}
export const names = [
  ...Object.keys(floors).flatMap((key) => [key, key + '-door']),
  ...Object.keys(pairs),
];
export function inspect() {
  return { reports: [], catalogue: [] };
}
export async function capture(name: string) {
  const pair = pairs[name];
  if (pair) return { ...(await stairway(pair, tileFor(pair[0]))), hidden: [] };
  const floor = floors[name.replace(/-door$/, '')];
  const run = name.endsWith('-door') ? doorway : walkthrough;
  return { ...(await run(floor, tileFor(floor))), hidden: [] };
}
