import { OBSERVATORY_GENERIC_SSE_SOURCE_ID } from './sourceRegistry';
import type { ObservatoryStreamAdapter } from './streamAdapterTypes';
import { streamConnection, type StreamOptions, type StreamChannel } from './streamConnection';

export type ObservatoryEventSourceLike = StreamChannel;

export interface ObservatoryEventSourceConstructor {
  new (url: string, init?: EventSourceInit): ObservatoryEventSourceLike;
}

export interface ObservatorySseAdapterOptions extends StreamOptions {
  EventSourceCtor?: ObservatoryEventSourceConstructor;
  eventSourceInit?: EventSourceInit;
}

export function createObservatorySseAdapter({
  EventSourceCtor = globalThis.EventSource as ObservatoryEventSourceConstructor | undefined,
  eventSourceInit,
  sourceId = OBSERVATORY_GENERIC_SSE_SOURCE_ID,
  ...options
}: ObservatorySseAdapterOptions): ObservatoryStreamAdapter {
  if (!EventSourceCtor) {
    throw new Error('Observatory SSE adapter requires an EventSource constructor.');
  }

  return streamConnection(
    { ...options, sourceId },
    () => new EventSourceCtor(options.url, eventSourceInit),
    (source, ended) => {
      source.onerror = ended;
    },
    'error'
  );
}
