import { useSyncExternalStore } from 'react';
const query = '(prefers-reduced-motion: reduce)';
function subscribe(notify: () => void) {
  const media = window.matchMedia?.(query);
  media?.addEventListener?.('change', notify);
  document.addEventListener('visibilitychange', notify);
  return () => {
    media?.removeEventListener?.('change', notify);
    document.removeEventListener('visibilitychange', notify);
  };
}
const visible = () => !document.hidden;
export function useGraphVisibility() {
  return useSyncExternalStore(subscribe, visible, () => true);
}
const allowed = () => !document.hidden && !window.matchMedia?.(query).matches;
export function useGraphMotion() {
  return useSyncExternalStore(subscribe, allowed, () => false);
}
