// Sound carries the feedback: each finger owns a note. A correct finger rings
// clear; a wrong one comes out sour and buzzy.

const NOTES = [261.63, 329.63, 392.0, 523.25, 659.25]; // C E G C E, thumb to little

export function createSound() {
  let ctx;

  const context = () => {
    ctx ??= new AudioContext();
    ctx.resume();
    return ctx;
  };

  function tone(freq, type, volume, delay, duration) {
    const audio = context();
    const when = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(volume, when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    osc.connect(gain).connect(audio.destination);
    osc.start(when);
    osc.stop(when + duration);
  }

  function finger(f, match, delay = 0) {
    if (match >= 0.8) {
      tone(NOTES[f], 'sine', 0.2, delay, 0.4);
      return;
    }
    tone(NOTES[f], 'sawtooth', 0.07, delay, 0.2);
    tone(NOTES[f] * (1.03 + 0.05 * (1 - match)), 'sawtooth', 0.07, delay, 0.2);
  }

  return {
    unlock: context,
    finger,
    /** All five fingers as a quick roll, thumb first. */
    roll(matches) {
      matches.forEach((m, f) => finger(f, m, f * 0.05));
    },
    tick(accent = false) {
      tone(accent ? 1200 : 800, 'square', 0.05, 0, 0.06);
    },
    success() {
      NOTES.forEach((n, i) => tone(n, 'triangle', 0.14, i * 0.06, 1.4));
    },
  };
}
