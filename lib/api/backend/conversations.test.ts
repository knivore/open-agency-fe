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

  it('keeps a spoken review bound to its turn and out of client action routing', async () => {
    const reply = {review_intent: 'approve', approval_request_id: 'review'};
    const post = vi.spyOn(agencyApiClient, 'post').mockResolvedValueOnce(reply);
    const get = vi.spyOn(agencyApiClient, 'get').mockResolvedValueOnce(
      new Response('voice', {headers: {'content-type': 'audio/wav'}})
    );
    const routeTranscript = vi.fn(() => false);
    try {
      await conversationsApi.getMessageSpeech('chat', 'ask', new AbortController().signal,
        {reviewId: 'review', mode: 'details'});
      expect(get.mock.calls[0][1]?.query).toMatchObject({pending_approval: true, voice_review: 'details'});
      const result = await conversationsApi.postAudioMessage('chat', new File([], 'voice.wav'), {
        recordingId: 'recording', stopTarget: 'origin', allowFollowup: true, reviewId: 'review', routeTranscript,
      });
      expect(result).toBe(reply);
      expect(Object.fromEntries(post.mock.calls[0][1] as FormData)).toMatchObject({
        review_id: 'review', stop_target: 'origin', allow_followup: 'true',
      });
      expect(post).toHaveBeenCalledTimes(1);
      expect(routeTranscript).not.toHaveBeenCalled();
    } finally {
      get.mockRestore();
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
