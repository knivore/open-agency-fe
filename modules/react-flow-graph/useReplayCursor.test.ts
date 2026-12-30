import { renderHook, act } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useReplayCursor } from './useReplayCursor';

it('retains the exact paused event across insertions and clears missing or changed targets', () => {
  const { result, rerender } = renderHook(
    ({ ids, focus }) =>
      useReplayCursor(
        ids.map((id) => ({ id })),
        'older',
        focus
      ),
    { initialProps: { ids: ['a', 'b'], focus: 'b' } }
  );
  expect(result.current.position).toBe(2);
  rerender({ ids: ['x', 'a', 'b', 'c'], focus: 'b' });
  expect(result.current.position).toBe(3);
  rerender({ ids: ['x', 'a', 'c'], focus: 'b' });
  expect(result.current.missing).toBe(true);
  expect(result.current.position).toBe(0);
  rerender({ ids: ['x', 'a', 'c'], focus: 'x' });
  expect(result.current.position).toBe(1);
});
it('steps once per tick, pauses on seek and cancels the clock on a run change', () => {
  vi.useFakeTimers();
  try {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const { result, rerender, unmount } = renderHook((id) => useReplayCursor(list, id, 'a'), {
      initialProps: 'older',
    });
    act(() => {
      result.current.setSpeed(2);
      result.current.play();
    });
    act(() => vi.advanceTimersByTime(500));
    expect(result.current.position).toBe(2);
    act(() => result.current.seek(1));
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.position).toBe(1);
    act(() => result.current.play());
    rerender('newer');
    expect(result.current.playing).toBe(false);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
