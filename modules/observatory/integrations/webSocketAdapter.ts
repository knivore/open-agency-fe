import { OBSERVATORY_GENERIC_WEBSOCKET_SOURCE_ID } from './sourceRegistry';
import type { ObservatoryStreamAdapter } from './streamAdapterTypes';
import { streamConnection, type StreamOptions, type StreamChannel } from './streamConnection';

export interface ObservatoryWebSocketLike extends StreamChannel {
  onclose: ((event: { code?: number; reason?: string; wasClean?: boolean }) => void) | null;
}

export interface ObservatoryWebSocketConstructor {
  new (url: string, protocols?: string | string[]): ObservatoryWebSocketLike;
}

export interface ObservatoryWebSocketAdapterOptions extends StreamOptions {
  WebSocketCtor?: ObservatoryWebSocketConstructor;
  protocols?: string | string[];
}

export function createObservatoryWebSocketAdapter({
  WebSocketCtor = globalThis.WebSocket as ObservatoryWebSocketConstructor | undefined,
  protocols,
  sourceId = OBSERVATORY_GENERIC_WEBSOCKET_SOURCE_ID,
  ...options
}: ObservatoryWebSocketAdapterOptions): ObservatoryStreamAdapter {
  if (!WebSocketCtor) {
    throw new Error('Observatory WebSocket adapter requires a WebSocket constructor.');
  }

  return streamConnection(
    { ...options, sourceId },
    () => new WebSocketCtor(options.url, protocols),
    (socket, ended, reportError) => {
      // WebSocket reports errors before the close event that owns reconnection.
      socket.onerror = reportError;
      socket.onclose = ended;
    },
    'closed'
  );
}
