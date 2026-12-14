import { expect, it } from 'vitest';
import {
  decodeWakeExamples, encodeWakeExamples, learnsSamePhrase, matchesLearnedWake, wakePhraseCapture,
} from './learnedWake.mjs';

// A reproducible signal with the same opening and distinct acoustic
// patterns for the ending. No voice recordings are needed for the tests.
function example(ending: number[], stretch = 1, gain = 0.1) {
  const capture = wakePhraseCapture();
  const frequencies = [350, 680, ...ending];
  const samplesPerSound = Math.round(2240 * stretch);
  const samples = new Float32Array(1280 + frequencies.length * samplesPerSound + 6400);
  for (let sound = 0; sound < frequencies.length; sound++) {
    const frequency = frequencies[sound];
    for (let i = 0; i < samplesPerSound; i++) {
      samples[1280 + sound * samplesPerSound + i] = gain *
        (Math.sin(2 * Math.PI * frequency * i / 16000) + 0.3 * Math.sin(4 * Math.PI * frequency * i / 16000));
    }
  }
  for (let i = 0; i < samples.length; i += 640) {
    const result = capture(samples.slice(i, i + 640));
    if (result) return result;
  }
  throw new Error('Expected a complete phrase');
}

it('matches a learned pattern after a pause across level and speed changes', () => {
  const name = [830, 1350, 1020];
  const samples = [example(name), example(name, 0.95), example(name, 1.06)];
  expect(learnsSamePhrase(samples[2], samples.slice(0, 2))).toBe(true);
  const profile = encodeWakeExamples(samples);
  const restored = decodeWakeExamples(profile);
  expect(restored).toEqual(samples);
  expect(matchesLearnedWake(example(name, 1.1, 0.02), restored)).toBe(true);
  expect(matchesLearnedWake(example([2700, 1810, 540]), restored)).toBe(false);
  expect(decodeWakeExamples(profile.slice(0, 16))).toEqual([]);
});
