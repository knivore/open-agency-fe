const SCHEDULE_LEAD_SECONDS = 0.015;
const MAX_QUEUE_SECONDS = 0.65;
const PCM_COMPLETION_MARKER = new Uint8Array([0, ...new TextEncoder().encode('AGENCY_PCM_END'), 255]);

export async function streamPcmSpeech(
  response: Response,
  context: AudioContext,
  signal: AbortSignal,
  schedule: (buffer: AudioBuffer, start: number) => void,
) {
  const sampleRate = Number(response.headers.get('x-agency-audio-sample-rate'));
  if (!response.body || !Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000) {
    throw new Error('The server returned an unsupported speech stream.');
  }
  const reader = response.body.getReader();
  const cancelRead = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancelRead, {once: true});
  let nextStart = 0;
  let tail = new Uint8Array(0);
  const marker = response.headers.get('x-agency-audio-completion') === 'sentinel-v1' ? PCM_COMPLETION_MARKER : null;
  const samplesPerBuffer = Math.floor(sampleRate * 0.25);
  try {
    while (!signal.aborted) {
      const {done, value} = await reader.read();
      if (done || signal.aborted) break;
      // HTTP chunks can end between the two bytes of a signed PCM sample.
      const bytes = new Uint8Array(value.byteLength + tail.length);
      bytes.set(tail);
      bytes.set(value, tail.length);
      const samples = Math.max(0, Math.floor((bytes.byteLength - (marker?.length ?? 0)) / 2));
      tail = bytes.slice(samples * 2);
      const pcm = new DataView(bytes.buffer);
      for (let start = 0; start < samples; start += samplesPerBuffer) {
        // Bound the queue even if the proxy coalesces many network chunks.
        while (!signal.aborted && nextStart - context.currentTime > MAX_QUEUE_SECONDS - 0.25) {
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
        if (signal.aborted) break;
        const count = Math.min(samples - start, samplesPerBuffer);
        const buffer = context.createBuffer(1, count, sampleRate);
        const channel = buffer.getChannelData(0);
        for (let index = 0; index < count; index++) {
          channel[index] = pcm.getInt16((start + index) * 2, true) / 32768;
        }
        const offset = Math.max(nextStart, context.currentTime + SCHEDULE_LEAD_SECONDS);
        schedule(buffer, offset);
        nextStart = offset + buffer.duration;
      }
    }
    const complete = marker ? tail.length === marker.length && marker.every((byte, index) => tail[index] === byte)
      : !tail.length;
    if (!signal.aborted && (!nextStart || !complete)) {
      throw new Error('The speech stream ended with incomplete or empty audio.');
    }
  } finally {
    signal.removeEventListener('abort', cancelRead);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
