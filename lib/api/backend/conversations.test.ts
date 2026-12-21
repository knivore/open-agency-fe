import { describe, expect, it } from 'vitest';
import { conversationsApi } from './conversations';

describe('conversation API helpers', () => {
  it('uses the authenticated same-origin BFF for conversation streams', () => {
    expect(conversationsApi.getStreamUrl('conversation/one', 'message-1')).toBe(
      '/api/conversations/conversation%2Fone/stream?after=message-1'
    );
  });

  it('adds the current voice origin without losing the reconnect cursor', () => {
    expect(conversationsApi.getStreamUrl('chat', 'queued', 'voice-input:123')).toBe(
      '/api/conversations/chat/stream?after=queued&voice_origin=voice-input%3A123'
    );
  });
});
