'use client';

import { useSyncExternalStore } from 'react';

// Local until the backend exposes user preferences; keep this schema versioned so migration is
// explicit when preferences become account-scoped instead of browser-scoped.
const legacyKey = 'agency:user-preferences:v1';
export const userPreferencesStorageKey = 'agency:user-preferences:v2';
const userPreferencesChangeEvent = 'agency:user-preferences-change';

export const homes = ['voice', 'workspace'] as const;
export type Home = (typeof homes)[number];

export interface AgencyUserPreferences {
  home: Home;
  showDiagnostics: boolean;
  sidebarCollapsed: boolean;
  assistantLauncherMode: 'floating' | 'dock' | 'hidden';
  assistantLauncherIcon: 'bot' | 'sparkles' | 'initial';
}

export const defaultAgencyUserPreferences: AgencyUserPreferences = {
  home: 'voice',
  showDiagnostics: false,
  sidebarCollapsed: false,
  assistantLauncherMode: 'dock',
  assistantLauncherIcon: 'bot',
};

let userPreferencesCache: AgencyUserPreferences | null = null;

function normalizePreferences(value: unknown): AgencyUserPreferences {
  if (!value || typeof value !== 'object') {
    return defaultAgencyUserPreferences;
  }

  const candidate = value as Partial<AgencyUserPreferences>;
  const assistantLauncherMode = ['floating', 'dock', 'hidden'].includes(
    candidate.assistantLauncherMode ?? ''
  )
    ? candidate.assistantLauncherMode!
    : defaultAgencyUserPreferences.assistantLauncherMode;
  const assistantLauncherIcon = ['bot', 'sparkles', 'initial'].includes(
    candidate.assistantLauncherIcon ?? ''
  )
    ? candidate.assistantLauncherIcon!
    : defaultAgencyUserPreferences.assistantLauncherIcon;
  return {
    home: candidate.home === 'workspace' ? 'workspace' : 'voice',
    showDiagnostics: candidate.showDiagnostics === true,
    sidebarCollapsed: candidate.sidebarCollapsed === true,
    assistantLauncherMode,
    assistantLauncherIcon,
  };
}

let cachedSource: string | undefined;
let pendingMigration = false;

function parseRecord(raw: string | null) {
  try {
    const value = raw && JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // A truncated v2 record can still fall back to the untouched v1 record.
  }
  return {};
}

export function readAgencyUserPreferences(): AgencyUserPreferences {
  if (typeof window === 'undefined') return defaultAgencyUserPreferences;
  try {
    const raw = window.localStorage.getItem(userPreferencesStorageKey);
    const legacy = window.localStorage.getItem(legacyKey);
    const source = JSON.stringify([raw, legacy]);
    if (source === cachedSource && userPreferencesCache) return userPreferencesCache;
    const saved = parseRecord(raw);
    const previous = parseRecord(legacy);
    pendingMigration = saved.home !== 'voice' && saved.home !== 'workspace';
    cachedSource = source;
    userPreferencesCache = normalizePreferences({
      ...previous,
      ...saved,
      home: pendingMigration
        ? previous.interfaceMode === 'advanced'
          ? 'workspace'
          : 'voice'
        : saved.home,
    });
  } catch {
    // Keep this tab's latest snapshot when the browser denies storage access.
    if (cachedSource !== undefined) userPreferencesCache = null;
    cachedSource = undefined;
    userPreferencesCache ??= defaultAgencyUserPreferences;
  }
  return userPreferencesCache;
}

function persist(preferences: AgencyUserPreferences) {
  pendingMigration = false;
  try {
    window.localStorage.setItem(userPreferencesStorageKey, JSON.stringify(preferences));
    cachedSource = undefined;
  } catch {
    // A failed write leaves the in-memory selection active for this tab.
  }
}

function writeAgencyUserPreferences(preferences: AgencyUserPreferences) {
  userPreferencesCache = preferences;
  persist(preferences);
  window.dispatchEvent(
    new CustomEvent<AgencyUserPreferences>(userPreferencesChangeEvent, {
      detail: preferences,
    })
  );
}

function subscribeToAgencyUserPreferences(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== userPreferencesStorageKey && event.key !== legacyKey) {
      return;
    }
    userPreferencesCache = null;
    onStoreChange();
  };
  const handleLocalChange = () => onStoreChange();

  // Persist only after hydration, never from React's snapshot read or during SSR.
  const initial = readAgencyUserPreferences();
  if (pendingMigration) persist(initial);
  window.addEventListener('storage', handleStorage);
  window.addEventListener(userPreferencesChangeEvent, handleLocalChange);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(userPreferencesChangeEvent, handleLocalChange);
  };
}

function subscribeToHydration() {
  return () => undefined;
}

export function useAgencyUserPreferences() {
  const preferences = useSyncExternalStore(
    subscribeToAgencyUserPreferences,
    readAgencyUserPreferences,
    () => defaultAgencyUserPreferences
  );
  // The server snapshot stays false so local preferences never cause a hydration mismatch.
  const isLoaded = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false
  );

  const updatePreferences = (patch: Partial<AgencyUserPreferences>) => {
    writeAgencyUserPreferences({ ...readAgencyUserPreferences(), ...patch });
  };

  return {
    isLoaded,
    preferences,
    setHome: (home: Home) => updatePreferences({ home }),
    setSidebarCollapsed: (sidebarCollapsed: boolean) => updatePreferences({ sidebarCollapsed }),
    setShowDiagnostics: (showDiagnostics: boolean) => updatePreferences({ showDiagnostics }),
    setAssistantLauncherMode: (
      assistantLauncherMode: AgencyUserPreferences['assistantLauncherMode']
    ) => updatePreferences({ assistantLauncherMode }),
    setAssistantLauncherIcon: (
      assistantLauncherIcon: AgencyUserPreferences['assistantLauncherIcon']
    ) => updatePreferences({ assistantLauncherIcon }),
    updatePreferences,
  };
}
