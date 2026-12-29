import { useEffect, useState } from 'react';
import { readPreference } from '../engine/rendering/liveCamera';
import type { Bookmark } from './preferences';

export type Choice = {
  paused?: boolean;
  room?: string;
  floor?: string;
  key?: string;
  bookmark?: Bookmark;
  landing?: { x: number; y: number; zoom: number };
};

function validKey(value: unknown) {
  return typeof value === 'string' && /^(?:run|person|approval):[^\r\n]{1,512}$/.test(value)
    ? value
    : undefined;
}

function restore(preference: string, storageKey: string): Choice {
  const params = new URLSearchParams(window.location.search);
  const floor = params.get('floor') || readPreference(preference) || undefined;
  if (params.has('focus') || params.has('floor')) {
    return { key: validKey(params.get('focus')), floor };
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    return {
      key: validKey(saved?.key),
      floor: typeof saved?.floor === 'string' ? saved.floor : floor,
      paused: saved?.paused === true,
    };
  } catch {
    return { floor };
  }
}

// The viewer remounts on account/theme changes. Only identities and the last level
// travel across routes in this tab. The camera owns the per-floor coordinates.
export function useOfficeChoice(preference: string) {
  const storageKey = preference + ':selection:v1';
  const state = useState<Choice>(() => restore(preference, storageKey));
  const { key, floor, paused } = state[0];
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ key, floor, paused }));
    } catch {
      // Tracking remains available even when browser storage is disabled.
    }
  }, [storageKey, key, floor, paused]);
  return state;
}
