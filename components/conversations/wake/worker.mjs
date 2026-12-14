import { createKeywordSpotter, initKWSModule } from '@sherpaw/kws/core';
import { connectedEnding, wakeConfig } from './pronunciation.mjs';
import { wakeInputLevel } from './inputLevel.mjs';
import { decodeWakeExamples, encodeWakeExamples, learnsSamePhrase, matchesLearnedWake, wakePhraseCapture } from './learnedWake.mjs';

async function asset(name) {
  const result = await fetch(new URL(name, import.meta.url));
  if (!result.ok) throw new Error('Missing local wake assets');
  return result;
}

async function load(name, pronunciation) {
  const model = { encoder: 'encoder', decoder: 'decoder', joiner: 'joiner', tokens: 'tokens.txt' };
  const [runtime, dictionary, files] = await Promise.all([
    initKWSModule(),
    asset('en.phone').then((response) => response.text()),
    Promise.all(
      Object.values(model).map(async (file) => [
        file,
        new Uint8Array(await (await asset(file)).arrayBuffer()),
      ])
    ),
  ]);
  for (const [file, contents] of files) runtime.FS.writeFile(file, contents);
  const detector = createKeywordSpotter(runtime, {
    model,
    ...wakeConfig(name, dictionary, pronunciation),
  });
  // Mobile WebView may compile the first inference lazily. Warm it with
  // silence before the worklet starts sending real-time microphone frames.
  detector.processAudio(new Float32Array(16000), 16000);
  detector.reset();
  return detector;
}

let spotter;
let adjustInput;
let learned = [];
let capturePhrase;
let enrollment;

function resetAudio() {
  adjustInput = wakeInputLevel();
  capturePhrase = wakePhraseCapture();
  spotter?.reset();
}

function enroll(frame) {
  const example = capturePhrase(frame);
  if (example === undefined) return;
  const { id, examples } = enrollment;
  if (example === null || !learnsSamePhrase(example, examples)) {
    self.postMessage({ type: 'training', id, count: examples.length, retry: true });
    return;
  }
  examples.push(example);
  const done = examples.length === 3;
  self.postMessage({
    type: 'training', id, count: examples.length,
    ...(done && { profile: encodeWakeExamples(examples) }),
  });
  // Leave the gate closed until the owner accepts the profile and reloads
  // the detector. Queued samples may still contain the training phrase.
  if (done) enrollment.done = true;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'configure') {
      enrollment = undefined;
      spotter?.dispose();
      spotter = await load(data.name, data.pronunciation);
      learned = decodeWakeExamples(data.learnedWake);
      resetAudio();
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'reset') {
      resetAudio();
    } else if (data.type === 'train') {
      enrollment = { id: data.id, examples: [], done: false };
      resetAudio();
    } else if (data.type === 'cancel-training') {
      enrollment = undefined;
      resetAudio();
    } else {
      // Both clients use 16 kHz. The paired companion passes signed PCM,
      // whereas the assistant's worklet already produces normalized floats.
      const samples =
        data instanceof ArrayBuffer
          ? Float32Array.from(new Int16Array(data), (sample) => sample / 32768)
          : data;
      if (enrollment) {
        if (!enrollment.done) enroll(samples);
        self.postMessage({ type: 'idle' });
        return;
      }
      const example = learned.length && capturePhrase(samples);
      const hit = (example && matchesLearnedWake(example, learned)) || adjustInput(samples).some((frame) => {
        const detections = spotter.processAudio(frame, 16000);
        if (detections.length) spotter.reset();
        return detections.some(connectedEnding);
      });
      if (hit) resetAudio();
      self.postMessage({ type: hit ? 'wake' : 'idle' });
    }
  } catch {
    self.postMessage({ type: spotter ? 'failed' : 'unavailable' });
  }
};
