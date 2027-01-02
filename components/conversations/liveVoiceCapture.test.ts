import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect, it} from 'vitest';

const RATE = 16_000;
const FRAME = RATE * 0.04;

function createCapture(wakeSeconds = 0) {
  let event: (data: object) => void;
  const messages: {type: string; audio?: Int16Array; frame?: Float32Array; sampleRate?: number}[] = [];
  let feed: ((frame: Float32Array) => void) | undefined;
  class TestProcessor {
    port = {onmessage: null as null | ((event: {data: object}) => void), postMessage: (message: (typeof messages)[number]) => messages.push(message)};
  }
  const worklet = readFileSync('public/agency/voice-capture.js', 'utf8');
  runInNewContext(worklet, {
    sampleRate: RATE,
    AudioWorkletProcessor: TestProcessor,
    registerProcessor: (_name: string, Processor: new (options: {processorOptions: {wakeSeconds: number}}) => {port: TestProcessor['port']; process: (data: Float32Array[][]) => boolean}) => {
      const capture = new Processor({processorOptions: {wakeSeconds}});
      event = data => capture.port.onmessage?.({data});
      feed = (frame) => capture.process([[frame]]);
    },
  });
  const frames = (count: number, level = 0) => {
    for (let index = 0; index < count; index++) feed!(new Float32Array(FRAME).fill(level));
  };
  return {event: event!, frames, messages, types: () => messages.map(({type}) => type)};
}

it('discards even a partially captured follow-up on explicit standby', () => {
  const { frames, event, types, messages } = createCapture(30);
  event({type: 'wake'});
  frames(6, 0.4);
  event({type: 'standby'});
  frames(30, 0.2);
  frames(28);
  expect(types()).toContain('standby');
  expect(types()).not.toContain('utterance');
  messages.length = 0;
  event({type: 'wake', manual: true});
  frames(6, 0.5);
  frames(20);
  expect(types().filter(t => t === 'utterance')).toHaveLength(1);
});

it('delivers finite normalized wake frames even if the microphone clips', () => {
  const {frames, messages} = createCapture(10);
  for (const sample of [1.1, -1.5, NaN, Infinity, 0.25]) frames(1, sample);
  expect(messages.map(({frame}) => frame?.[0])).toEqual([1, -1, 0, 0, 0.25]);
});

it('gates ambient speech, preserves a follow-up, and re-arms after silence', () => {
  const {frames, types, event} = createCapture(10);
  frames(110, 0.3);
  frames(20);
  expect(new Set(types())).toEqual(new Set(['wake-audio']));
  event({type: 'wake'});
  frames(20);
  expect(types()).not.toContain('utterance');
  frames(5, 0.3);
  frames(18);
  frames(5, 0.4);
  frames(18);
  expect(types().filter(type => type === 'utterance')).toHaveLength(2);
  frames(250);
  expect(types()).toContain('standby');
  frames(100, 0.4);
  frames(20);
  expect(types().filter(type => type === 'utterance')).toHaveLength(2);
  expect(types()).not.toContain('preview');
});

it('picks up quiet speech above the room floor but ignores a steady background after wake', () => {
  const {frames, event, types} = createCapture(10);
  frames(150, 0.002);
  event({type: 'wake', manual: true});
  frames(20, 0.002);
  expect(types()).not.toContain('speech-started');
  frames(12, 0.006);
  frames(18, 0.002);
  expect(types().slice(-2)).toEqual(['speech-started', 'utterance']);
});

it('keeps pre-click audio out of a manual wake and restores standby', () => {
  const {frames, messages, event, types} = createCapture(10);
  frames(6, 0.8);
  event({type: 'wake', manual: true});
  frames(4, 0.2);
  frames(18);
  const audio = messages.find(({type}) => type === 'utterance')!.audio!;
  expect(audio.length).toBe(22 * FRAME);
  expect(audio[0]).toBeLessThan(7000);
  frames(250);
  expect(types()).toContain('standby');
});

it('keeps standby wake detection local during playback and respects disabled interruptions', () => {
  const {frames, types, event} = createCapture(10);
  event({type: 'playback', active: true, interrupt: true});
  frames(300, 0.3);
  expect(types()).toHaveLength(300);
  expect(new Set(types())).toEqual(new Set(['wake-audio']));
  event({type: 'playback', active: false, interrupt: true});
  frames(1);
  expect(types().slice(300)).toEqual(['wake-audio']);
  event({type: 'wake'});
  event({type: 'playback', active: true, interrupt: false});
  frames(300, 0.3);
  event({type: 'playback', active: false, interrupt: false});
  frames(5, 0.3);
  frames(18);
  expect(types().slice(300)).toEqual(['wake-audio', 'speech-started', 'utterance']);
});

it('remembers speech that starts on the last syllable without screening the next turn', () => {
  const {frames, messages, event} = createCapture();
  event({type: 'playback', active: true, interrupt: true});
  frames(2, 0.2);
  event({type: 'playback', active: false, interrupt: true});
  frames(4, 0.2);
  frames(18);
  frames(5, 0.2);
  expect(messages.filter(m => m.type === 'speech-started')).toEqual([
    {type: 'speech-started', duringPlayback: true},
    {type: 'speech-started', duringPlayback: false},
  ]);
});

it('preserves speech onset, sends one turn after a pause, and continues listening', () => {
  const {frames, messages, types} = createCapture();

  frames(25);
  expect(messages).toHaveLength(0);
  frames(3, 0.1);
  expect(types()).toEqual(['speech-started']);
  frames(17);
  expect(messages).toHaveLength(1);
  frames(10, 0.1);
  frames(18);
  expect(types()).toEqual(['speech-started', 'utterance']);
  expect(messages[1].sampleRate).toBe(RATE);
  expect(messages[1].audio?.[0]).toBe(0);
  expect(messages[1].audio?.[FRAME * 5]).toBeGreaterThan(0);
  frames(40);
  expect(messages).toHaveLength(2);
  frames(5, 0.1);
  frames(18);
  expect(types()).toEqual(['speech-started', 'utterance', 'speech-started', 'utterance']);
});

it('keeps a request and its instruction together through a natural sentence pause', () => {
  const {frames, types} = createCapture();
  frames(55, 0.2);
  frames(24); // A 960ms pause before the second sentence in the spoken workspace check.
  expect(types()).not.toContain('utterance');
  frames(26, 0.2);
  frames(28);
  expect(types().filter(type => type === 'utterance')).toHaveLength(1);
});

it('prepares full quality recognition during silence and commits only after the whole pause', () => {
  const {frames, messages, types} = createCapture();
  frames(50, 0.2);
  frames(6);
  expect(types()).toEqual(['speech-started', 'preview']);
  expect(messages[1]).toMatchObject({prepare: true});
  frames(18);
  expect(types()).not.toContain('utterance');
  frames(12, 0.2);
  frames(28);
  const prepared = messages.filter(m => 'prepare' in m && m.prepare);
  expect(prepared).toHaveLength(2);
  const final = messages.at(-1)!;
  expect(final.type).toBe('utterance');
  expect(prepared[0].audio?.length).toBeLessThan(final.audio!.length);
  expect(prepared[1].audio).toEqual(final.audio);
  expect(final.audio![75 * FRAME]).toBeGreaterThan(0);
});

it('does not speculate on overlap or replace a quiet ending with synthetic silence', () => {
  const {frames, messages, event} = createCapture();
  event({type: 'playback', active: true, interrupt: true});
  frames(32, 0.2);
  frames(18);
  expect(messages.map(m => m.type)).toEqual(['speech-started', 'utterance']);
  event({type: 'playback', active: false, interrupt: true});
  frames(40, 0.2);
  frames(6);
  frames(22, 0.002);
  expect(messages.at(-1)?.audio?.at(-1)).toBeGreaterThan(0);
});

it('skips speculative CPU work for continuous room noise that cannot match a silent tail', () => {
  const {frames, types} = createCapture();
  frames(40, 0.2);
  frames(28, 0.002);
  expect(types()).toEqual(['speech-started', 'utterance']);
});

it('previews an ongoing utterance without consuming its final recording', () => {
  const {frames, messages, types} = createCapture();
  frames(165, 0.1);
  expect(types()).toEqual(['speech-started', 'preview', 'preview']);
  expect(messages[1].audio?.length).toBe(75 * FRAME);
  expect(messages[2].audio?.length).toBe(150 * FRAME);
  frames(28);
  expect(types().at(-1)).toBe('utterance');
  expect(messages[3].audio?.slice(0, 150 * FRAME)).toEqual(messages[2].audio);
});

it('discards the whole overlong utterance and accepts the next request after a pause', () => {
  const {frames, messages} = createCapture();
  const turns = () => messages.filter(({type}) => type !== 'preview');
  const types = () => turns().map(({type}) => type);

  frames(1124, 0.1);
  expect(types()).toEqual(['speech-started']);
  frames(1, 0.1);
  expect(types()).toEqual(['speech-started', 'utterance-too-long']);
  expect(turns()[1].audio).toBeUndefined();

  frames(17);
  frames(30, 0.1);
  expect(turns()).toHaveLength(2);
  frames(18);
  frames(8, 0.2);
  frames(18);
  expect(types()).toEqual(['speech-started', 'utterance-too-long', 'speech-started', 'utterance']);
  expect(turns()[3].audio?.[0]).toBeGreaterThan(6000);
});
