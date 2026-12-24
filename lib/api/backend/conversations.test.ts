import { describe, expect, it, vi } from 'vitest';
import { agencyApiClient } from '@/lib/api/clientInstances';
import { conversationsApi } from './conversations';

describe('conversation API helpers', () => {
  it('attaches only the local window dispatch to the staged transcript', async () => {
    const window = {action: 'open', targets: ['/workspace']};
    const post = vi.spyOn(agencyApiClient, 'post')
      .mockResolvedValueOnce({routing_id: 'key', transcript: 'Show workspace'})
      .mockResolvedValueOnce({message: {id: 'voice-input:1'}});
    try {
      await conversationsApi.postAudioMessage('chat', new File([], 'voice.wav'), {
        recordingId: 'recording', routeTranscript: () => window,
      });
      expect(post.mock.calls[1].slice(0, 2)).toEqual([
        '/conversations/chat/messages/audio/key/dispatch', {handled: true, window},
      ]);
    } finally {
      post.mockRestore();
    }
  });

  it.each([true, false])('dispatches the browser decision (%s) without reuploading audio', async handled => {
    const receipt = {message: {id: 'voice-input:1'}};
    const post = vi.spyOn(agencyApiClient, 'post')
      .mockResolvedValueOnce({routing_id: 'key', transcript: 'A request'})
      .mockResolvedValueOnce(receipt);
    const routeTranscript = vi.fn(() => handled);
    try {
      const result = await conversationsApi.postAudioMessage('chat', new File([], 'voice.wav'), {
        recordingId: 'recording', routeTranscript,
      });
      expect(result).toBe(receipt);
      expect((post.mock.calls[0][1] as FormData).get('client_routing')).toBe('true');
      expect(routeTranscript).toHaveBeenCalledWith('A request');
      expect(post.mock.calls[1].slice(0, 2)).toEqual(['/conversations/chat/messages/audio/key/dispatch', {handled}]);
    } finally {
      post.mockRestore();
    }
  });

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
