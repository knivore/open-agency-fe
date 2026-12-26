import { useMemo, useState } from 'react';
import { readPreference, remember } from '../engine/rendering/liveCamera';
import { type Grounds, type Item } from '../world-sim/grounds';
import { readSwitches, flipped, switchId } from '../world-sim/objects';
export function useGroundObjects(scope: string, grounds: Grounds) {
  const load = () => ({ scope, values: readSwitches(grounds, readPreference(scope)) });
  const [saved, update] = useState(load);
  if (saved.scope !== scope) update(load());
  const closed = useMemo(() => new Set(saved.values), [saved]);
  const change = (item: Item) => {
    const values = flipped(saved.values, item);
    remember(scope, JSON.stringify(values));
    update({ scope, values });
  };
  return { closed, change, available: (item: Item) => !closed.has(switchId(item)) };
}
