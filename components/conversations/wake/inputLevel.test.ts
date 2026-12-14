import { expect, it } from 'vitest';
import { wakeInputLevel } from './inputLevel.mjs';

const frame = (value: number) => new Float32Array(640).fill(value);

it('buffers the beginning of quiet speech and applies the same gain from its first sample', () => {
  const process = wakeInputLevel();
  for (let i = 0; i < 5; i++) expect(process(frame(0.02))).toEqual([]);
  const start = process(frame(0.02));
  expect(start).toHaveLength(6);
  for (const samples of start) expect(samples[0]).toBeCloseTo(0.08);
  expect(process(frame(0.02))[0][0]).toBeCloseTo(0.08);
  expect(process(frame(0.9))[0][0]).toBeCloseTo(0.9);
});

it('passes silence and normal input through, and leaves an isolated low-level click unchanged', () => {
  const process = wakeInputLevel();
  expect(process(frame(0.0005))[0][0]).toBeCloseTo(0.0005);
  expect(process(frame(0.5))[0][0]).toBeCloseTo(0.5);
  for (let i = 0; i < 8; i++) process(frame(0));
  expect(process(frame(0.01))).toEqual([]);
  for (let i = 0; i < 4; i++) expect(process(frame(0))).toEqual([]);
  expect(process(frame(0))[0][0]).toBeCloseTo(0.01);
});

it('uses the same buffer duration for the paired companion’s longer frames', () => {
  const process = wakeInputLevel();
  const frame80 = () => new Float32Array(1280).fill(0.02);
  expect(process(frame80())).toEqual([]);
  expect(process(frame80())).toEqual([]);
  expect(process(frame80())).toHaveLength(3);
});
