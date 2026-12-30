import type { ObservatorySourceRegistry } from './sourceRegistry';
import type {
  ObservatoryStreamAdapter,
  ObservatoryStreamAdapterReconnectOptions,
  ObservatoryStreamAdapterStateOptions,
  ObservatoryStreamAdapterStatus,
} from './streamAdapterTypes';
import { ingestObservatoryStreamPayload } from './streamPayload';

export interface StreamChannel {
  close(): void;
  onerror: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onopen: (() => void) | null;
}

export interface StreamOptions extends ObservatoryStreamAdapterStateOptions {
  clearTimeoutFn?: (timerId: ReturnType<typeof setTimeout>) => void;
  maxPayloadBytes?: number;
  reconnect?: ObservatoryStreamAdapterReconnectOptions;
  registry?: ObservatorySourceRegistry;
  setTimeoutFn?: (handler: () => void, timeout: number) => ReturnType<typeof setTimeout>;
  sourceId?: string;
  url: string;
}

export function streamConnection<T extends StreamChannel>(
  {
    url,
    sourceId,
    registry,
    clearTimeoutFn = clearTimeout,
    setTimeoutFn = setTimeout,
    reconnect,
    maxPayloadBytes,
    getState,
    setState,
    onAcceptedEvent,
    onIssues,
    onStatusChange,
  }: StreamOptions & { sourceId: string },
  open: () => T,
  watch: (channel: T, ended: () => void, reportError: () => void) => void,
  terminal: 'error' | 'closed'
): ObservatoryStreamAdapter {
  let attempt = 0;
  let active: T | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let status: ObservatoryStreamAdapterStatus = 'idle';
  const snapshot = () => ({ attempt, sourceId, status, url });
  const update = (value: ObservatoryStreamAdapterStatus) => {
    status = value;
    onStatusChange?.(snapshot());
  };
  // Invalidate the old channel before close(). Some transports fire callbacks
  // synchronously and others still deliver queued messages after disconnect.
  const release = () => {
    if (timer !== undefined) clearTimeoutFn(timer);
    timer = undefined;
    const current = active;
    active = undefined;
    current?.close();
  };
  const connect = () => {
    release();
    if (registry?.getSource(sourceId)?.enabled === false) {
      onIssues?.([{ path: 'source', reason: `Runtime source "${sourceId}" is disabled.` }]);
      update('closed');
      return;
    }
    attempt++;
    update(attempt > 1 ? 'reconnecting' : 'connecting');
    const channel = open();
    active = channel;
    channel.onopen = () => {
      if (active === channel) update('connected');
    };
    channel.onmessage = (message) => {
      if (active !== channel) return;
      const result = ingestObservatoryStreamPayload(getState(), message.data, { maxPayloadBytes });
      setState(result.state);
      onIssues?.(result.issues);
      for (let n = 0; n < result.acceptedCount; n++) onAcceptedEvent?.();
    };
    watch(
      channel,
      () => {
        if (active !== channel) return;
        release();
        if (reconnect?.enabled === false || attempt >= (reconnect?.maxAttempts ?? 5)) {
          update(terminal);
          return;
        }
        update('reconnecting');
        timer = setTimeoutFn(connect, (reconnect?.baseDelayMs ?? 1000) * attempt);
      },
      () => {
        if (active === channel) update('error');
      }
    );
  };
  return {
    connect,
    disconnect() {
      release();
      update('closed');
    },
    getStatus: snapshot,
  };
}
