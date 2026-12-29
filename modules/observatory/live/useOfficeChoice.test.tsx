import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useOfficeChoice } from './useOfficeChoice';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, '', '/workspace');
});

const open = (scope = 'account-office') => renderHook(() => useOfficeChoice(scope));

it('resumes the real person and paused view across pages, isolated by account and theme', () => {
  const first = open();
  act(() => first.result.current[1]({ key: 'person:alex', floor: 'annex', paused: true }));
  first.unmount();
  expect(open('other-office').result.current[0].key).toBeUndefined();
  expect(open('account-hospital').result.current[0].key).toBeUndefined();
  const next = open();
  expect(next.result.current[0]).toMatchObject({
    key: 'person:alex',
    floor: 'annex',
    paused: true,
  });
  act(() => next.result.current[1]({ floor: 'lobby' }));
  next.unmount();
  expect(open().result.current[0]).toMatchObject({ floor: 'lobby', key: undefined });
});

it('prioritizes a direct run or floor over remembered tracking and forgets it on manual navigation', () => {
  history.replaceState(null, '', '/workspace?focus=run%3Aabc&floor=two&tab=other#here');
  const linked = open();
  expect(linked.result.current[0]).toMatchObject({ key: 'run:abc', floor: 'two' });
  linked.unmount();
  history.replaceState(null, '', '/workspace');
  const back = open();
  expect(back.result.current[0].key).toBe('run:abc');
  back.unmount();
  history.replaceState(null, '', '/workspace?floor=one');
  const floor = open();
  expect(floor.result.current[0]).toMatchObject({ key: undefined, floor: 'one' });
  floor.unmount();
  history.replaceState(null, '', '/workspace');
  expect(open().result.current[0].key).toBeUndefined();
});

it('works with blocked session storage and ignores unsupported focus types', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  history.replaceState(null, '', '/workspace?focus=unknown:abc');
  const viewer = open();
  expect(viewer.result.current[0].key).toBeUndefined();
  act(() => viewer.result.current[1]({ key: 'person:a' }));
  expect(viewer.result.current[0].key).toBe('person:a');
});
