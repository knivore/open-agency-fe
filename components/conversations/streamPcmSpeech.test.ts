import {expect, it, vi} from 'vitest';
import {streamPcmSpeech} from './streamPcmSpeech';

it('queues audio as chunks arrive, joins split samples and cancels an open stream', async () => {
  let input!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const response = new Response(new ReadableStream<Uint8Array>({
    start(controller) { input = controller; },
    cancel,
  }), {headers: {'content-type': 'audio/pcm', 'x-agency-audio-sample-rate': '16000'}});
  const context = {
    currentTime: 1,
    createBuffer: vi.fn((_channels: number, samples: number, rate: number) => {
      const channel = new Float32Array(samples);
      return {getChannelData: () => channel, duration: samples / rate};
    }),
  } as unknown as AudioContext;
  const scheduled: number[][] = [];
  const schedule = vi.fn((audio: AudioBuffer) => {
    scheduled.push(Array.from(audio.getChannelData(0)));
  });
  const request = new AbortController();
  const playback = streamPcmSpeech(response, context, request.signal, schedule);
  input.enqueue(new Uint8Array([0, 64, 0]));
  await vi.waitFor(() => expect(scheduled).toEqual([[0.5]]));
  expect(schedule).toHaveBeenCalledWith(expect.anything(), 1.015);

  input.enqueue(new Uint8Array([192]));
  await vi.waitFor(() => expect(scheduled).toEqual([[0.5], [-0.5]]));
  request.abort();
  await playback;
  expect(cancel).toHaveBeenCalledOnce();
  expect(response.body?.locked).toBe(false);
});

it.each([true, false])('checks for a complete reply before accepting clean EOF (%s)', async (finished) => {
  const marker = new Uint8Array([0, ...new TextEncoder().encode('AGENCY_PCM_END'), 255]);
  const samples = new Uint8Array([0, 64, 0, 192]);
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(samples);
      if (finished) {
        controller.enqueue(marker.slice(0, 3));
        controller.enqueue(marker.slice(3));
      }
      controller.close();
    },
  }), {headers: {'x-agency-audio-sample-rate': '16000', 'x-agency-audio-completion': 'sentinel-v1'}});
  const scheduled: number[] = [];
  const context = {
    currentTime: 1,
    createBuffer: (_channels: number, length: number, rate: number) => {
      const channel = new Float32Array(length);
      return {getChannelData: () => channel, duration: length / rate};
    },
  } as unknown as AudioContext;
  const playback = streamPcmSpeech(response, context, new AbortController().signal,
    (audio) => scheduled.push(...audio.getChannelData(0)));
  if (finished) {
    await playback;
    expect(scheduled).toEqual([0.5, -0.5]);
  } else {
    await expect(playback).rejects.toThrow('incomplete or empty audio');
    expect(scheduled).toEqual([]);
  }
});
