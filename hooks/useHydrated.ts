'use client';
import { useSyncExternalStore } from 'react';
const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

// Match the server markup on the first client render, then enable JS-only controls.
export function useHydrated() {
  return useSyncExternalStore(subscribe, clientReady, serverReady);
}
