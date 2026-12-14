export function liveVoicePcm(audio: Int16Array): ArrayBuffer {
  const buffer = new ArrayBuffer(audio.byteLength);
  const view = new DataView(buffer);
  for (let index = 0; index < audio.length; index++) {
    view.setInt16(index * 2, audio[index], true);
  }
  return buffer;
}

export function liveVoiceRecording(audio: Int16Array, sampleRate: number) {
  const wave = new DataView(new ArrayBuffer(44));
  // RIFF PCM mono is accepted directly by the Windows recognizer and by the
  // same local speech provider used for browser recordings on macOS and Linux.
  wave.setUint32(0, 0x52494646); // RIFF
  wave.setUint32(4, 36 + audio.byteLength, true);
  wave.setUint32(8, 0x57415645); // WAVE
  wave.setUint32(12, 0x666d7420); // fmt
  wave.setUint32(16, 16, true);
  wave.setUint16(20, 1, true);
  wave.setUint16(22, 1, true);
  wave.setUint32(24, sampleRate, true);
  wave.setUint32(28, sampleRate * 2, true);
  wave.setUint16(32, 2, true);
  wave.setUint16(34, 16, true);
  wave.setUint32(36, 0x64617461); // data
  wave.setUint32(40, audio.byteLength, true);
  return new File([wave.buffer, liveVoicePcm(audio)], 'voice-turn.wav', {type: 'audio/wav'});
}
