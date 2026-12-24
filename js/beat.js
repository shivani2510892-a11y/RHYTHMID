// Finds the tempo and the first beat of a piece of audio. Pure, testable.
const HOP = 512;

/** How much louder each short slice is than the one before: the "onsets". */
function onsets(samples) {
  const frames = Math.floor(samples.length / HOP);
  const envelope = new Float32Array(frames);
  let lastLow = 0;
  let lastHigh = 0;
  for (let f = 0; f < frames; f++) {
    let low = 0;
    let high = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i++) {
      low += samples[i] * samples[i];
      const d = samples[i] - (samples[i - 1] ?? 0);
      high += d * d;
    }
    low = Math.log1p(1000 * Math.sqrt(low / HOP));
    high = Math.log1p(1000 * Math.sqrt(high / HOP));
    envelope[f] = Math.max(0, low - lastLow) + Math.max(0, high - lastHigh);
    lastLow = low;
    lastHigh = high;
  }
  return envelope;
}

const at = (list, x) => {
  const i = Math.floor(x);
  return (list[i] ?? 0) * (1 - (x - i)) + (list[i + 1] ?? 0) * (x - i);
};

/** Returns { bpm, offset (seconds), confidence 0..1 }, or null if there is no clear pulse. */
export function detectBeats(samples, sampleRate) {
  const envelope = onsets(samples);
  const rate = sampleRate / HOP;
  if (envelope.length < rate * 4) return null;
  const mean = envelope.reduce((a, b) => a + b, 0) / envelope.length;
  if (mean < 1e-4) return null;
  // Widen each onset a little so that near misses still count.
  const wide = envelope.map((v, i) => Math.max(0, v + 0.5 * ((envelope[i - 1] ?? 0) + (envelope[i + 1] ?? 0)) - mean));

  let best = null;
  for (let bpm = 60; bpm <= 180; bpm += 0.5) {
    const period = (rate * 60) / bpm;
    for (let phase = 0; phase < period; phase += 1) {
      let sum = 0;
      let count = 0;
      for (let x = phase; x < wide.length; x += period) {
        sum += at(wide, x);
        count++;
      }
      // Average strength on the beat, gently preferring everyday tempos.
      const weight = Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.9) ** 2);
      const value = (sum / count) * weight;
      if (!best || value > best.value) best = { bpm, phase, value, strength: sum / count };
    }
  }
  const average = wide.reduce((a, b) => a + b, 0) / wide.length;
  const confidence = Math.min(1, Math.max(0, (best.strength / average - 1) / 4));
  if (confidence < 0.1) return null;
  return { bpm: best.bpm, offset: best.phase / rate, confidence };
}
