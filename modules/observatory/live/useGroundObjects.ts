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
  // An explicit lamp override holds its value across dawn or dusk. Preserve
  // older saved switches until the user returns that lamp to automatic.
  const [lamps, setLamps] = useState(() => new Map<string, boolean>());
  function setLamp(item: Item, on?: boolean) {
    if (item.kind !== 'lamp') return;
    const id = switchId(item);
    if (closed.has(id)) change(item);
    setLamps((previous) => {
      const next = new Map(previous);
      if (on === undefined) next.delete(id);
      else next.set(id, on);
      return next;
    });
  }
  return { lamps, setLamp, closed, change, available: (item: Item) => !closed.has(switchId(item)) };
}
