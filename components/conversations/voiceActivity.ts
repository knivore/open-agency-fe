// The capture context runs at 16 kHz. Use only the newest 40 ms of its local
// analyser, independently of the wake gate and the speech submission threshold.
export function createVoiceActivity() {
  const samples = new Float32Array(320);
  let floor = 0.002;
  let strength = 0;
  let pitch = 0.5;

  return (frame: Float32Array) => {
    let power = 0;
    const start = frame.length - samples.length * 2;
    for (let i = 0; i < samples.length; i++) {
      const j = start + i * 2;
      const sample = (frame[j] + frame[j + 1]) * 0.5;
      samples[i] = sample;
      power += sample * sample;
    }
    const rms = Math.sqrt(power / samples.length);
    // Follow steady background sounds slowly so soft syllables still stand out.
    const target = Math.min(1, Math.max(0, Math.log2(rms / (floor * 1.35)) / 3.5));
    floor = Math.max(0.001, floor + (Math.min(rms, floor * 2) - floor) * 0.025);
    strength += (target - strength) * (target > strength ? 0.8 : 0.22);

    // Normalized autocorrelation at 8 kHz estimates the fundamental from
    // 70–400 Hz. Prefer an earlier, equally strong peak over octave errors.
    if (target > 0.04) {
      let best = 0.55;
      let period = 0;
      let previous = 0;
      let rising = false;
      for (let lag = 19; lag <= 115; lag++) {
        let similarity = 0;
        let energy = 0;
        for (let i = lag; i < samples.length; i++) {
          const x = samples[i];
          const y = samples[i - lag];
          similarity += x * y;
          energy += x * x + y * y;
        }
        const score = energy ? (2 * similarity) / energy : 0;
        if (lag > 20 && rising && score < previous && previous > best) {
          best = previous + 0.04;
          period = lag - 1;
        }
        rising = score > previous;
        previous = score;
      }
      // Unvoiced consonants still move the meter, without inventing a pitch.
      if (period) pitch += (Math.log(8000 / period / 70) / Math.log(400 / 70) - pitch) * 0.45;
    }
    return { strength, pitch };
  };
}
