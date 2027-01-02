import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultAgencyUserPreferences,
  readAgencyUserPreferences,
  useAgencyUserPreferences,
} from './userPreferences';

const previous = 'agency:user-preferences:v1';
const current = 'agency:user-preferences:v2';
const refresh = () => window.dispatchEvent(new StorageEvent('storage', { key: current }));

describe('home preferences', () => {
  beforeEach(() => {
    localStorage.clear();
    refresh();
  });

  it.each([
    ['basic', 'voice'],
    ['intermediate', 'voice'],
    ['advanced', 'workspace'],
    ['bad', 'voice'],
  ])(
    'migrates %s once while retaining the old record and microphone settings',
    (interfaceMode, home) => {
      const old = JSON.stringify({
        interfaceMode,
        showDiagnostics: true,
        sidebarCollapsed: true,
        assistantLauncherMode: 'hidden',
        assistantLauncherIcon: 'initial',
      });
      localStorage.setItem(previous, old);
      localStorage.setItem('agency:voice:v1:owner', '{"enabled":false}');
      const { result } = renderHook(useAgencyUserPreferences);
      const expected = {
        home,
        showDiagnostics: true,
        sidebarCollapsed: true,
        assistantLauncherMode: 'hidden',
        assistantLauncherIcon: 'initial',
      };
      expect(result.current.preferences).toEqual(expected);
      expect(JSON.parse(localStorage.getItem(current)!)).toEqual(expected);
      expect(readAgencyUserPreferences()).toBe(result.current.preferences);
      expect(localStorage.getItem(previous)).toBe(old);
      expect(localStorage.getItem('agency:voice:v1:owner')).toBe('{"enabled":false}');
    }
  );

  it('keeps valid homes ahead of legacy settings and publishes local and cross-tab changes', () => {
    localStorage.setItem(previous, '{"interfaceMode":"advanced"}');
    localStorage.setItem(current, '{"home":"voice"}');
    const { result } = renderHook(useAgencyUserPreferences);
    expect(result.current.preferences.home).toBe('voice');
    act(() => result.current.setHome('workspace'));
    act(() => result.current.setAssistantLauncherIcon('sparkles'));
    expect(JSON.parse(localStorage.getItem(current)!)).toMatchObject({
      home: 'workspace',
      assistantLauncherIcon: 'sparkles',
    });
    act(() => {
      localStorage.setItem(current, '{"home":"voice"}');
      refresh();
    });
    expect(result.current.preferences.home).toBe('voice');
    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(result.current.preferences).toEqual(defaultAgencyUserPreferences);
  });

  it.each([null, '{', '{"home":"broken"}'])('defaults %s to Voice', (raw) => {
    if (raw) localStorage.setItem(current, raw);
    expect(renderHook(useAgencyUserPreferences).result.current.preferences.home).toBe('voice');
  });

  it('falls back to a valid legacy home when the new record is corrupt', () => {
    localStorage.setItem(previous, '{"interfaceMode":"advanced"}');
    localStorage.setItem(current, '{');
    expect(renderHook(useAgencyUserPreferences).result.current.preferences.home).toBe('workspace');
  });

  it('allows tab-local changes when storage is blocked', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    try {
      const { result } = renderHook(useAgencyUserPreferences);
      expect(result.current.preferences.home).toBe('voice');
      act(() => result.current.setHome('workspace'));
      expect(result.current.preferences.home).toBe('workspace');
    } finally {
      vi.restoreAllMocks();
    }
  });
});
