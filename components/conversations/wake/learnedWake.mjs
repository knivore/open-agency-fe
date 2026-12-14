// Store compact spectral features instead of microphone recordings. The
// time alignment allows the same phrase to be spoken at different speeds.
const RATE = 16000;
const FFT_SIZE = 512;
const WINDOW = 400;
const HOP = 320;
const BANDS = 24;
const FEATURES = 12;
const MIN_FRAMES = 15;
const MAX_FRAMES = 140;
const EXAMPLES = 3;
const TRAINING_DISTANCE = 0.14;
const mel = hz => 2595 * Math.log10(1 + hz / 700);
const edges = Array.from({ length: BANDS + 2 }, (_, i) => {
  const frequency = 700 * (10 ** ((mel(130) + i * (mel(6300) - mel(130)) / (BANDS + 1)) / 2595) - 1);
  return Math.round(frequency * FFT_SIZE / RATE);
});
const windowWeights = Float32Array.from({ length: WINDOW }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (WINDOW - 1)));
const cepstrum = Array.from({ length: FEATURES }, (_, i) =>
  Float32Array.from({ length: BANDS }, (_, band) => Math.cos(Math.PI * (i + 1) * (band + 0.5) / BANDS)));
const twiddle = Array.from({ length: FFT_SIZE / 2 }, (_, i) =>
  [Math.cos(-2 * Math.PI * i / FFT_SIZE), Math.sin(-2 * Math.PI * i / FFT_SIZE)]);
const reverse = new Uint16Array(FFT_SIZE);
for (let i = 1; i < FFT_SIZE; i++) reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * FFT_SIZE / 2);

export function wakeFeatures(samples) {
  const frames = Math.min(MAX_FRAMES, Math.floor((samples.length - WINDOW) / HOP) + 1);
  if (frames < MIN_FRAMES) return null;
  const result = new Int8Array(frames * FEATURES);
  const real = new Float32Array(FFT_SIZE);
  const imaginary = new Float32Array(FFT_SIZE);
  const powers = new Float32Array(FFT_SIZE / 2);
  const bands = new Float32Array(BANDS);
  const coefficients = new Float32Array(FEATURES);
  for (let frame = 0; frame < frames; frame++) {
    real.fill(0);
    imaginary.fill(0);
    const offset = frame * HOP;
    for (let i = 0; i < WINDOW; i++) {
      const previous = samples[offset + i - 1] || 0;
      real[reverse[i]] = (samples[offset + i] - 0.95 * previous) * windowWeights[i];
    }
    for (let size = 2; size <= FFT_SIZE; size *= 2) {
      const half = size / 2;
      for (let start = 0; start < FFT_SIZE; start += size) {
        for (let i = 0; i < half; i++) {
          const left = start + i;
          const right = left + half;
          const [cos, sin] = twiddle[i * (FFT_SIZE / size)];
          const re = cos * real[right] - sin * imaginary[right];
          const im = sin * real[right] + cos * imaginary[right];
          real[right] = real[left] - re;
          imaginary[right] = imaginary[left] - im;
          real[left] += re;
          imaginary[left] += im;
        }
      }
    }
    let maxPower = 1e-12;
    for (let i = 0; i < powers.length; i++) {
      powers[i] = real[i] ** 2 + imaginary[i] ** 2;
      maxPower = Math.max(maxPower, powers[i]);
    }
    for (let band = 0; band < BANDS; band++) {
      const [start, middle, end] = edges.slice(band, band + 3);
      let power = 0;
      for (let i = start; i < middle; i++) power += powers[i] * (i - start) / (middle - start);
      for (let i = middle; i < end; i++) power += powers[i] * (end - i) / (end - middle);
      bands[band] = Math.log(Math.max(power / maxPower, 0.0001));
    }
    let norm = 0;
    for (let i = 0; i < FEATURES; i++) {
      coefficients[i] = bands.reduce((sum, band, j) => sum + band * cepstrum[i][j], 0);
      norm += coefficients[i] ** 2;
    }
    const scale = 120 / Math.sqrt(Math.max(norm, 1));
    for (let i = 0; i < FEATURES; i++) result[frame * FEATURES + i] = Math.round(coefficients[i] * scale);
  }
  return result;
}

export function wakeDistance(left, right) {
  const rows = left.length / FEATURES;
  const columns = right.length / FEATURES;
  if (Math.min(rows, columns) < Math.max(rows, columns) * 0.69) return Infinity;
  let previous = new Float32Array(columns + 1).fill(Infinity);
  let current = new Float32Array(columns + 1).fill(Infinity);
  previous[0] = 0;
  for (let row = 1; row <= rows; row++) {
    current.fill(Infinity);
    const expected = row * columns / rows;
    for (let column = Math.max(1, Math.floor(expected - columns * 0.18)); column <= Math.min(columns, Math.ceil(expected + columns * 0.18)); column++) {
      let cost = 0;
      for (let i = 0; i < FEATURES; i++) {
        cost += (left[(row - 1) * FEATURES + i] - right[(column - 1) * FEATURES + i]) ** 2;
      }
      // All recordings begin with the same greeting. Weight the latter half
      // more heavily so a close match on “Hey” cannot hide a different name.
      cost *= (row / rows > 0.5 ? 1.35 : 0.65) / 120 ** 2;
      current[column] = Math.min(
        previous[column - 1] + cost * 2,
        previous[column] + cost + 0.03,
        current[column - 1] + cost + 0.03,
      );
    }
    [previous, current] = [current, previous];
  }
  return previous[columns] / (rows + columns);
}

export function learnsSamePhrase(example, examples) {
  return examples.every(saved => wakeDistance(example, saved) <= TRAINING_DISTANCE);
}

export function matchesLearnedWake(example, examples) {
  if (examples.length !== EXAMPLES) return false;
  const pairDistance = Math.max(
    wakeDistance(examples[0], examples[1]), wakeDistance(examples[0], examples[2]), wakeDistance(examples[1], examples[2]),
  );
  const threshold = Math.min(0.095, Math.max(0.045, pairDistance * 1.35));
  return examples.filter(saved => wakeDistance(example, saved) <= threshold).length >= 2;
}

export function encodeWakeExamples(examples) {
  return '1:' + examples.map(example => btoa(String.fromCharCode(...new Uint8Array(example.buffer)))).join('.');
}

export function decodeWakeExamples(value) {
  if (typeof value !== 'string' || !value.startsWith('1:') || value.length > 7000) return [];
  try {
    const examples = value.slice(2).split('.').map(part => Int8Array.from(atob(part), char => char.charCodeAt(0)));
    if (examples.length === EXAMPLES && examples.every(frame => frame.length % FEATURES === 0 &&
      frame.length >= MIN_FRAMES * FEATURES && frame.length <= MAX_FRAMES * FEATURES)) return examples;
  } catch {
    // A damaged or older profile leaves the default keyword detector available.
  }
  return [];
}

export function wakePhraseCapture() {
  let frames = [];
  let total = 0;
  let voiced = 0;
  let quiet = 0;
  let discarding = false;
  let floor = 0.0008;
  let leadIn;
  return (frame) => {
    const duration = frame.length / RATE;
    const level = Math.sqrt(frame.reduce((sum, sample) => sum + sample ** 2, 0) / frame.length);
    const active = level > Math.max(0.002, floor * 3);
    if (!frames.length && !discarding && !active) {
      floor += (level - floor) * 0.04;
      // A soft consonant can begin one worklet frame before the RMS rises.
      // Keep that frame in memory until we know a short phrase started.
      leadIn = frame.slice();
      return undefined;
    }
    quiet = active ? 0 : quiet + duration;
    if (!discarding) {
      if (!frames.length && leadIn) {
        frames.push(leadIn);
        total += leadIn.length;
        leadIn = undefined;
      }
      frames.push(frame.slice());
      total += frame.length;
      if (active) voiced += duration;
      discarding = total > RATE * 3.2;
      if (discarding) frames = [];
    }
    if (quiet < 0.31) return undefined;
    let result = null;
    if (!discarding && voiced >= 0.2) {
      const clip = new Float32Array(total - Math.round(quiet * RATE));
      let offset = 0;
      for (const samples of frames) {
        const count = Math.min(samples.length, clip.length - offset);
        if (count <= 0) break;
        clip.set(samples.subarray(0, count), offset);
        offset += count;
      }
      result = wakeFeatures(clip);
    }
    frames = [];
    total = voiced = quiet = 0;
    discarding = false;
    leadIn = undefined;
    return result;
  };
}
