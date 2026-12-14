'use client';

import { useSyncExternalStore } from 'react';

export const followupSeconds = [10, 30, 60] as const;
export type VoicePreferences = {
  enabled: boolean;
  always: boolean;
  seconds: number;
  interrupt: boolean;
  spoken: boolean;
  microphoneId: string;
  pronunciation?: { agentId: string; name: string; spelling: string };
  learnedWake?: { agentId: string; name: string; profile: string };
};

function parse(raw: string | null): VoicePreferences {
  let value;
  try {
    value = JSON.parse(raw || '{}');
  } catch {
    value = {};
  }
  return {
    enabled: value?.enabled === true,
    always: value?.always === true,
    seconds: followupSeconds.includes(value?.seconds) ? value.seconds : 30,
    interrupt: value?.interrupt !== false,
    spoken: value?.spoken !== false,
    // Media device IDs are scoped to this browser and origin.
    microphoneId: typeof value?.microphoneId === 'string' ? value.microphoneId : '',
    pronunciation: typeof value?.pronunciation?.agentId === 'string' &&
      typeof value.pronunciation.name === 'string' && typeof value.pronunciation.spelling === 'string'
      ? value.pronunciation : undefined,
    learnedWake: typeof value?.learnedWake?.agentId === 'string' && typeof value.learnedWake.name === 'string' &&
      typeof value.learnedWake.profile === 'string' && value.learnedWake.profile.startsWith('1:') &&
      value.learnedWake.profile.length <= 7000 ? value.learnedWake : undefined,
  };
}

const event = 'agency:voice-preferences';
function subscribe(update: () => void) {
  window.addEventListener('storage', update);
  window.addEventListener(event, update);
  return () => {
    window.removeEventListener('storage', update);
    window.removeEventListener(event, update);
  };
}

// Microphone consent must never follow another account on a shared browser.
const temporary = new Map<string, string>();
export function useVoicePreferences(userId?: string) {
  const key = 'agency:voice:v1:' + userId;
  function read() {
    if (!userId) return null;
    if (temporary.has(key)) return temporary.get(key)!;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  const raw = useSyncExternalStore(subscribe, read, () => null);
  function update(patch: Partial<VoicePreferences>) {
    if (!userId) return;
    const next = JSON.stringify({ ...parse(read()), ...patch });
    try {
      localStorage.setItem(key, next);
      temporary.delete(key);
    } catch {
      temporary.set(key, next);
    }
    window.dispatchEvent(new Event(event));
  }
  return { settings: parse(raw), update };
}
