import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, it, expect } from 'vitest';
import { OBSERVATORY_POST_MESSAGE_TYPE } from '../integrations/postMessageBridge';
import { observatorySampleExternalRuntimeEvents } from '../runtime/sampleEvents';
import { useRuntimeEvents } from './useRuntimeEvents';

describe('Observatory event history', () => {
  afterEach(cleanup);
  it('keeps SDK and window events in arrival order when both arrive before a render', () => {
    const { result } = renderHook(() => useRuntimeEvents(false));
    const [first, second] = observatorySampleExternalRuntimeEvents;
    act(() => {
      result.current.pushRawEvent(first);
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: window.location.origin,
          data: { type: OBSERVATORY_POST_MESSAGE_TYPE, event: second },
        })
      );
    });
    expect(result.current.replayEvents.map((event) => event.id)).toEqual([first.id, second.id]);
    expect(result.current.acceptedEventCount).toBe(2);
    expect(result.current.replayCursor).toBe(1);
    act(() => result.current.applyReplayCursor(0));
    expect(result.current.replayCursor).toBe(0);
    act(() => result.current.replayLatest());
    expect(result.current.replayCursor).toBe(1);
    expect(result.current.acceptedEventCount).toBe(2);
  });
  it('preserves validation feedback when clearing activity and clears it on a full reset', () => {
    const { result } = renderHook(() => useRuntimeEvents(false));
    act(() => {
      result.current.pushNextSampleEvent();
      result.current.pushRawEvent({});
    });
    expect(result.current.acceptedEventCount).toBe(1);
    expect(result.current.rawEventIssues.length).toBeGreaterThan(0);
    act(() => result.current.clearActivity());
    expect(result.current.replayEvents).toEqual([]);
    expect(result.current.replayCursor).toBe(-1);
    expect(result.current.acceptedEventCount).toBe(0);
    expect(result.current.rawEventIssues.length).toBeGreaterThan(0);
    expect(result.current.bridgeIssues.length).toBeGreaterThan(0);
    act(() => result.current.resetRuntime());
    expect(result.current.rawEventIssues).toEqual([]);
    expect(result.current.bridgeIssues).toEqual([]);
  });
  it('blocks local injection and sample replay while paused', () => {
    const { result } = renderHook(() => useRuntimeEvents(false));
    act(() => result.current.setPaused(true));
    act(() => {
      result.current.playSamples();
      result.current.pushNextSampleEvent();
      result.current.pushRawEvent(observatorySampleExternalRuntimeEvents[0]);
    });
    expect(result.current.acceptedEventCount).toBe(0);
    act(() => result.current.setPaused(false));
    act(() => result.current.playSamples());
    expect(result.current.acceptedEventCount).toBe(observatorySampleExternalRuntimeEvents.length);
    expect(result.current.replayCursor).toBe(observatorySampleExternalRuntimeEvents.length - 1);
  });
});
