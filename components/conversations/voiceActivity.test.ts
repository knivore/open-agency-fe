import { expect, it } from 'vitest';
import { createVoiceActivity } from './voiceActivity';

const tone = (hz: number, amplitude = 0.05) =>
  Float32Array.from(
    { length: 2048 },
    (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / 16000)
  );

it('raises the pitch peaks for a higher fundamental at the same volume', () => {
  const low = createVoiceActivity();
  const high = createVoiceActivity();
  const bass = tone(100);
  const treble = tone(300);
  for (let i = 0; i < 4; i++) {
    low(bass);
    high(treble);
  }
  const a = low(bass);
  const b = high(treble);
  expect(b.pitch - a.pitch).toBeGreaterThan(0.5);
  expect(a.strength).toBeCloseTo(b.strength);
});

it('reacts to soft input before speech submission and decays back to silence', () => {
  const measure = createVoiceActivity();
  const silence = tone(0);
  expect(measure(silence).strength).toBe(0);
  const quiet = measure(tone(180, 0.006));
  expect(quiet.strength).toBeGreaterThan(0.09);
  expect(measure(tone(180)).strength).toBeGreaterThan(quiet.strength);
  for (let i = 0; i < 15; i++) measure(silence);
  expect(measure(silence).strength).toBeLessThan(0.09);
});

it('settles in steady room noise and responds to a louder voice', () => {
  const measure = createVoiceActivity();
  const room = tone(80, 0.009);
  for (let i = 0; i < 120; i++) measure(room);
  expect(measure(room).strength).toBeLessThan(0.09);
  expect(measure(tone(220)).strength).toBeGreaterThan(0.4);
});
