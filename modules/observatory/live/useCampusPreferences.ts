import { useSyncExternalStore } from 'react';
import { readPreference, remember } from '../engine/rendering/liveCamera';

const changed = 'observatory:campus-preferences';
function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  window.addEventListener(changed, refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener(changed, refresh);
  };
}

// Personal choices apply across builder and workspace tabs without publishing
// a layout or putting location data into a shared campus.
export function useCampusPreferences(owner?: string) {
  const prefix = 'observatory:campus:v1:' + owner + ':';
  const read = (name: string) => (owner ? readPreference(prefix + name) : null);
  const weather = useSyncExternalStore(
    subscribe,
    () => read('weather') === 'on',
    () => false
  );
  const lamps = useSyncExternalStore(
    subscribe,
    () => read('lamps'),
    () => null
  );
  function save(key: 'weather' | 'lamps', value: string) {
    if (!owner) return false;
    remember(prefix + key, value);
    window.dispatchEvent(new Event(changed));
    return read(key) === value;
  }
  return {
    weather,
    power: lamps === 'on' ? true : lamps === 'off' ? false : undefined,
    save,
  };
}
