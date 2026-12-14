// Keep up to 240 ms of the start of a quiet phrase in memory. That gives
// the detector a usable level on the first attempt without changing gain
// partway through a word. Normal input can reach it immediately.
export function wakeInputLevel() {
  let gain = null;
  let buffered = [];
  let duration = 0;
  let peak = 0;
  let voiced = 0;
  let quiet = 0;
  return (samples) => {
    let power = 0;
    let maximum = 0;
    for (const sample of samples) {
      power += sample * sample;
      maximum = Math.max(maximum, Math.abs(sample));
    }
    const length = samples.length / 16000;
    const present = Math.sqrt(power / samples.length) > 0.002;
    if (gain === null) {
      if (!buffered.length && !present) return [samples];
      buffered.push(samples);
      duration += length;
      if (present) voiced += length;
      peak = Math.max(peak, maximum);
      if (peak >= 0.1) gain = 1;
      else if (duration >= 0.239) gain = voiced >= duration * 2 / 3 - 0.001 ? 4 : 1;
      if (gain === null) return [];
      const ready = buffered.map(frame => atGain(frame, gain));
      buffered = [];
      duration = peak = voiced = quiet = 0;
      return ready;
    }
    if (maximum >= 0.14) gain = 1;
    const frame = atGain(samples, gain);
    quiet = present ? 0 : quiet + length;
    if (quiet >= 0.32 - 0.001) {
      gain = null;
      quiet = 0;
    }
    return [frame];
  };
}

function atGain(frame, gain) {
  if (gain === 1) return frame;
  for (let i = 0; i < frame.length; i++) frame[i] *= gain;
  return frame;
}
