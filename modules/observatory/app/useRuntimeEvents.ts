import { useMemo, useState, useCallback, useEffect } from 'react';
import { observatorySampleExternalRuntimeEvents } from '@/modules/observatory/runtime/sampleEvents';
import { normalizeObservatoryRuntimeEvent } from '@/modules/observatory/runtime/eventNormalizer';
import { createInitialObservatoryRuntimeVisualState } from '@/modules/observatory/runtime/visualState';
import { createObservatoryRuntimeVisualStore } from '@/modules/observatory/state/runtimeVisualStore';
import { useObservatoryRuntimeVisualStoreSnapshot } from '@/modules/observatory/state/useRuntimeVisualStore';
import type { ObservatoryFeedLevelFilter } from '@/modules/observatory/components/RuntimeActivityFeed';
import type {
  ObservatoryEventValidationIssue,
  ObservatoryNormalizedOfficeEvent,
} from '@/modules/observatory/runtime/events';
import { createObservatorySourceRegistry } from '@/modules/observatory/integrations/sourceRegistry';
import { createObservatoryPostMessageReceiver } from '@/modules/observatory/integrations/postMessageBridge';
import { createObservatoryLocalSdkClient } from '@/modules/observatory/integrations/localSdkClient';

export function useRuntimeEvents(readOnly: boolean) {
  const normalizedSampleEvents = useMemo(
    () =>
      observatorySampleExternalRuntimeEvents.flatMap((event) => {
        const result = normalizeObservatoryRuntimeEvent(event);
        return result.event ? [result.event] : [];
      }),
    []
  );
  // Sample events refer to the demo office. Applying them on load claims the real office's
  // idle agents with stale room assignments and prevents their normal background roaming.
  const initialRuntimeState = useMemo(() => createInitialObservatoryRuntimeVisualState(), []);
  const runtimeStore = useMemo(
    () => createObservatoryRuntimeVisualStore(initialRuntimeState),
    [initialRuntimeState]
  );
  const state = useObservatoryRuntimeVisualStoreSnapshot(runtimeStore);
  const [paused, setPaused] = useState(false);
  const [levelFilter, setLevelFilter] = useState<ObservatoryFeedLevelFilter>('all');
  const [bridgeIssues, setBridgeIssues] = useState<ObservatoryEventValidationIssue[]>([]);
  const [rawEventIssues, setRawEventIssues] = useState<ObservatoryEventValidationIssue[]>([]);

  const [replay, setReplay] = useState<{
    events: ObservatoryNormalizedOfficeEvent[];
    cursor: number;
  }>({ events: [], cursor: -1 });
  const { events: replayEvents, cursor: replayCursor } = replay;
  const acceptedEventCount = replayEvents.length;
  const [sampleEventCursor, setSampleEventCursor] = useState(0);
  const sourceRegistry = useMemo(() => createObservatorySourceRegistry(), []);
  const sourceStatuses = useMemo(() => sourceRegistry.listSources(), [sourceRegistry]);

  // Bridge and SDK events can arrive together before React renders the next frame.
  const appendReplayEvents = useCallback((incoming: ObservatoryNormalizedOfficeEvent[]) => {
    setReplay((previous) => {
      const events = [...previous.events, ...incoming];
      return { events, cursor: events.length - 1 };
    });
  }, []);
  const trackAcceptedEvent = useCallback(
    (event: ObservatoryNormalizedOfficeEvent) => appendReplayEvents([event]),
    [appendReplayEvents]
  );

  useEffect(() => {
    return createObservatoryPostMessageReceiver({
      getState: runtimeStore.getState,
      onAcceptedEvent: trackAcceptedEvent,
      onIssues: setBridgeIssues,
      registry: sourceRegistry,
      setState: runtimeStore.setState,
    });
  }, [runtimeStore, sourceRegistry, trackAcceptedEvent]);

  const createLocalSdkClient = () =>
    createObservatoryLocalSdkClient({
      getState: runtimeStore.getState,
      onAcceptedEvent: trackAcceptedEvent,
      onIssues: setBridgeIssues,
      setState: runtimeStore.setState,
    });

  const pushNextSampleEvent = () => {
    if (paused || readOnly) {
      return;
    }

    const event =
      observatorySampleExternalRuntimeEvents[
        sampleEventCursor % observatorySampleExternalRuntimeEvents.length
      ];
    createLocalSdkClient().pushEvent(event);
    setSampleEventCursor((cursor) => cursor + 1);
  };

  const pushRawEvent = (rawEvent: unknown) => {
    if (paused || readOnly) {
      return;
    }

    const issues = createLocalSdkClient().pushEvent(rawEvent);
    setRawEventIssues(issues);
  };

  const applyReplayCursor = (cursor: number) => {
    const frame = runtimeStore.replay(replayEvents, cursor);
    setReplay((previous) => ({ ...previous, cursor: frame.cursor }));
  };

  const replayLatest = () => {
    applyReplayCursor(replayEvents.length - 1);
  };

  const clearActivity = () => {
    runtimeStore.reset();
    setReplay({ events: [], cursor: -1 });
  };
  const clearIssues = () => {
    setBridgeIssues([]);
    setRawEventIssues([]);
  };
  const resetRuntime = () => {
    clearActivity();
    clearIssues();
  };
  const playSamples = () => {
    if (paused) return;
    runtimeStore.reduceEvents(normalizedSampleEvents);
    appendReplayEvents(normalizedSampleEvents);
    clearIssues();
  };

  return {
    state,
    paused,
    setPaused,
    levelFilter,
    setLevelFilter,
    bridgeIssues,
    rawEventIssues,
    acceptedEventCount,
    replayEvents,
    replayCursor,
    sourceStatuses,
    pushNextSampleEvent,
    pushRawEvent,
    applyReplayCursor,
    replayLatest,
    clearActivity,
    resetRuntime,
    playSamples,
  };
}
